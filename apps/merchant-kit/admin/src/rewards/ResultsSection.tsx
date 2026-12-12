import { type ResultPeriod, resultPeriods, type RewardResults } from "../../../shared/rewardsResults"
import { useMediaQuery } from "../useMediaQuery"
import type { Format } from "./format"
import { SectionHeader } from "./parts"
import { resultCost, resultName, unknownNote } from "./results"

/** Wide enough for the table's five columns; narrower, each reward is a short list item. */
const wideResults = "(min-width: 490px)"

/** A grey bar where a row will be, while the results load. */
const Bar = () => <s-box background="subdued" borderRadius="base" blockSize="32px" />

/**
 * Results: for free shipping and each tier, the orders that got it, their sales and its cost, over the period staff
 * pick. The period menu isn't part of the page's form, so changing it never brings up the save bar.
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
        {content()}
        {note && <s-text color="subdued">{note}</s-text>}
      </s-stack>
    </s-section>
  )
}
