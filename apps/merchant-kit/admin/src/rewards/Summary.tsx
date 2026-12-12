import type { GiftProduct } from "../../../shared/rewardsAdmin"
import { type Zone, zoneMinimum } from "../../../shared/rewardsShipping"
import type { Format } from "./format"
import { ScheduleBadge } from "./parts"
import {
  type CustomersField,
  type DatesField,
  type RewardsForm,
  offeredList,
  parseAmount,
  rewardDates,
  scheduleState,
  sortTiers
} from "./rewardsForm"

/** A reward's dates as a phrase, or null when it has none. */
function datesText(datesField: DatesField, timeZone: string, format: Format) {
  const { t } = format
  const { startsAt, endsAt } = rewardDates(datesField, timeZone)
  if (startsAt && endsAt) {
    return t("rewards.summary.datesBoth", { start: format.date(startsAt), end: format.date(endsAt) })
  }
  if (startsAt) {
    return t("rewards.summary.datesFrom", { start: format.date(startsAt) })
  }
  return endsAt ? t("rewards.summary.datesUntil", { end: format.date(endsAt) }) : null
}

/** A reward's dates and customers as one line, or null when it runs always, for everyone. */
function ruleLine(customers: CustomersField, datesField: DatesField, timeZone: string, format: Format) {
  const { t } = format
  const dates = datesText(datesField, timeZone, format)
  const tags = customers.match === "everyone" || customers.tags.length === 0 ? null : format.or(customers.tags)
  if (tags === null) {
    return dates
  }
  if (dates === null) {
    return t(customers.match === "any" ? "rewards.summary.ruleAnyAlone" : "rewards.summary.ruleNoneAlone", { tags })
  }
  const rule = t(customers.match === "any" ? "rewards.summary.ruleAny" : "rewards.summary.ruleNone", { tags })
  return t("rewards.summary.datesAndRule", { dates, rule })
}

/** Free shipping's zones by minimum: the page's, and each own minimum a zone keeps from the shipping settings. */
function zonesByMinimum(form: RewardsForm["freeShipping"], minimum: number, zones: readonly Zone[], rateIds: string[]) {
  const byMinimum = new Map<number, string[]>()
  for (const name of form.zones) {
    const own = form.ownMinimums.includes(name) ? zoneMinimum(zones, rateIds, name, minimum) : undefined
    const amount = typeof own === "number" ? own : minimum
    byMinimum.set(amount, [...(byMinimum.get(amount) ?? []), name])
  }
  return [...byMinimum].toSorted(([a], [b]) => a - b)
}

/** What shoppers get, from the form as it is now, beside the sections. */
export function Summary({
  form,
  products,
  zones,
  rateIds,
  currency,
  timeZone,
  format
}: {
  form: RewardsForm
  products: ReadonlyMap<string, GiftProduct>
  zones: readonly Zone[]
  /** The rates the page manages, whose own minimums the Summary names. */
  rateIds: string[]
  currency: string
  timeZone: string
  format: Format
}) {
  const { t, money } = format
  const { gifts, freeShipping } = form
  const tierLines = gifts.on
    ? sortTiers(gifts.tiers).flatMap((tier) => {
        const amount = parseAmount(tier.minimum)
        const list = offeredList(tier, products)
        if (amount === null || amount <= 0 || list === null) {
          return []
        }
        return [
          list.kind === "names"
            ? t("rewards.summary.tier", { amount: money(amount), gifts: format.or(list.names) })
            : t("rewards.summary.tierCount", { amount: money(amount), count: list.count })
        ]
      })
    : []
  const shippingMinimum = parseAmount(freeShipping.minimum)
  const shippingLines =
    freeShipping.on && shippingMinimum !== null && shippingMinimum > 0
      ? zonesByMinimum(freeShipping, shippingMinimum, zones, rateIds).map(([amount, names]) =>
          t("rewards.summary.zones", { amount: money(amount), zones: format.and(names) })
        )
      : []
  const giftsRule = ruleLine(gifts.customers, gifts.dates, timeZone, format)
  const shippingRule = ruleLine(freeShipping.customers, freeShipping.dates, timeZone, format)
  const group = (heading: string, dates: DatesField, rule: string | null, lines: readonly string[]) => (
    <s-stack gap="small-200">
      <s-stack direction="inline" gap="small-200" alignItems="center">
        <s-text type="strong">{heading}</s-text>
        <ScheduleBadge schedule={scheduleState(rewardDates(dates, timeZone))} format={format} />
      </s-stack>
      {rule && <s-text color="subdued">{rule}</s-text>}
      <s-unordered-list>
        {lines.map((line) => (
          <s-list-item key={line}>{line}</s-list-item>
        ))}
      </s-unordered-list>
    </s-stack>
  )
  return (
    <s-section heading={t("rewards.summary.heading")}>
      <s-stack gap="base">
        {tierLines.length === 0 && shippingLines.length === 0 && (
          <s-text color="subdued">{t("rewards.summary.empty")}</s-text>
        )}
        {tierLines.length > 0 && group(t("rewards.summary.gifts"), gifts.dates, giftsRule, tierLines)}
        {shippingLines.length > 0 &&
          group(t("rewards.summary.freeShipping"), freeShipping.dates, shippingRule, shippingLines)}
        <s-divider />
        <s-text color="subdued">{t("rewards.summary.currency", { currency })}</s-text>
      </s-stack>
    </s-section>
  )
}
