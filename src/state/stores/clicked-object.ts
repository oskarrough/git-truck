import { useQueryStates } from "nuqs"
import { missingInMapColor } from "~/const"
// import { create } from "zustand"
import { useData, useDataNullable } from "~/contexts/DataContext"
import { useMetrics } from "~/contexts/MetricContext"
import { useOptions } from "~/contexts/OptionsContext"
import { viewSearchParamsConfig } from "~/routes/view"
import type { GitObject, HexColor } from "~/shared/model"
import { useHoveredObject } from "~/state/stores/hovered-object"

// type ClickedObjectState = object
// {
// clickedObject: GitObject | null
// setClickedObject: (clickedObject: GitObject | null) => void
// resetClickedObject: () => void
// }

// const useClickedObjectStore = create<ClickedObjectState>()((set) => ({
//   // clickedObject: null
//   // setClickedObject: (clickedObject: GitObject | null) => {
//   //   return set({ clickedObject })
//   // },
//   // resetClickedObject: () => set({ clickedObject: null })
// }))

export const useClickedObject = (): GitObject => {
  const data = useData()
  const [qs] = useQueryStates(viewSearchParamsConfig, { shallow: false })

  const clickedObjectState = qs.objectHash ? data.databaseInfo.objectHashMap[qs.objectHash] : undefined

  const rootTree = useData().databaseInfo.fileTree
  // const clickedObjectState = useClickedObjectStore((state) => state.clickedObject)

  return clickedObjectState ?? rootTree
}

export const useClickedObjectNullable = () => {
  const data = useDataNullable()
  const [qs] = useQueryStates(viewSearchParamsConfig, { shallow: false })

  const clickedObjectState = data && qs.objectHash ? data.databaseInfo.objectHashMap[qs.objectHash] : undefined

  if (!data) {
    return null
  }
  const rootTree = data.databaseInfo.fileTree
  return clickedObjectState ?? rootTree
}

export const useSetClickedObject = () => {
  const [qs, setQs] = useQueryStates(viewSearchParamsConfig, { shallow: false })

  return (clickedObject: GitObject | null) => {
    setQs({
      ...qs,
      objectHash: clickedObject?.hash ?? null
      // objectPath: clickedObject?.path ?? null
    })
  }
}

export function useClickedObjectColor(): HexColor | null {
  const rawHoveredObject = useHoveredObject()
  const { metricType } = useOptions()
  const [metricsData] = useMetrics()
  const { databaseInfo } = useData()
  const hoveredObject = rawHoveredObject ? databaseInfo.objectHashMap[rawHoveredObject.hash] : null
  const colors = hoveredObject ? (metricsData.get(metricType)?.categoriesMap?.get(hoveredObject.path) ?? []) : []
  const color: HexColor = colors.length === 1 ? colors[0].color : missingInMapColor
  return color
}
