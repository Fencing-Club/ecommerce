// The words Results shows for the Worker's sums: each row's name, cost and share of sales, and the line counting the
// orders whose cost is unknown. See docs/rewards-page.md#layout.
import type { ResultRow, RewardResults, UnknownCostReason } from "../../../shared/rewardsResults"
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
