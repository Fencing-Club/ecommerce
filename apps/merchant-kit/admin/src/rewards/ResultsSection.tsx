import type { ComponentChildren } from "preact"
import {
  type ResultPeriod,
  resultPeriods,
  type ResultRow,
  type RewardResults,
  type StoreFigures
} from "../../../shared/rewardsResults"
import { useMediaQuery } from "../useMediaQuery"
import type { Format } from "./format"
import { SectionHeader } from "./parts"
import {
  belowTierNote,
  belowTierOrdersUrl,
  orderValueLine,
  resultCost,
  resultName,
  rewardCost,
  unknownNote
} from "./results"

/** Wide enough for the table's five columns; narrower, each reward is a short list item. */
const wideResults = "(min-width: 490px)"

/** A grey bar where a row will be, while the results load. */
const Bar = () => <s-box background="subdued" borderRadius="base" blockSize="32px" />

/** One of the figures above the table: a label, a large value, and a line under it. */
function Figure({ label, value, children }: { label: string; value: string; children?: ComponentChildren }) {
  return (
    <s-box border="base" borderRadius="large" padding="small-100 base">
      <s-stack gap="small-500">
        <s-text color="subdued">{label}</s-text>
        <s-heading accessibilityRole="none" fontSize="large-200">
          {value}
        </s-heading>
        {children}
      </s-stack>
    </s-box>
  )
}

/**
 * The whole store's average order value against the 90 days before Rewards, and what the rewards cost against all its
 * sales: side by side when there's room, stacked on a phone.
 */
function Figures({
  store,
  rows,
  period,
  wide,
  format
}: {
  store: StoreFigures
  rows: readonly ResultRow[]
  period: ResultPeriod
  wide: boolean
  format: Format
}) {
  const { t, money } = format
  const line = orderValueLine(store, period, format)
  const cost = rewardCost(rows, store.period.netSales, format)
  return (
    <s-grid gridTemplateColumns={wide ? "1fr 1fr" : "1fr"} gap="small-100">
      <Figure label={t("rewards.results.averageOrderValue")} value={money(store.period.averageOrderValue)}>
        {line.trend ? (
          <s-grid gridTemplateColumns="auto 1fr" alignItems="center" gap="small-400">
            <s-icon
              type={line.trend === "up" ? "arrow-up" : "arrow-down"}
              tone={line.trend === "up" ? "success" : "critical"}
              size="small"
            />
            <s-text tone={line.trend === "up" ? "success" : "critical"}>{line.text}</s-text>
          </s-grid>
        ) : (
          <s-text color="subdued">{line.text}</s-text>
        )}
      </Figure>
      <Figure label={t("rewards.results.rewardCost")} value={cost.cost}>
        {cost.share && <s-text color="subdued">{cost.share}</s-text>}
      </Figure>
    </s-grid>
  )
}

/**
 * Results: the whole store's average order value and what the rewards cost against all its sales, then for free
 * shipping and each tier, the orders that got it, their sales after refunds and its cost, over the period staff pick.
 * The period menu isn't part of the page's form, so changing it never brings up the save bar.
 */
export function ResultsSection({
  results,
  period,
  onPeriod,
  loading,
  format
}: {
  /** The period's results, or undefined while they load. */
  results: RewardResults | undefined
  period: ResultPeriod
  onPeriod(period: ResultPeriod): void
  loading: boolean
  format: Format
}) {
  const { t, money } = format
  const wide = useMediaQuery(wideResults)
  const rows = results?.rows ?? []
  const note = results ? unknownNote(results.unknown, format) : null
  const below = results ? belowTierNote(results.belowTier, format) : null
  const unknownValue = t("rewards.results.unknownValue")

  /** A phone's line for a row's cost and its share of sales. */
  const costLine = (cost: string | null, share: string | null) => {
    if (cost === null) {
      return t("rewards.results.costUnknown")
    }
    return share === null ? t("rewards.results.costOnly", { cost }) : t("rewards.results.costAndShare", { cost, share })
  }

  const periodMenu = (
    <s-select
      label={t("rewards.results.period")}
      labelAccessibilityVisibility="exclusive"
      value={String(period)}
      onChange={(event) => {
        const chosen = resultPeriods.find((days) => String(days) === event.currentTarget.value)
        if (chosen) {
          onPeriod(chosen)
        }
      }}
    >
      {resultPeriods.map((days) => (
        <s-option key={days} value={String(days)}>
          {t(`rewards.results.periods.${days}`)}
        </s-option>
      ))}
    </s-select>
  )

  const content = () => {
    if (!results) {
      return (
        <s-stack gap="small-200">
          <Bar />
          <Bar />
          <Bar />
        </s-stack>
      )
    }
    if (rows.length === 0) {
      return (
        <s-box background="subdued" borderRadius="base" padding="large">
          <s-stack gap="small-200" alignItems="center">
            <s-icon type="chart-vertical" color="subdued" />
            <s-text color="subdued">{t("rewards.results.empty", { days: period })}</s-text>
          </s-stack>
        </s-box>
      )
    }
    if (wide) {
      return (
        <s-table loading={loading}>
          <s-table-header-row>
            <s-table-header listSlot="primary">{t("rewards.results.reward")}</s-table-header>
            <s-table-header listSlot="labeled" format="numeric">
              {t("rewards.results.orders")}
            </s-table-header>
            <s-table-header listSlot="labeled" format="currency">
              {t("rewards.results.sales")}
            </s-table-header>
            <s-table-header listSlot="labeled" format="currency">
              {t("rewards.results.cost")}
            </s-table-header>
            <s-table-header listSlot="labeled" format="numeric">
              {t("rewards.results.share")}
            </s-table-header>
          </s-table-header-row>
          <s-table-body>
            {rows.map((row) => {
              const { cost, share } = resultCost(row, format)
              return (
                <s-table-row key={row.minimum ?? "free-shipping"}>
                  <s-table-cell>
                    <s-text type="strong">{resultName(row, format)}</s-text>
                  </s-table-cell>
                  <s-table-cell>{format.number(row.orders)}</s-table-cell>
                  <s-table-cell>{money(row.sales)}</s-table-cell>
                  <s-table-cell>{cost ?? unknownValue}</s-table-cell>
                  <s-table-cell>{share ?? unknownValue}</s-table-cell>
                </s-table-row>
              )
            })}
          </s-table-body>
        </s-table>
      )
    }
    return (
      <s-box border="base" borderRadius="base">
        {rows.map((row, index) => {
          const { cost, share } = resultCost(row, format)
          return (
            <s-box key={row.minimum ?? "free-shipping"}>
              {index > 0 && <s-divider />}
              <s-box padding="small-100 base">
                <s-stack gap="small-500">
                  <s-text type="strong">{resultName(row, format)}</s-text>
                  <s-text>{t("rewards.results.ordersAndSales", { count: row.orders, sales: money(row.sales) })}</s-text>
                  <s-text>{costLine(cost, share)}</s-text>
                </s-stack>
              </s-box>
            </s-box>
          )
        })}
      </s-box>
    )
  }

  return (
    <s-section>
      <s-stack gap="base">
        <SectionHeader heading={t("rewards.results.heading")} schedule={null} action={periodMenu} format={format} />
        {results?.store && <Figures store={results.store} rows={rows} period={period} wide={wide} format={format} />}
        {content()}
        {(note || below) && (
          <s-stack gap="small-300">
            {note && <s-text color="subdued">{note}</s-text>}
            {below && (
              <s-stack direction={wide ? "inline" : "block"} gap="small-200">
                <s-text color="subdued">{below}</s-text>
                <s-link href={belowTierOrdersUrl}>{t("rewards.results.viewOrders")}</s-link>
              </s-stack>
            )}
          </s-stack>
        )}
      </s-stack>
    </s-section>
  )
}
