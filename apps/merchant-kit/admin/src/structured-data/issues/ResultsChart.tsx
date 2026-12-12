// The Issues page's chart of pages by result each day: a stacked bar a day, theme publishes marked above, a tooltip
// on hover or with the arrow keys, and the same numbers as a table. See docs/structured-data-issues-page.md.
import { useState } from "preact/hooks"
import type { ChartDay, PublishRow } from "../../../../shared/issueReport"
import type { I18n } from "../../adminApi"
import { publishMarks } from "./issueWords"

type Translate = (name: string, options?: Record<string, string | number>) => string

/** The results' colors, from the Tailwind palette: red 700, amber 600 and neutral 200. */
export const resultColors = { error: "#b91c1c", warning: "#d97706", clean: "#e5e5e5" } as const

const plotHeight = 120
const axisWidth = 32
const ink = "#303030"
/** The admin's focus ring, blue 600 in the Tailwind palette. */
const focusRing = "#2563eb"
const border = "#e3e3e3"

const hidden = {
  position: "absolute",
  width: "1px",
  height: "1px",
  overflow: "hidden",
  clip: "rect(0 0 0 0)",
  whiteSpace: "nowrap"
} as const

/** A day's date, such as Tue, Nov 24, from its YYYY-MM-DD. */
const dayLabel = (i18n: Pick<I18n, "formatDate">, date: string, long = true) =>
  i18n.formatDate(new Date(`${date}T12:00:00Z`), {
    timeZone: "UTC",
    ...(long ? { weekday: "short" } : {}),
    month: "short",
    day: "numeric"
  })

/** Where the tooltip sits: from the left near the start, from the right near the end, else centered on its day. */
function tooltipPlace(index: number, count: number, along: (index: number) => string) {
  if (index < count / 4) {
    return { left: along(index) }
  }
  if (index >= (count * 3) / 4) {
    return { right: `calc((100% - ${axisWidth}px) * ${1 - (index + 0.5) / count})` }
  }
  return { left: along(index), transform: "translateX(-50%)" }
}

/** The axis's top: the most pages any day had, rounded up to an even number so the middle line is whole. */
export function axisTop(days: readonly ChartDay[]) {
  const most = Math.max(0, ...days.map((day) => day.error + day.warning + day.clean))
  return most % 2 === 0 ? most : most + 1
}

/** What a day's bar says: its counts, and any publish and fixes that day. */
function dayLines(t: Translate, day: ChartDay, published: readonly string[]) {
  const counts = [
    day.error > 0 ? t("chart.errors", { count: day.error }) : undefined,
    day.warning > 0 ? t("chart.warnings", { count: day.warning }) : undefined,
    day.clean > 0 ? t("chart.clean", { count: day.clean }) : undefined
  ]
  const event = [
    ...published.map((theme) => t("chart.published", { theme })),
    ...(day.fixed > 0 ? [t("chart.fixed", { count: day.fixed })] : [])
  ].join(" ")
  return { counts, event }
}

export function ResultsChart({
  t,
  i18n,
  days,
  publishes,
  timeZone,
  rangeLabel
}: {
  t: Translate
  i18n: Pick<I18n, "formatDate">
  days: readonly ChartDay[]
  publishes: readonly PublishRow[]
  timeZone: string
  rangeLabel: string
}) {
  const [active, setActive] = useState<number>()
  const [focused, setFocused] = useState(false)
  const top = axisTop(days)
  const marks = publishMarks(publishes, timeZone).filter((mark) => days.some((day) => day.date === mark.date))
  const publishedOn = (date: string) => marks.filter((mark) => mark.date === date).map((mark) => mark.themeName)
  const center = (index: number) => `${((index + 0.5) / days.length) * 100}%`
  const activeDay = active === undefined ? undefined : days[active]
  const activeLines = activeDay ? dayLines(t, activeDay, publishedOn(activeDay.date)) : undefined
  const announcement =
    activeDay && activeLines
      ? [dayLabel(i18n, activeDay.date), ...activeLines.counts, activeLines.event].filter(Boolean).join(". ")
      : ""
  const tick = (value: number) => (
    <div
      key={value}
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: `${top === 0 ? 0 : (value / top) * 100}%`,
        display: "flex",
        alignItems: "center",
        gap: "8px"
      }}
    >
      <span style={{ width: `${axisWidth - 8}px`, textAlign: "right", fontSize: "11px", color: "#616161" }}>
        {value}
      </span>
      <span style={{ flex: 1, borderTop: `1px solid ${border}` }} />
    </div>
  )
  const along = (index: number) => `calc(${axisWidth}px + (100% - ${axisWidth}px) * ${(index + 0.5) / days.length})`
  const last = days.length - 1

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
      <div style={{ position: "relative", height: "16px", marginLeft: `${axisWidth}px` }} aria-hidden="true">
        {marks.map((mark) => {
          const index = days.findIndex((day) => day.date === mark.date)
          return (
            <span
              key={`${mark.date}-${mark.themeName}`}
              style={{
                position: "absolute",
                left: center(index),
                transform: index > days.length / 2 ? "translateX(-100%)" : undefined,
                fontSize: "11px",
                color: ink,
                whiteSpace: "nowrap"
              }}
            >
              {t("chart.publishedMark", { theme: mark.label })}
            </span>
          )
        })}
      </div>
      <div
        style={{
          position: "relative",
          height: `${plotHeight}px`,
          borderRadius: "4px",
          outline: focused ? `2px solid ${focusRing}` : undefined,
          outlineOffset: "4px"
        }}
      >
        <input
          type="range"
          min={0}
          max={last}
          step={1}
          value={active ?? last}
          aria-label={t("chart.label", { range: rangeLabel })}
          aria-valuetext={announcement || undefined}
          style={hidden}
          onInput={(event) => setActive(Number(event.currentTarget.value))}
          onFocus={() => {
            setFocused(true)
            setActive((current) => current ?? last)
          }}
          onBlur={() => {
            setFocused(false)
            setActive(undefined)
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              setActive(undefined)
            }
          }}
        />
        {tick(0)}
        {tick(top / 2)}
        {tick(top)}
        <div
          aria-hidden="true"
          onMouseLeave={() => setActive(undefined)}
          style={{
            position: "absolute",
            inset: `0 0 0 ${axisWidth}px`,
            display: "flex",
            alignItems: "stretch",
            gap: days.length > 31 ? "1px" : "3px"
          }}
        >
          {days.map((day, index) => {
            const segment = (count: number, color: string) =>
              count > 0 ? (
                <span style={{ height: `${(count / top) * 100}%`, background: color, borderRadius: "2px" }} />
              ) : null
            return (
              <span
                key={day.date}
                onMouseEnter={() => setActive(index)}
                style={{
                  flex: 1,
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "flex-end",
                  gap: "2px",
                  borderRadius: "3px",
                  outline: active === index ? `1px solid ${ink}` : undefined,
                  outlineOffset: "1px"
                }}
              >
                {segment(day.clean, resultColors.clean)}
                {segment(day.warning, resultColors.warning)}
                {segment(day.error, resultColors.error)}
              </span>
            )
          })}
        </div>
        {marks.map((mark) => (
          <span
            key={`line-${mark.date}-${mark.themeName}`}
            aria-hidden="true"
            style={{
              position: "absolute",
              top: "-4px",
              bottom: 0,
              left: along(days.findIndex((day) => day.date === mark.date)),
              borderLeft: `1px solid ${ink}`
            }}
          />
        ))}
        {activeDay && activeLines ? (
          <div
            aria-hidden="true"
            style={{
              position: "absolute",
              bottom: "calc(100% + 8px)",
              ...tooltipPlace(active ?? 0, days.length, along),
              zIndex: 1,
              minWidth: "180px",
              maxWidth: "260px",
              padding: "8px 12px",
              background: "#ffffff",
              border: `1px solid ${border}`,
              borderRadius: "8px",
              boxShadow: "0 4px 12px rgba(0, 0, 0, 0.12)",
              fontSize: "12px",
              lineHeight: "16px",
              display: "flex",
              flexDirection: "column",
              gap: "4px",
              pointerEvents: "none"
            }}
          >
            <strong>{dayLabel(i18n, activeDay.date)}</strong>
            {activeLines.counts.every((line) => !line) ? <span>{t("chart.noResults")}</span> : null}
            {(["error", "warning", "clean"] as const).map((result, index) =>
              activeLines.counts[index] ? (
                <span key={result} style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                  <span
                    style={{ width: "8px", height: "8px", borderRadius: "2px", background: resultColors[result] }}
                  />
                  {activeLines.counts[index]}
                </span>
              ) : null
            )}
            {activeLines.event ? <span style={{ color: "#616161" }}>{activeLines.event}</span> : null}
          </div>
        ) : null}
      </div>
      <div
        aria-hidden="true"
        style={{
          display: "flex",
          justifyContent: "space-between",
          marginLeft: `${axisWidth}px`,
          fontSize: "11px",
          color: "#616161"
        }}
      >
        <span>{days[0] ? dayLabel(i18n, days[0].date, false) : null}</span>
        <span>{days.length > 2 ? dayLabel(i18n, days[Math.floor(days.length / 2)].date, false) : null}</span>
        <span>{days.length > 1 ? dayLabel(i18n, days[days.length - 1].date, false) : null}</span>
      </div>
    </div>
  )
}

/** The chart's numbers as a table, a row a day. */
export function ResultsTable({
  t,
  i18n,
  days
}: {
  t: Translate
  i18n: Pick<I18n, "formatDate" | "formatNumber">
  days: readonly ChartDay[]
}) {
  return (
    <s-table>
      <s-table-header-row>
        <s-table-header listSlot="primary">{t("chart.date")}</s-table-header>
        <s-table-header format="numeric">{t("summary.errors")}</s-table-header>
        <s-table-header format="numeric">{t("summary.warnings")}</s-table-header>
        <s-table-header format="numeric">{t("summary.clean")}</s-table-header>
      </s-table-header-row>
      <s-table-body>
        {[...days].reverse().map((day) => (
          <s-table-row key={day.date}>
            <s-table-cell>{dayLabel(i18n, day.date)}</s-table-cell>
            <s-table-cell>{i18n.formatNumber(day.error)}</s-table-cell>
            <s-table-cell>{i18n.formatNumber(day.warning)}</s-table-cell>
            <s-table-cell>{i18n.formatNumber(day.clean)}</s-table-cell>
          </s-table-row>
        ))}
      </s-table-body>
    </s-table>
  )
}

const legendKeys = { error: "errors", warning: "warnings", clean: "clean" } as const

/** The chart's key: a swatch and name for each result. */
export function ResultsLegend({ t }: { t: Translate }) {
  return (
    <s-stack direction="inline" gap="base" alignItems="center">
      {(["error", "warning", "clean"] as const).map((result) => (
        <s-stack key={result} direction="inline" gap="small-200" alignItems="center">
          <span
            aria-hidden="true"
            style={{ width: "8px", height: "8px", borderRadius: "2px", background: resultColors[result] }}
          />
          <s-text color="subdued">{t(`summary.${legendKeys[result]}`)}</s-text>
        </s-stack>
      ))}
    </s-stack>
  )
}
