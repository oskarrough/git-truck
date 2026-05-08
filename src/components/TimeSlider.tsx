import { useNavigation } from "react-router"
import { Fragment, useEffect, useState, useTransition, type CSSProperties } from "react"
import { Slider, Rail, Handles, Tracks } from "react-compound-slider"
import { useData } from "~/contexts/DataContext"
import { dateFormatCalendarHeader, dateFormatISO, dateFormatShort } from "~/shared/util"
import DatePicker from "react-datepicker"
import { Handle, SliderRail, Track } from "~/components/sliderUtils"
import { Popover } from "~/components/Popover"
import { cn } from "~/styling"
import BarChart from "~/components/BarChart"
import { useViewSubmit } from "~/hooks"
import { TimelineHeader } from "~/components/Timeline/TimelineHeader"
import { CheckboxWithLabel } from "~/components/modals/utils/CheckboxWithLabel"

export default function Timeline({ className }: { className?: string }) {
  const [commitCountScale, setCommitCountScale] = useState<"linear" | "log">("log")
  const [_, startTransition] = useTransition()

  const { databaseInfo } = useData()
  const { timerange, selectedRange } = databaseInfo
  const [rangeStart, rangeEnd] = timerange
  const [selectedRangeStart, selectedRangeEnd] = selectedRange

  const firstBucketStart = databaseInfo.commitCountPerTimeInterval[0].timestamp
  const lastBucketEnd =
    databaseInfo.commitCountPerTimeInterval[databaseInfo.commitCountPerTimeInterval.length - 1].timestamp

  const submit = useViewSubmit()
  const [range, setRange] = useState(selectedRange)

  useEffect(() => {
    if (selectedRangeStart !== rangeStart || selectedRangeEnd !== rangeEnd) {
      // setRange([selectedRangeStart, selectedRangeEnd])
    }
  }, [range, rangeEnd, rangeStart, selectedRange, selectedRangeEnd, selectedRangeStart])

  const navigationData = useNavigation()
  const disabled = navigationData.state !== "idle"

  function updateTimeseries(e: readonly number[]) {
    const form = new FormData()
    form.append("timeseries", `${e[0]}-${e[1]}`)
    submit(form, {
      method: "post"
    })
  }

  const selectedStartDate = range[0] * 1000
  const selectedEndDate = range[1] * 1000

  const unit = databaseInfo.commitCountPerTimeIntervalUnit

  const tickCount =
    unit === "year"
      ? databaseInfo.commitCountPerTimeInterval.length
      : unit === "month"
        ? databaseInfo.commitCountPerTimeInterval.length / 2
        : unit === "week"
          ? databaseInfo.commitCountPerTimeInterval.length / 4
          : 15

  return (
    <div className="flex flex-col pb-4 text-center select-none">
      <TimelineHeader>
        <CheckboxWithLabel
          unstyled
          className="gap w-max"
          title="Use log scale for commit counts"
          checked={commitCountScale === "log"}
          onChange={(e) => setCommitCountScale(e.target.checked ? "log" : "linear")}
        >
          Log scale
        </CheckboxWithLabel>
      </TimelineHeader>
      <div key={JSON.stringify(timerange)} className={cn("group flex flex-col gap-2", className)}>
        <BarChart scale={commitCountScale} />
        <Slider
          className="relative"
          mode={2}
          step={
            unit === "day"
              ? 24 * 60 * 60
              : unit === "week"
                ? 7 * 24 * 60 * 60
                : unit === "month"
                  ? 30 * 24 * 60 * 60
                  : 365 * 24 * 60 * 60
          }
          domain={[firstBucketStart, lastBucketEnd]}
          values={range}
          disabled={disabled}
          onUpdate={(e) => {
            startTransition(() => setRange([...e] as [number, number]))
          }}
          onChange={(e) => {
            startTransition(() => {
              updateTimeseries(e)
            })
          }}
        >
          <Rail>{(props) => <SliderRail {...props} />}</Rail>
          <Handles>
            {({ handles, getHandleProps }) => (
              <div className="">
                {handles.map((handle, i) => (
                  <Fragment key={handle.id}>
                    <div
                      className={cn(
                        "absolute bottom-0 left-(--left) w-max -translate-y-[calc(50%-7px)] opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100",
                        {
                          "left-(--left)": i === 0,
                          "right-[calc(100%-var(--left))] -translate-x-full": i === 1
                        }
                      )}
                      style={
                        {
                          "--left": `${handle.percent}%`
                        } as CSSProperties
                      }
                    >
                      <Popover
                        key={handle.id}
                        trigger={({ onClick }) => (
                          <button
                            className={cn(
                              "bg-blue-primary text-primary-text-dark cursor-pointer rounded-lg px-1 break-keep shadow",
                              {
                                "rounded-bl-none": i === 0,
                                "rounded-br-none": i === 1
                              }
                            )}
                            onClick={onClick}
                          >
                            <time
                              className="w-max text-xs"
                              dateTime={dateFormatISO(i === 0 ? selectedStartDate : selectedEndDate)}
                              title={`Click or drag to set the ${i === 0 ? "start" : "end"} of time range`}
                            >
                              {dateFormatShort(i === 0 ? selectedStartDate : selectedEndDate)}
                            </time>
                          </button>
                        )}
                      >
                        <TimePicker
                          setsBeginning={i === 0}
                          range={range}
                          setRange={setRange}
                          timerange={timerange}
                          updateTimeseries={updateTimeseries}
                          disabled={disabled}
                        />
                      </Popover>
                    </div>
                    <Handle
                      key={handle.id}
                      handleType="square"
                      title="Drag to adjust interval, click to set specific date"
                      className={cn("")}
                      handle={handle}
                      domain={timerange}
                      getHandleProps={getHandleProps}
                    />
                  </Fragment>
                ))}
              </div>
            )}
          </Handles>
          <Tracks left={false} right={false}>
            {({ tracks, getTrackProps }) => (
              <div>
                {tracks.map(({ id, source, target }) => (
                  <Track
                    key={id}
                    trackType="square"
                    backgroundColor="#7aa0c4"
                    source={source}
                    target={target}
                    getTrackProps={getTrackProps}
                    // disabled={disabled}
                  />
                ))}
              </div>
            )}
          </Tracks>
        </Slider>
        {/* <div className="h-8" /> */}
        {/* <TicksByCount
          className="mb-2"
          count={2}
          tickToLabel={(t) => dateFormatShort((firstBucketStart + (lastBucketEnd - firstBucketStart) * t) * 1000)}
        /> */}
      </div>
    </div>
  )
}

function TimePicker({
  range,
  setRange,
  timerange,
  setsBeginning,
  updateTimeseries,
  disabled
}: {
  range: [number, number]
  setRange: React.Dispatch<React.SetStateAction<[number, number]>>
  timerange: [number, number]
  setsBeginning: boolean
  updateTimeseries(e: readonly number[]): void
  disabled: boolean
}) {
  return (
    <div className="z-30">
      <DatePicker
        inline
        fixedHeight
        renderCustomHeader={({
          date,
          decreaseMonth,
          increaseMonth,
          prevMonthButtonDisabled,
          nextMonthButtonDisabled
        }) => {
          return (
            <div className="m-2 flex justify-between">
              <button disabled={prevMonthButtonDisabled} onClick={decreaseMonth}>
                {"<"}
              </button>
              <h2>{dateFormatCalendarHeader(date.getTime())}</h2>
              <button disabled={nextMonthButtonDisabled} onClick={increaseMonth}>
                {">"}
              </button>
            </div>
          )
        }}
        disabled={disabled}
        selected={new Date(range[setsBeginning ? 0 : 1] * 1000)}
        minDate={new Date(setsBeginning ? timerange[0] * 1000 : Math.max(timerange[0] * 1000, range[0] * 1000))}
        maxDate={new Date(setsBeginning ? Math.min(timerange[1] * 1000, range[1] * 1000) : timerange[1] * 1000)}
        onChange={(x: Date | null) => {
          if (x) {
            let newRange: [number, number]
            if (setsBeginning) {
              newRange = [x.getTime() / 1000, range[1]]
            } else {
              newRange = [range[0], x.getTime() / 1000]
            }
            setRange(newRange)
            updateTimeseries(newRange)
          }
        }}
      />
    </div>
  )
}
