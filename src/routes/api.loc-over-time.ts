import { loadViewSearchParams } from "~/routes/view"
import { invariant } from "~/shared/util"
import type { Route } from "./+types/api.loc-over-time"
import { AnalysisManager } from "~/server/AnalysisManager"

export const loader = async ({ request }: Route.LoaderArgs) => {
  const { objectPath, path: repositoryPath, branch } = loadViewSearchParams(request)
  invariant(repositoryPath, "path is required")
  invariant(branch, "branch is required")

  const instance = await AnalysisManager.getInstance({ repositoryPath, branch })
  const timerange = await instance.db.getOverallTimeRange()
  const op = objectPath ?? ""

  const [series, timeUnit] = await instance.db.getLocOverTimeForPath(op, timerange)
  const topCommitsMap = await instance.db.getTopCommitsPerBucketForPath(op, timerange, 5)

  const topCommitsByBucket: Record<
    string,
    { hash: string; author: string; insertions: number; deletions: number; committerTime: number }[]
  > = {}
  for (const [bucket, commits] of topCommitsMap) {
    topCommitsByBucket[bucket] = commits
  }

  return {
    objectPath: op,
    timeUnit,
    series,
    topCommitsByBucket
  }
}
