// The words Results shows for the Worker's sums: each row's name, cost and share of sales, the line counting the
// orders whose cost is unknown, the two figures above the table, and the note on orders refunds took below their tier.
// See docs/rewards-page.md#layout.
import {
  belowTierTag,
  cents,
  daysBeforeRewards,
  type ResultPeriod,
  type ResultRow,
  type RewardResults,
  type StoreFigures,
  type UnknownCostReason
} from "../../../shared/rewardsResults"
import type { Format } from "./format"

const reasonKeys: Record<UnknownCostReason, string> = {
  "carrier-shipping": "carrierShipping",
  "no-other-rate": "noOtherRate",
  "gift-without-cost": "giftWithoutCost"
}

/** A row's name: Free shipping, or the tier by its amount, as the Gifts section names it. */
export const resultName = (row: ResultRow, { t, money }: Format) =>
  row.minimum === null ? t("rewards.freeShipping.heading") : t("rewards.gifts.tier", { amount: money(row.minimum) })

/** A row's known cost and that cost's share of its sales, each null when it can't be told. */
export function resultCost(row: ResultRow, { money, percent }: Format) {
  return {
    cost: row.cost === null ? null : money(row.cost),
    share: row.cost === null || row.sales <= 0 ? null : percent(row.cost / row.sales)
  }
}

/** The line that counts the period's orders whose cost is unknown, and why, or null when every cost is known. */
export function unknownNote({ orders, reasons }: RewardResults["unknown"], format: Format) {
  if (orders === 0) {
    return null
  }
  const why = reasons.map(({ reason, orders: count }) =>
    format.t(`rewards.results.reasons.${reasonKeys[reason]}`, { count })
  )
  return format.t("rewards.results.unknown", { count: orders, reasons: format.list(why) })
}

/** The fewest orders the period and the days before Rewards each need for their average order values to compare. */
const fewestOrders = 30

/**
 * The line under the average order value: how far it went up or down from the 90 days before Rewards, as a share of
 * the value then to a tenth of a percent, displayed in a badge, or why it can't compare, with no orders before
 * or too few on either side.
 */
export function orderValueLine({ period, beforeRewards }: StoreFigures, days: ResultPeriod, format: Format) {
  const { t, money, percent } = format
  const before = beforeRewards.averageOrderValue
  if (beforeRewards.orders === 0 || before <= 0) {
    return { text: t("rewards.results.orderValue.noneBefore"), trend: null }
  }
  if (period.orders < fewestOrders || beforeRewards.orders < fewestOrders) {
    return { text: t("rewards.results.orderValue.tooFew", { days }), trend: null }
  }
  const difference = (period.averageOrderValue - before) / before
  const change = Math.round(Math.abs(difference) * 1000) / 1000
  const values = { change: percent(change), before: money(before), days: daysBeforeRewards }
  if (change === 0) {
    return { text: t("rewards.results.orderValue.same", values), trend: null }
  }
  const trend = difference > 0 ? "up" : "down"
  return {
    text: t("rewards.results.orderValue.baseline", values),
    change: t(`rewards.results.orderValue.${trend}`, values),
    trend
  }
}

/**
 * The reward cost figure: what the table's Cost column adds up to, and that cost's share of the whole store's net
 * sales, or no share when the store had none.
 */
export function rewardCost(rows: readonly ResultRow[], netSales: number, { t, money, percent }: Format) {
  if (rows.length > 0 && rows.every((row) => row.cost === null)) {
    return { cost: t("rewards.results.unknownValue"), share: null }
  }
  const cost = cents(rows.reduce((sum, row) => sum + (row.cost ?? 0), 0))
  return {
    cost: money(cost),
    share: netSales > 0 ? t("rewards.results.shareOfSales", { share: percent(cost / netSales) }) : null
  }
}

/** The note on the period's orders that refunds took below a reward they got, or null when there are none. */
export const belowTierNote = (orders: number, { t }: Format) =>
  orders === 0 ? null : t("rewards.results.belowTier", { count: orders })

/** The admin's Orders list, filtered to the orders the Worker tagged when refunds took them below a reward. */
export const belowTierOrdersUrl = `shopify://admin/orders?tag=${encodeURIComponent(belowTierTag)}`
