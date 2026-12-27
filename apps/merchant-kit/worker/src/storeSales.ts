// The whole store's sales from Shopify's reports, which Results set the rewards beside: the period's average order
// value, orders and net sales, and the average order value of the 90 days before Rewards started. They come from
// ShopifyQL, which needs the read_reports scope. See docs/rewards.md#results.
import { type AdminQuery, request } from "../../shared/adminApi"
import { daysBeforeRewards, type ResultPeriod, type StoreFigures } from "../../shared/rewardsResults"

const salesQuery = `#graphql
  query RewardsStoreSales($period: String!, $before: String!) {
    period: shopifyqlQuery(query: $period) {
      tableData {
        rows
      }
      parseErrors
    }
    before: shopifyqlQuery(query: $before) {
      tableData {
        rows
      }
      parseErrors
    }
  }
`

/** A ShopifyQL result: one row of values by column name, or why the query couldn't be read. */
type Report = { tableData: { rows: unknown[] } | null; parseErrors: string[] }

type SalesData = { period: Report; before: Report }

const hour = 60 * 60 * 1000

/**
 * ShopifyQL for the store's sales from `since` hours before now until `until` hours before. ShopifyQL counts hour
 * offsets from the moment the query runs, so the period matches Results' own, which counts back from now.
 */
const salesReport = (metrics: readonly string[], since: number, until: number) =>
  `FROM sales SHOW ${metrics.join(", ")} SINCE -${since}h UNTIL ${until === 0 ? "now" : `-${until}h`}`

/** A metric's value in a report's one row: zero when the report has no row or the metric no value. */
function metric(report: Report, name: string) {
  if (report.parseErrors.length > 0 || !report.tableData) {
    throw new Error(report.parseErrors.join(" ") || "ShopifyQL gave no table")
  }
  const [row] = report.tableData.rows
  const value: unknown = typeof row === "object" && row !== null ? Reflect.get(row, name) : null
  const number = Number(value ?? 0)
  return Number.isFinite(number) ? number : 0
}

/**
 * The store's sales over the period, across all its orders, and the 90 days before Rewards started, which is when the
 * Worker recorded the shop's first rewarded order. Throws when Shopify's reports can't be read, as without the
 * read_reports scope.
 */
export async function storeFigures(
  query: AdminQuery,
  days: ResultPeriod,
  startedAt: Date,
  now: number
): Promise<StoreFigures> {
  const sinceStart = Math.max(1, Math.ceil((now - startedAt.getTime()) / hour))
  const { period, before } = await request<SalesData>(query, salesQuery, {
    period: salesReport(["average_order_value", "orders", "net_sales"], days * 24, 0),
    before: salesReport(["average_order_value", "orders"], sinceStart + daysBeforeRewards * 24, sinceStart)
  })
  return {
    period: {
      averageOrderValue: metric(period, "average_order_value"),
      orders: metric(period, "orders"),
      netSales: metric(period, "net_sales")
    },
    beforeRewards: { averageOrderValue: metric(before, "average_order_value"), orders: metric(before, "orders") }
  }
}
