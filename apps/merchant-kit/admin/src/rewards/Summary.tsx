import type { RewardDates } from "../../../shared/rewards"
import type { GiftProduct } from "../../../shared/rewardsCatalog"
import { type Zone, zoneMinimum, zoneLabel } from "../../../shared/rewardsShipping"
import type { Format } from "./format"
import { ScheduleBadge } from "./parts"
import {
  type CustomersField,
  type DatesField,
  datesOverlap,
  type RewardsForm,
  offeredList,
  parseAmount,
  rewardDates,
  scheduleState,
  sortTiers,
  type TierField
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

/**
 * A tier's own customers and dates as the end of its line: "for customers tagged Club member until Dec 24". Dates
 * this year leave out the year.
 */
function tierRule(tier: TierField, timeZone: string, format: Format) {
  const { t } = format
  const { match, tags } = tier.customers
  const customers =
    match === "everyone" || tags.length === 0
      ? null
      : t(match === "any" ? "rewards.summary.ruleAny" : "rewards.summary.ruleNone", { tags: format.or(tags) })
  const dates = tierDates(rewardDates(tier.dates, timeZone), format)
  return customers && dates ? t("rewards.summary.tierRuleBoth", { customers, dates }) : (customers ?? dates)
}

/** A tier's own dates as the end of its line: "from Dec 1 to Dec 24", "from Dec 1" or "until Dec 24". */
function tierDates({ startsAt, endsAt }: RewardDates, format: Format) {
  const { t } = format
  if (startsAt && endsAt) {
    return t("rewards.summary.tierDatesBoth", { start: format.shortDate(startsAt), end: format.shortDate(endsAt) })
  }
  if (startsAt) {
    return t("rewards.summary.tierDatesFrom", { start: format.shortDate(startsAt) })
  }
  return endsAt ? t("rewards.summary.tierDatesUntil", { end: format.shortDate(endsAt) }) : null
}

/** Free shipping's zones by minimum: the page's, and each own minimum a zone keeps from the shipping settings. */
export function zonesByMinimum(
  form: RewardsForm["freeShipping"],
  minimum: number,
  zones: readonly Zone[],
  rateIds: string[]
) {
  const byMinimum = new Map<number, string[]>()
  for (const name of form.zones) {
    const own = form.ownMinimums.includes(name) ? zoneMinimum(zones, rateIds, name, minimum) : undefined
    const amount = typeof own === "number" ? own : minimum
    byMinimum.set(amount, [...(byMinimum.get(amount) ?? []), zoneLabel(zones, name)])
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
  otherCurrencies,
  timeZone,
  format
}: {
  form: RewardsForm
  products: ReadonlyMap<string, GiftProduct>
  zones: readonly Zone[]
  /** The rates the page manages, whose own minimums the Summary names. */
  rateIds: string[]
  currency: string
  /** The other currencies the store sells in. */
  otherCurrencies: readonly string[]
  timeZone: string
  format: Format
}) {
  const { t, money } = format
  const { gifts, freeShipping } = form
  const giftDates = rewardDates(gifts.dates, timeZone)
  const tierLines = gifts.on
    ? sortTiers(gifts.tiers).flatMap((tier) => {
        const amount = parseAmount(tier.minimum)
        const list = offeredList(tier, products, gifts.stock)
        const dates = rewardDates(tier.dates, timeZone)
        // A tier shoppers won't see is left out: one with no gift on offer, one that ended, or one outside the
        // dates for all gifts.
        if (
          amount === null ||
          amount <= 0 ||
          list === null ||
          scheduleState(dates) === "ended" ||
          !datesOverlap(dates, giftDates)
        ) {
          return []
        }
        const line =
          list.kind === "names"
            ? t("rewards.summary.tier", { amount: money(amount), gifts: format.or(list.names) })
            : t("rewards.summary.tierCount", { amount: money(amount), count: list.count })
        const rule = tierRule(tier, timeZone, format)
        return [rule ? t("rewards.summary.tierWithRule", { tier: line, rule }) : line]
      })
    : []
  const ownAmounts = gifts.on
    ? otherCurrencies.filter((code) => gifts.tiers.some((tier) => (parseAmount(tier.amounts[code] ?? "") ?? 0) > 0))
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
    <div className="rw-summary">
      <s-stack direction="inline" gap="small-200" alignItems="center">
        <h3>{heading}</h3>
        <ScheduleBadge schedule={scheduleState(rewardDates(dates, timeZone))} format={format} />
      </s-stack>
      {rule && <p className="rw-sub">{rule}</p>}
      <ul className="rw-sub">
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </div>
  )
  return (
    <s-section>
      <s-stack gap="base">
        <s-heading>{t("rewards.summary.heading")}</s-heading>
        {tierLines.length === 0 && shippingLines.length === 0 && (
          <s-text color="subdued">{t("rewards.summary.empty")}</s-text>
        )}
        {shippingLines.length > 0 &&
          group(t("rewards.summary.freeShipping"), freeShipping.dates, shippingRule, shippingLines)}
        {shippingLines.length > 0 && tierLines.length > 0 && <s-divider />}
        {tierLines.length > 0 && group(t("rewards.summary.gifts"), gifts.dates, giftsRule, tierLines)}
        <p className="rw-sub">
          {ownAmounts.length > 0
            ? t("rewards.summary.ownAmounts", {
                count: ownAmounts.length,
                currencies: format.and(ownAmounts),
                currency
              })
            : t("rewards.summary.currency", { currency })}
        </p>
      </s-stack>
    </s-section>
  )
}
