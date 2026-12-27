import { byMinimum, giftAttribute, type GiftSettings, type OrderAttribute } from "./rewards"

/**
 * Results: what each reward cost the store against the sales it came with. When an order comes in, the sync Worker
 * works out which rewards it got and what each cost then, from what the app wrote to the cart and the store's own
 * shipping rates, and keeps its amounts in step when it's refunded; the Rewards page shows their sums over a period,
 * beside the whole store's sales. Amounts are in the store's currency. See docs/rewards.md#results.
 */

/** The periods the Rewards page offers, in days. */
export const resultPeriods = [7, 30, 90] as const
export type ResultPeriod = (typeof resultPeriods)[number]
export const isResultPeriod = (days: number): days is ResultPeriod => resultPeriods.some((each) => each === days)

/**
 * Why a reward's cost is unknown: free shipping in a zone with carrier-calculated rates, which can't be priced after
 * the fact, or in a zone with no other rate for the order; or a gift with no cost per item or entered cost.
 */
export const unknownCostReasons = ["carrier-shipping", "no-other-rate", "gift-without-cost"] as const
export type UnknownCostReason = (typeof unknownCostReasons)[number]

/** What a reward cost the store: an amount, or why it can't be priced. */
export type RewardCost = { amount: number } | { unknown: UnknownCostReason }

/** The `reward` the Worker's database records free shipping under. A gift is recorded under its tier's ID. */
export const freeShippingReward = "free-shipping"

/** The line property that names a product gift's tier, which the storefront sets and checkout reads. */
export const rewardProperty = "_mk_rewards"

/** The HTML mark the Worker adds to the page it serves a shop that has had a rewarded order. */
export const rewardedOrdersMeta = "rewards-has-orders"

/** An amount to the cent. */
export const cents = (amount: number) => Math.round(amount * 100) / 100

/** An order's line as results read it. */
export type ResultLine = {
  /** The tier its `_reward` property names, or null. */
  reward: string | null
  variantId: string | null
  /** Shopify's cost per item for the variant, or null when it has none. */
  unitCost: number | null
  /** Whether its discounts cover a unit, as the Rewards discount does for a gift. */
  free: boolean
}

/**
 * A tier's gift an order got: the tier, at its amount then, and what the gift cost. `presentmentMinimum` is the tier's
 * own amount in the order's currency, when it had one: what checkout compared the order with in place of `minimum`.
 */
export type GiftReward = { tierId: string; minimum: number; presentmentMinimum: number | null; cost: RewardCost }

const giftCost = (amount: number | null): RewardCost =>
  amount === null ? { unknown: "gift-without-cost" } : { amount: cents(amount) }

/**
 * The gifts an order got, one per tier at most: a free line whose `_reward` names the tier and whose variant is one of
 * its product gifts, or the tier's cart attribute naming one of its custom gifts. A product gift costs its variant's
 * cost per item; a custom gift, the cost staff entered. `currencies` are the store's, which names the tiers' cart
 * attributes, and the order's, which a tier's own amount is in.
 */
export function orderGiftRewards(
  settings: GiftSettings,
  currencies: { store: string; order: string },
  attributes: readonly OrderAttribute[],
  lines: readonly ResultLine[]
): GiftReward[] {
  const chosen = new Map(attributes.map(({ key, value }) => [key, value]))
  return byMinimum(settings.tiers).flatMap((tier): GiftReward[] => {
    const reward = (cost: RewardCost) => ({
      tierId: tier.id,
      minimum: tier.minimum,
      presentmentMinimum: Object.hasOwn(tier.amounts, currencies.order) ? tier.amounts[currencies.order] : null,
      cost
    })
    const isGift = (line: ResultLine) =>
      tier.gifts.some(
        (gift) =>
          gift.type === "product" && gift.variantId === line.variantId && line.reward === `${tier.id}:${gift.id}`
      )
    const line = lines.find((each) => each.free && isGift(each))
    if (line) {
      return [reward(giftCost(line.unitCost))]
    }
    const name = chosen.get(giftAttribute(tier.id))
    const custom = tier.gifts.find((gift) => gift.type === "custom" && gift.id === name)
    return custom?.type === "custom" ? [reward(giftCost(custom.cost))] : []
  })
}

/** A shipping line of an order: the rate's name, whether a carrier priced it, and its price before discounts. */
export type ResultShippingLine = { title: string; carrier: boolean; price: number }

/** Whether an order shipped by one of the free rates Rewards manages: a $0 rate of that name, not a carrier's. */
export const gotFreeShipping = (lines: readonly ResultShippingLine[], rateNames: ReadonlySet<string>) =>
  lines.some((line) => !line.carrier && line.price === 0 && rateNames.has(line.title))

/** A rate's condition on the order's total, after discounts and before tax, or its weight in grams. */
export type RateCondition = { on: "price" | "weight"; bound: "atLeast" | "atMost"; value: number }

/** A rate in a shipping zone. A carrier-calculated rate has no price of its own. */
export type ResultRate = {
  id: string
  name: string
  active: boolean
  price: number | null
  conditions: RateCondition[]
}

/** A shipping zone: its countries, each with its provinces when it covers only some, and `*` for Rest of world. */
export type ResultZone = { countries: { code: string; provinces: string[] }[]; rates: ResultRate[] }

/** Where an order ships, without the address: its country and province codes. */
export type Destination = { country: string; province: string | null }

/** What a rate's conditions compare: the order's total after discounts, before tax, and its weight in grams. */
export type OrderMeasure = { subtotal: number; weight: number }

const covers = (zone: ResultZone, { country, province }: Destination) =>
  zone.countries.some(
    (each) =>
      each.code === country && (each.provinces.length === 0 || province === null || each.provinces.includes(province))
  )

/**
 * The zone of one shipping profile that an order ships to: the one covering its country and province, preferring one
 * with a free rate Rewards manages, or else the profile's Rest of world zone.
 */
export function destinationZone(
  zones: readonly ResultZone[],
  destination: Destination,
  managed: ReadonlySet<string>
): ResultZone | undefined {
  const covering = zones.filter((zone) => covers(zone, destination))
  return (
    covering.find((zone) => zone.rates.some((rate) => managed.has(rate.id))) ??
    covering[0] ??
    zones.find((zone) => zone.countries.some((each) => each.code === "*"))
  )
}

const meets = (condition: RateCondition, order: OrderMeasure) => {
  const measure = condition.on === "price" ? order.subtotal : order.weight
  return condition.bound === "atLeast" ? measure >= condition.value : measure <= condition.value
}

const applies = (rate: ResultRate, order: OrderMeasure) => rate.conditions.every((each) => meets(each, order))

/** The highest order total a rate is offered up to, or infinity when it has no such limit. */
const priceCap = (rate: ResultRate) =>
  Math.min(
    ...rate.conditions.filter((each) => each.on === "price" && each.bound === "atMost").map((each) => each.value)
  )

/**
 * The rates an order could have picked in a zone without free shipping, by name, at their cheapest. Stores often stop
 * their paid rates at free shipping's minimum, so when none is offered at the order's total, each name's rate that
 * goes highest counts as if it went on. Gives "carrier" when a carrier-calculated rate was offered, since it can't be
 * priced.
 */
function zoneOptions(zone: ResultZone, managed: ReadonlySet<string>, order: OrderMeasure) {
  const others = zone.rates.filter((rate) => rate.active && !managed.has(rate.id))
  if (others.some((rate) => rate.price === null && applies(rate, order))) {
    return "carrier" as const
  }
  let offered = others.filter((rate) => rate.price !== null && applies(rate, order))
  if (offered.length === 0) {
    const capped = others.filter(
      (rate) =>
        rate.price !== null &&
        priceCap(rate) < order.subtotal &&
        rate.conditions.every((each) => (each.on === "price" && each.bound === "atMost") || meets(each, order))
    )
    const highest = new Map<string, ResultRate>()
    for (const rate of capped) {
      const kept = highest.get(rate.name)
      if (!kept || priceCap(rate) > priceCap(kept)) {
        highest.set(rate.name, rate)
      }
    }
    offered = [...highest.values()]
  }
  const options = new Map<string, number>()
  for (const rate of offered) {
    const price = rate.price ?? 0
    options.set(rate.name, Math.min(options.get(rate.name) ?? price, price))
  }
  return options
}

/**
 * What free shipping cost an order: what it would have paid without it, the cheapest other rate in its zone, from the
 * zone's own rates and their price and weight conditions. `zones` has the order's zone in each shipping profile its
 * items ship from; Shopify offers a rate name only when every profile has it, and adds their prices together.
 */
export function freeShippingCost(
  zones: readonly ResultZone[],
  managed: ReadonlySet<string>,
  order: OrderMeasure
): RewardCost {
  const options = zones.map((zone) => zoneOptions(zone, managed, order))
  if (options.includes("carrier")) {
    return { unknown: "carrier-shipping" }
  }
  const byZone = options.filter((each) => each !== "carrier")
  const [first, ...rest] = byZone
  const totals = [...(first?.keys() ?? [])]
    .filter((name) => rest.every((each) => each.has(name)))
    .map((name) => byZone.reduce((sum, each) => sum + (each.get(name) ?? 0), 0))
  return totals.length === 0 ? { unknown: "no-other-rate" } : { amount: cents(Math.min(...totals)) }
}

/**
 * Free shipping's minimum order total for an order, from the free rates Rewards manages in its zones: the highest,
 * since Shopify offers a rate across profiles only when the order meets every profile's. Null when none has one.
 */
export function freeShippingMinimum(zones: readonly ResultZone[], managed: ReadonlySet<string>): number | null {
  const minimums = zones.flatMap((zone) =>
    zone.rates.flatMap((rate) =>
      managed.has(rate.id)
        ? rate.conditions.flatMap((each) => (each.on === "price" && each.bound === "atLeast" ? [each.value] : []))
        : []
    )
  )
  return minimums.length === 0 ? null : cents(Math.max(...minimums))
}

/** The tag the sync Worker adds to an order that refunds took below a reward it got. */
export const belowTierTag = "Below rewards tier"

/** An order's line as gift tiers count it: units left after refunds, at their price before discounts. */
export type CountedLine = {
  /** The tier its `_reward` property names, or null. */
  reward: string | null
  giftCard: boolean
  /** Whether the gifts' counting rule counted its product when the order came in. */
  counted: boolean
  unitPrice: number
  quantity: number
}

/**
 * What gift tiers count of an order, as checkout does: its subtotal before discounts, leaving out gift lines, gift
 * cards and products the counting rule left out. With each line's units left after refunds, it's what a refund leaves.
 */
export const giftSubtotal = (lines: readonly CountedLine[]) =>
  cents(
    lines.reduce(
      (sum, line) =>
        line.reward === null && !line.giftCard && line.counted ? sum + line.unitPrice * line.quantity : sum,
      0
    )
  )

/** An order's amounts as they stand, after any refunds. */
export type OrderAmounts = {
  /** Its subtotal after discounts and refunds, before shipping and tax: what free shipping's minimum counts. */
  sales: number
  /** What gift tiers count, or null when it isn't known. */
  giftSubtotal: number | null
  /** What gift tiers count in the order's own currency, or null when it isn't known. */
  presentmentGiftSubtotal: number | null
  /** Whether it has had a refund. */
  refunded: boolean
}

/**
 * A reward an order got, with the amount it needed then: its tier's, or free shipping's minimum. Null when unknown.
 * `presentmentMinimum` is a tier's own amount in the order's currency, when the tier had one.
 */
export type RecordedReward = {
  tierMinimum: number | null
  presentmentMinimum: number | null
  shippingMinimum: number | null
}

const below = (measure: number | null, minimum: number | null) =>
  measure !== null && minimum !== null && cents(measure) < cents(minimum)

/**
 * Whether an order is below one reward it got, the way checkout measured it: free shipping's minimum by sales, a tier
 * with its own amount in the order's currency by what gift tiers count in that currency, and any other tier by what
 * they count in the store's currency.
 */
function belowReward(order: OrderAmounts, { tierMinimum, presentmentMinimum, shippingMinimum }: RecordedReward) {
  if (tierMinimum === null) {
    return below(order.sales, shippingMinimum)
  }
  if (presentmentMinimum !== null) {
    return below(order.presentmentGiftSubtotal, presentmentMinimum)
  }
  return below(order.giftSubtotal, tierMinimum)
}

/**
 * Whether refunds took an order below a reward it got, each by its own measure. An order no refund touched never is,
 * nor one whose amounts aren't known.
 */
export const belowTier = (order: OrderAmounts, rewards: readonly RecordedReward[]) =>
  order.refunded && rewards.some((reward) => belowReward(order, reward))

/** A row of results: free shipping, or a tier at an amount, with its orders, their sales, and the known cost. */
export type ResultRow = {
  reward: "free-shipping" | "tier"
  /** The tier's amount, or null for free shipping. */
  minimum: number | null
  orders: number
  sales: number
  /** The costs that are known, added up, or null when none of the orders' costs is known. */
  cost: number | null
}

/** How many days before Rewards started the page compares the average order value with. */
export const daysBeforeRewards = 90

/** The store's own sales over some days, across all its orders, from Shopify's reports. */
export type StoreSales = {
  /** Gross sales less discounts, per order, as Shopify reports it. */
  averageOrderValue: number
  orders: number
}

/** What Shopify's reports say about the whole store, rewarded orders or not. */
export type StoreFigures = {
  /** The period, with its net sales: after discounts and refunds, before shipping and tax. */
  period: StoreSales & { netSales: number }
  /** The 90 days before Rewards started, which is the first order the Worker recorded. */
  beforeRewards: StoreSales
}

/** What the Rewards page shows for a period. */
export type RewardResults = {
  /** Whether the shop has ever had an order that got a reward, so the page shows Results at all. */
  rewarded: boolean
  /** Free shipping first, then the tiers by amount. */
  rows: ResultRow[]
  /** The period's orders with a cost that couldn't be priced, and how many for each reason. */
  unknown: { orders: number; reasons: { reason: UnknownCostReason; orders: number }[] }
  /** The period's orders that refunds took below a reward they got. */
  belowTier: number
  /** The whole store's sales, or null when the period has no rewarded order or Shopify's reports can't be read. */
  store: StoreFigures | null
}

/** A group of recorded rewards, as the database adds them up. */
export type ResultGroup = { minimum: number | null; orders: number; sales: number; cost: number | null; priced: number }

/** The rows of a period from the database's sums: free shipping first, then tiers by amount, to the cent. */
export function resultRows(groups: readonly ResultGroup[]): ResultRow[] {
  return groups
    .toSorted((a, b) => (a.minimum ?? -1) - (b.minimum ?? -1))
    .map((group) => ({
      reward: group.minimum === null ? "free-shipping" : "tier",
      minimum: group.minimum,
      orders: group.orders,
      sales: cents(group.sales),
      cost: group.priced > 0 ? cents(group.cost ?? 0) : null
    }))
}

/** Each reason's count of orders, in the order the page names them, leaving out reasons with none. */
export const unknownReasons = (counts: readonly { reason: string | null; orders: number }[]) =>
  unknownCostReasons.flatMap((reason) => {
    const orders = counts.find((each) => each.reason === reason)?.orders ?? 0
    return orders > 0 ? [{ reason, orders }] : []
  })
