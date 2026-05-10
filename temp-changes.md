# Treemap click perf — change notes

## Problem (measured baseline, production bundle, ~330 visible nodes)

Profiling a single click on a treemap blob with `agent-browser react renders`:

- 1.65s recording, 7,205 renders (123 mounts + 7,082 re-renders) across 71 components
- FPS dipped to 20
- Hot pair `Tr` / `Er` (the per-node `<g>` wrapper and inner `Node`): 330 instances, ~1,793 re-renders apiece — every node re-rendered ~5–6× per click
- Plus a flat 300 ms `DOUBLE_CLICK_DELAY` setTimeout before any work even starts

## Root causes

### Chart re-render storm (`Chart.tsx`)

1. `createGroupHandlers` rebuilt per node per render — existing TODO at line 129 already flagged it
2. Map body recomputed `categories`, `isSelected`, `shouldColor`, `shouldNotColor`, plus `<g>` className for all 330 nodes on every render
3. `Node` and `NodeText` weren't memoized — Chart re-rendering (multiple times per click via cascading store updates) cascaded to every child
4. 300 ms double-click debounce made the click feel sluggish before any work happened

### InspectPanel mount churn (list keys)

Several inspection panel lists used keys built from values that change every click (commit counts, contributor colors), forcing every list item to unmount and remount even when its identity didn't change.

- `ContributorsInspection.tsx:135`: `key={contributor + contrib}` — `contrib` (line-changes count) differs across files, so all 8 contributor rows remounted on every click
- `CommitHistory.tsx:102`: `key={hash + email + coauthorColor}` — `coauthorColor` reshuffles via `rerollColors`, remounting coauthor dots needlessly

## Changes

### `src/components/Chart.tsx`

1. **Memoized children**: wrapped `Node` and `NodeText` in `React.memo`. They consume contexts that don't change on click (metrics, options, selectedCategories), so they now skip re-renders entirely when their props are stable.
2. **Extracted `ChartNode`** (also `React.memo`'d). Receives only stable boolean props (`shouldNotColor`, `hasClicked`, `isBlobNode`, `isTreeNode`, `labelsVisible`, `isSearchMatch`). On click, only the previously-clicked and newly-clicked nodes flip a boolean — the other ~328 skip via memo.
3. **Event delegation**: replaced 330 per-node handler closures with one delegated `onClick` / `onDoubleClick` / `onMouseOver` / `onMouseOut` on the `<svg>` root. They locate the target via `evt.target.closest("[data-path]")` and look it up in a `useMemo`'d `Map<path, node>`.
4. **Removed `createGroupHandlers`** (the function the TODO complained about).
5. **`DOUBLE_CLICK_DELAY` 300 ms → 180 ms** — snappier click response.
6. **`onMouseOut` only clears hover when leaving the SVG entirely** — no more flicker on node-to-node transitions.

### `src/components/inspection/ContributorsInspection.tsx`

- `key={contributor + contrib}` → `key={contributor}` so rows re-render in place across clicks instead of unmounting

### `src/components/inspection/CommitHistory.tsx`

- `key={hash + email + coauthorColor}` → `key={coauthor.email}` (within a commit, email is unique enough; color was the unstable bit forcing remounts)
- Author LegendDot key left alone — it's a single child in an IIFE, key doesn't drive reconciliation

## Verification

### Chart re-renders (after just the Chart.tsx changes)

| Metric | Before | After | Δ |
|---|---|---|---|
| Total renders/click | 7,205 | 1,899 | **−74%** |
| FPS min | 20 (drops: 2) | 60 (drops: 0) | clean |
| `Tr` (per-node `<g>`) | 330 inst × 1,793 re-renders | not in top of table | gone |
| `Er` (per-node `Node`) | 330 inst × 1,793 re-renders | not in top of table | gone |
| Test surface (visible nodes) | 330 | 971 | 3× larger |

### InspectPanel mount churn (key fixes)

Re-profile pending — needs `cli.mjs` restart on port 3002 to load the new bundle.

### Tooling

- `bunx tsc --noEmit` passes clean
- `bun run build` succeeds

## How to re-run the profile

```fish
cd /home/osk/sites/third-party/git-truck && bun run build

# In a separate shell, in the target repo:
cd /home/osk/sites/arbe
PORT=3002 node /home/osk/sites/third-party/git-truck/cli.mjs --headless

# Drive the browser:
agent-browser open --enable react-devtools "http://localhost:3002/view?path=/home/osk/sites/arbe&zoomPath=arbe"
# Wait for chart to settle, then:
agent-browser react renders start
agent-browser mouse move <x> <y>
agent-browser mouse down && agent-browser mouse up
agent-browser wait 400
agent-browser react renders stop --json > /tmp/after.json
```

---

# LOC over time — change notes

## Goal

Show how lines-of-code grew/shrunk over the life of a repo (or any folder/file inside it), and let the user drill into "which commits caused this spike?".

## What's there now

A new collapsible panel in the left sidebar called **LOC over time**, sitting below `CommitsInspection`. It scopes to the current `clickedObject` — repo root if nothing is clicked, a folder for tree clicks, a single file for blob clicks.

Inside the panel:

1. A small SVG line + area chart of cumulative net LOC (`Σ insertions − deletions`) over time.
2. A stats grid: net change, current cumulative, peak, bucket count.
3. **Hover** the chart → vertical guide line + dot, and the stats grid is replaced by:
   - The bucket label (e.g. `May 2026`, `Week 18 2026`)
   - Total `+ins` / `−del` for that bucket
   - Top 5 commits in that bucket by `ins+del` (short hash, author, +/−)

Mouse out → stats grid returns.

## Files

### `src/server/DB.ts`

Two new methods:

- `getLocOverTimeForPath(objectPath, timerange)` — adaptive time bucketing (day/week/month/year via `getTimeStringFormat`, mirroring `getCommitCountPerTime`). `SUM(insertions)` and `SUM(deletions)` per bucket; path scope handled the same way as `getLineChangesSumForPath` (blob → exact match, tree → prefix LIKE, empty → whole repo). Pads missing buckets via `getTimeIntervals` so the x-axis is continuous.
- `getTopCommitsPerBucketForPath(objectPath, timerange, perBucket=5)` — groups `fileChanges_commits_renamed_cached` rows by `commitHash` (within the path scope) to get per-commit insertions/deletions, joins `commits_unioned` for aliased author names, then `ROW_NUMBER() OVER (PARTITION BY bucket ORDER BY ins+del DESC, commitHash)` and keeps `rn <= perBucket`. Returns a `Map<bucketLabel, commit[]>` keyed by the same `strftime` label as the series so the client can join.

Also a tiny perf nudge in `getCommitCountPerTime`: replaced `mapped.find(x => x.date === dateString)` (O(n²) over all intervals) with a `Map` lookup. Noticeable on long-history repos.

### `src/routes/api.loc-over-time.ts` (new)

Loader uses `viewSearchParams` (objectPath/path/branch). Runs over `getOverallTimeRange()` — **not** `selectedRange` — because cumulative net only makes sense from the start of history; clipping the baseline would mislead the cumulative line. Returns `{ objectPath, timeUnit, series, topCommitsByBucket }`.

### `src/components/inspection/LocOverTimeInspection.tsx` (new)

Mirrors `CommitsInspection`'s fetcher pattern (`useFetcher` + `CollapsibleHeader`, lazy-loads on first open, reset+reload when `clickedObject.path` changes). The chart is inline SVG, no d3 dependency — `points`/`linePath`/`areaPath` computed in a `useMemo` that also tracks running peak/low/cumulative for stats.

Hover handling: `onMouseMove` on the SVG converts `clientX` → viewBox X → nearest bucket index, snaps with `Math.round`. State is a single `hoverIdx: number | null`.

### `src/routes/view.tsx`

One import + one render line — `<LocOverTimeInspection />` placed right after `<CommitsInspection />` in the sidebar.

## Caveats / known limits

- "Cumulative LOC" is `Σ(ins − del)` from the first commit. It's a **trend**, not exact LOC at HEAD: renames-with-edits double-count, binary blobs are counted as 0 by git's numstat, and any history truncation skews the baseline.
- "Top commits" = largest `ins+del`. A revert with a huge deletion correctly surfaces, but a bucket that mixes a +20k generated-file PR with a -15k cleanup will show both — read the +/− to interpret.
- Commit **messages** aren't stored in DuckDB (only hash/author/times in the `commits` table — messages are fetched on-demand by `gitService` for `api.commits`). The hover list shows short hash + author. If that's not enough, a follow-up could fetch messages on hover via a second route, similar to `api.commits.ts`.
- Time bucketing is driven by **overall** repo duration, not the selected range. A 5-year repo always gets monthly buckets in this panel even when the global slider is on a single week.

## Possible follow-ups

- Make the chart obey the global time-range slider (swap `getOverallTimeRange` for `selectedRange` in the route — would need to also display "(in selected range)" in the header so the user understands the line no longer starts at zero of all-time).
- Lazy-fetch commit messages on hover.
- Click a commit row in the hover panel → set it as `clickedObject` / scroll to it in the Commits panel.
- Toggle: cumulative vs per-bucket bars (raw +ins / −del overlaid). Same data, different framing — useful for "spot the big PR" vs "watch the codebase grow".

---

## Open follow-ups (not done)

- Re-profile after key-fixes land to confirm mount count drops
- The minified `u` component (~120 instances, was top mount source) — likely a HeadlessUI internal or `LegendDot`. If mounts persist after the key fixes, hunt with React devtools (un-minified) or by toggling memoization on suspected components.
- `MetricsInspection.tsx` rebuilds the `metrics` config object on every render — includes `reduceTree` traversals for folders. Worth memoizing per `clickedObject.path` if folder clicks remain slow.
- `trimFilenameFromPath` deprecation warnings (pre-existing, unrelated).
