import { useQueryState } from "nuqs"
import { useFetcher, href } from "react-router"
import { useCallback, useEffect, useMemo, useState } from "react"
import type { loader } from "~/routes/api.loc-over-time"
import { viewSerializer } from "~/routes/view"
import { useClickedObject } from "~/state/stores/clicked-object"
import { CollapsibleHeader } from "~/components/CollapsibleHeader"
import { formatLargeNumber } from "~/shared/util"

type TopCommit = {
  hash: string
  author: string
  insertions: number
  deletions: number
  committerTime: number
}

export function LocOverTimeInspection() {
  const clickedObject = useClickedObject()
  const { load, data, state, reset } = useFetcher<typeof loader>()
  const [branch] = useQueryState("branch")
  const [path] = useQueryState("path")

  const objectPath = clickedObject?.path ?? ""

  const loadSeries = useCallback(
    (op: string) => load(href("/api/loc-over-time") + viewSerializer({ objectPath: op, path, branch })),
    [branch, load, path]
  )

  useEffect(() => {
    if (data && data.objectPath !== objectPath) {
      reset()
      if (objectPath) loadSeries(objectPath)
    }
  }, [objectPath, data, reset, loadSeries])

  return (
    <CollapsibleHeader
      title="LOC over time"
      className="card"
      contentClassName="pb-6 flex flex-col gap-2"
      defaultOpen={false}
      onToggle={(open) => {
        if (open) {
          if (!data && state === "idle") loadSeries(objectPath)
        } else {
          reset()
        }
      }}
    >
      {!data ? (
        <p className="text-xs opacity-70">Loading...</p>
      ) : data.series.length === 0 ? (
        <p className="text-xs opacity-70">No history in range.</p>
      ) : (
        <LocChart series={data.series} timeUnit={data.timeUnit} topCommitsByBucket={data.topCommitsByBucket} />
      )}
    </CollapsibleHeader>
  )
}

type Point = { date: string; timestamp: number; insertions: number; deletions: number }

function LocChart({
  series,
  timeUnit,
  topCommitsByBucket
}: {
  series: Point[]
  timeUnit: "day" | "week" | "month" | "year"
  topCommitsByBucket: Record<string, TopCommit[]>
}) {
  const { points, totalNet, peak, low, finalCumulative } = useMemo(() => {
    const pts: (Point & { cumulative: number })[] = []
    let runningCum = 0
    let runningPeak = 0
    let runningLow = 0
    for (const p of series) {
      runningCum += p.insertions - p.deletions
      if (runningCum > runningPeak) runningPeak = runningCum
      if (runningCum < runningLow) runningLow = runningCum
      pts.push({ ...p, cumulative: runningCum })
    }
    const net = pts.reduce((s, p) => s + p.insertions - p.deletions, 0)
    return { points: pts, totalNet: net, peak: runningPeak, low: runningLow, finalCumulative: runningCum }
  }, [series])

  const [hoverIdx, setHoverIdx] = useState<number | null>(null)

  const width = 320
  const height = 100
  const paddingX = 4
  const paddingY = 6
  const innerW = width - paddingX * 2
  const innerH = height - paddingY * 2

  const minY = Math.min(0, low)
  const maxY = Math.max(0, peak)
  const yRange = maxY - minY || 1

  const xFor = (i: number) => paddingX + (points.length === 1 ? innerW / 2 : (i / (points.length - 1)) * innerW)
  const yFor = (v: number) => paddingY + (1 - (v - minY) / yRange) * innerH

  const linePath = points
    .map((p, i) => `${i === 0 ? "M" : "L"}${xFor(i).toFixed(1)},${yFor(p.cumulative).toFixed(1)}`)
    .join(" ")

  const areaPath = `${linePath} L${xFor(points.length - 1).toFixed(1)},${yFor(0).toFixed(1)} L${xFor(0).toFixed(1)},${yFor(0).toFixed(1)} Z`

  const zeroY = yFor(0)

  const handleMove = (evt: React.MouseEvent<SVGSVGElement>) => {
    const rect = evt.currentTarget.getBoundingClientRect()
    const ratio = (evt.clientX - rect.left) / rect.width
    const xInVb = ratio * width
    if (points.length === 0) return
    const step = points.length === 1 ? innerW : innerW / (points.length - 1)
    const idx = Math.round((xInVb - paddingX) / step)
    const clamped = Math.max(0, Math.min(points.length - 1, idx))
    setHoverIdx(clamped)
  }

  const hovered = hoverIdx !== null ? points[hoverIdx] : null
  const hoveredCommits = hovered ? (topCommitsByBucket[hovered.date] ?? []) : []

  return (
    <div className="flex flex-col gap-2">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full cursor-crosshair"
        preserveAspectRatio="none"
        onMouseMove={handleMove}
        onMouseLeave={() => setHoverIdx(null)}
      >
        <line
          x1={paddingX}
          x2={width - paddingX}
          y1={zeroY}
          y2={zeroY}
          className="stroke-current opacity-20"
          strokeWidth={0.5}
        />
        <path d={areaPath} className="fill-current opacity-15" />
        <path d={linePath} className="fill-none stroke-current" strokeWidth={1.25} />
        {hovered && hoverIdx !== null ? (
          <>
            <line
              x1={xFor(hoverIdx)}
              x2={xFor(hoverIdx)}
              y1={paddingY}
              y2={height - paddingY}
              className="stroke-current opacity-40"
              strokeWidth={0.75}
            />
            <circle cx={xFor(hoverIdx)} cy={yFor(hovered.cumulative)} r={2.5} className="fill-current" />
          </>
        ) : null}
      </svg>

      {hovered ? (
        <div className="border-primary-bg dark:border-primary-bg-dark flex flex-col gap-1 border-t pt-2 text-xs">
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-bold">{hovered.date}</span>
            <span className="opacity-70">
              <span className="text-green-700 dark:text-green-400">+{formatLargeNumber(hovered.insertions)}</span>
              {" / "}
              <span className="text-red-700 dark:text-red-400">−{formatLargeNumber(hovered.deletions)}</span>
            </span>
          </div>
          {hoveredCommits.length > 0 ? (
            <ul className="flex flex-col gap-0.5">
              {hoveredCommits.map((c) => (
                <li key={c.hash} className="flex items-baseline gap-1.5">
                  <code className="text-[10px] opacity-70">{c.hash.slice(0, 7)}</code>
                  <span className="truncate">{c.author}</span>
                  <span className="ml-auto whitespace-nowrap opacity-80">
                    <span className="text-green-700 dark:text-green-400">+{formatLargeNumber(c.insertions)}</span>{" "}
                    <span className="text-red-700 dark:text-red-400">−{formatLargeNumber(c.deletions)}</span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="opacity-50">No commits in this bucket.</p>
          )}
        </div>
      ) : (
        <dl className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-xs">
          <dt className="opacity-70">Net change</dt>
          <dd className={totalNet < 0 ? "text-red-600 dark:text-red-400" : ""}>
            {totalNet >= 0 ? "+" : ""}
            {formatLargeNumber(totalNet)} lines
          </dd>
          <dt className="opacity-70">Current</dt>
          <dd>{formatLargeNumber(finalCumulative)} lines</dd>
          <dt className="opacity-70">Peak</dt>
          <dd>{formatLargeNumber(peak)} lines</dd>
          <dt className="opacity-70">Buckets</dt>
          <dd>
            {points.length} {timeUnit}s
          </dd>
        </dl>
      )}
    </div>
  )
}
