import { and, count, countDistinct, eq, gte, isNull, min, sum } from "drizzle-orm"
import { type AdminQuery, assertNoUserErrors, request } from "../../shared/adminApi"
import { type GiftCounting, type OrderAttribute, parseRewardsSettings } from "../../shared/rewards"
import { countsTowardTiers } from "../../shared/rewardsCheckout"
import {
  belowTier,
  belowTierTag,
  cents,
  type Destination,
  destinationZone,
  freeShippingCost,
  freeShippingMinimum,
  freeShippingReward,
  giftSubtotal,
  gotFreeShipping,
  type OrderAmounts,
  orderGiftRewards,
  type RateCondition,
  type RecordedReward,
  type ResultLine,
  type ResultPeriod,
  type RewardCost,
  type RewardResults,
  resultRows,
  type ResultZone,
  rewardProperty,
  unknownReasons
} from "../../shared/rewardsResults"
import { shippingCountry, nextShippingPage as nextPage } from "../../shared/rewardsShipping"
// Rewards' results: each order that got a reward, recorded when it comes in with what each reward cost the store then
// and kept in step when it's refunded, and the sums the Rewards page shows for a period. It keeps no customer details.
// See docs/rewards.md#results.
import { shippingModel } from "../../shared/shippingModel"
import { chunks, database } from "./db"
import { orderRewards, rewardOrders, uncountedOrderLines } from "./db/schema"
import { settingsAtOrder, flagGiftReview } from "./rewardHistory"
import type { Env } from "./shopify"
import { storeFigures } from "./storeSales"

/**
 * The order with what results need: the currency the customer paid in, its total before and after refunds, whether it
 * has had a refund, its weight, cart attributes, the country and province it ships to and its shipping lines, and each
 * line's `_mk_rewards`, price in both currencies, units left, variant, cost per item and shipping profile. The address's
 * country and province aren't protected customer data, unlike its street, city and zip, which this doesn't read.
 */
const orderQuery = `#graphql
  query RewardsOrder($id: ID!, $after: String,$shippingAfter:String,$profiles:Boolean!) {
    shop {
      currencyCode
      rewardsSettings: metafield(namespace: "$app", key: "rewards-settings") {
        updatedAt
        jsonValue
      }
    }
    order(id: $id) {
      createdAt
      cancelledAt
      presentmentCurrencyCode
      subtotalPriceSet {
        shopMoney {
          amount
        }
      }
      currentSubtotalPriceSet {
        shopMoney {
          amount
        }
      }
      refunds(first: 1) {
        id
      }
      totalWeight
      customAttributes {
        key
        value
      }
      shippingAddress {
        countryCodeV2
        provinceCode
      }
      shippingLines(first: 50,after:$shippingAfter) {
        pageInfo{hasNextPage endCursor}
        nodes {
          title
          carrierIdentifier
          originalPriceSet {
            shopMoney {
              amount
            }
          }
        }
      }
      lineItems(first: 100, after: $after) {
        pageInfo {
          hasNextPage
          endCursor
        }
        nodes {
          id
          requiresShipping
          isGiftCard
          quantity
          currentQuantity
          customAttributes {
            key
            value
          }
          originalUnitPriceSet {
            shopMoney {
              amount
            }
            presentmentMoney {
              amount
            }
          }
          totalDiscountSet {
            shopMoney {
              amount
            }
          }
          variant {
            id
            deliveryProfile @include(if:$profiles) {
              id
            }
            inventoryItem {
              unitCost {
                amount
              }
            }
          }
        }
      }
    }
  }
`

type Money = { shopMoney: { amount: string } }

/** An amount in the store's currency and the one the customer paid in. */
type MoneyBag = Money & { presentmentMoney: { amount: string } }

type OrderLineNode = {
  id: string
  requiresShipping: boolean
  isGiftCard: boolean
  quantity: number
  currentQuantity: number
  customAttributes: OrderAttribute[]
  originalUnitPriceSet: MoneyBag
  totalDiscountSet: Money
  variant: {
    id: string
    deliveryProfile: { id: string } | null
    inventoryItem: { unitCost: { amount: string } | null } | null
  } | null
}

type OrderData = {
  shop: { currencyCode: string; rewardsSettings: { updatedAt: string; jsonValue: unknown } | null }
  order: {
    createdAt: string
    cancelledAt: string | null
    presentmentCurrencyCode: string
    subtotalPriceSet: Money
    currentSubtotalPriceSet: Money
    refunds: { id: string }[]
    totalWeight: string | number | null
    customAttributes: OrderAttribute[]
    shippingAddress: { countryCodeV2: string | null; provinceCode: string | null } | null
    shippingLines: {
      pageInfo?: Page
      nodes: { title: string; carrierIdentifier: string | null; originalPriceSet: Money }[]
    }
    lineItems: { pageInfo: { hasNextPage: boolean; endCursor: string | null }; nodes: OrderLineNode[] }
  } | null
}

type Page = { hasNextPage: boolean; endCursor: string | null }
/** The order with every line, read a page at a time, or null when it's gone. */
async function readOrder(query: AdminQuery, id: string, profiles = false) {
  const lines: OrderLineNode[] = []
  const pages = new Set<string>()
  let after: string | null = null
  for (;;) {
    const data: OrderData = await request<OrderData>(query, orderQuery, { id, after, profiles })
    if (!data.order) {
      return null
    }
    lines.push(...data.order.lineItems.nodes)
    after = nextPage(data.order.lineItems.pageInfo, pages)
    if (!after) {
      const shippingPages = new Set<string>()
      const shipping = data.order.shippingLines
      let shippingAfter = nextPage(shipping.pageInfo, shippingPages)
      while (shippingAfter) {
        const more = await request<OrderData>(query, orderQuery, { id, shippingAfter, profiles })
        if (!more.order) {
          return null
        }
        shipping.nodes.push(...more.order.shippingLines.nodes)
        shippingAfter = nextPage(more.order.shippingLines.pageInfo, shippingPages)
      }
      return { shop: data.shop, order: data.order, lines }
    }
  }
}

const amount = (money: Money) => Number(money.shopMoney.amount)

const lineReward = (line: OrderLineNode) =>
  line.customAttributes.find(({ key }) => key === rewardProperty)?.value ?? null

const resultLine = (line: OrderLineNode): ResultLine => {
  const unitCost = line.variant?.inventoryItem?.unitCost
  return {
    reward: lineReward(line),
    variantId: line.variant?.id ?? null,
    unitCost: unitCost ? Number(unitCost.amount) : null,
    free: line.quantity === 1 && amount(line.totalDiscountSet) >= amount(line.originalUnitPriceSet) - 0.005
  }
}

/**
 * The order's amounts as they stand: its sales, what gift tiers count in the store's currency and the customer's, after
 * refunds, and if it has had one. `uncounted` holds the lines the counting rule left out when the order came in.
 */
const orderAmounts = ({ order, lines }: Found, uncounted: ReadonlySet<string>): OrderAmounts => {
  const counted = (unitPrice: (line: OrderLineNode) => number) =>
    giftSubtotal(
      lines.map((line) => ({
        reward: null,
        giftCard: line.isGiftCard,
        counted: !uncounted.has(line.id),
        unitPrice: unitPrice(line),
        quantity: line.currentQuantity
      }))
    )
  return {
    sales: cents(amount(order.currentSubtotalPriceSet)),
    giftSubtotal: counted((line) => amount(line.originalUnitPriceSet)),
    presentmentGiftSubtotal: counted((line) => Number(line.originalUnitPriceSet.presentmentMoney.amount)),
    refunded: order.refunds.length > 0
  }
}

/**
 * Each order line's product with whether it's in each collection, for gift tiers' counting rule. The Admin API's
 * `inCollection` takes one collection, so the query asks once per collection, with an alias each; they cost no more
 * than the product.
 */
const countedLinesQuery = (collections: number) => {
  const indexes = Array.from({ length: collections }, (_, index) => index)
  return `#graphql
  query RewardsCountedLines($id: ID!, $after: String, ${indexes.map((index) => `$c${index}: ID!`).join(", ")}) {
    order(id: $id) {
      lineItems(first: 100, after: $after) {
        pageInfo {
          hasNextPage
          endCursor
        }
        nodes {
          id
          product {
            ${indexes.map((index) => `c${index}: inCollection(id: $c${index})`).join("\n            ")}
          }
        }
      }
    }
  }
`
}

type CountedLinesData = {
  order: {
    lineItems: {
      pageInfo: { hasNextPage: boolean; endCursor: string | null }
      nodes: { id: string; product: Record<string, boolean> | null }[]
    }
  } | null
}

/**
 * The order's lines whose product the counting rule leaves out of gift tiers, as checkout did: for `except`, those in
 * any of the collections, and for `only`, those in none. Reads nothing while every product counts.
 */
async function uncountedLines(query: AdminQuery, orderId: string, counting: GiftCounting) {
  if (!counting || counting.collectionIds.length === 0) {
    return []
  }
  const document = countedLinesQuery(counting.collectionIds.length)
  const collections = Object.fromEntries(counting.collectionIds.map((id, index) => [`c${index}`, id]))
  const uncounted: string[] = []
  const seen = new Set<string>()
  let after: string | null = null
  do {
    const { order }: CountedLinesData = await request<CountedLinesData>(query, document, {
      id: orderId,
      after,
      ...collections
    })
    if (!order) {
      return uncounted
    }
    for (const { id, product } of order.lineItems.nodes) {
      const inCollections = product !== null && Object.values(product).some(Boolean)
      if (!countsTowardTiers(counting.mode, product && { isGiftCard: false, inCollections })) {
        uncounted.push(id)
      }
    }
    after = nextPage(order.lineItems.pageInfo, seen)
  } while (after)
  return uncounted
}

/** A shipping profile's zones, with every rate, carrier-calculated ones too, and their price and weight conditions. */
const zonesQuery = `#graphql
  query RewardsResultZones($id: ID!, $after: String,$methodsAfter:String) {
    deliveryProfile(id: $id) {
      version
      profileLocationGroups {
        locationGroup{id}
        locationGroupZones(first: 25, after: $after) {
          pageInfo {
            hasNextPage
            endCursor
          }
          nodes {
            zone {
              id
              countries {
                code {
                  countryCode
                  restOfWorld
                }
                provinces {
                  code
                }
              }
            }
            methodDefinitions(first: 25,after:$methodsAfter) {
              pageInfo{hasNextPage endCursor}
              nodes {
                id
                name
                active
                rateProvider {
                  ... on DeliveryRateDefinition {
                    price {
                      amount
                    }
                  }
                  ... on DeliveryParticipant {
                    id
                  }
                }
                methodConditions {
                  field
                  operator
                  conditionCriteria {
                    ... on MoneyV2 {
                      amount
                    }
                    ... on Weight {
                      unit
                      value
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
  }
`

type MethodNode = {
  id: string
  name: string
  active: boolean
  rateProvider: { price?: { amount: string } }
  methodConditions: {
    field: string
    operator: string
    conditionCriteria: { amount?: string; unit?: string; value?: number }
  }[]
}

type ZonesData = {
  deliveryProfile: {
    version: number
    profileLocationGroups: {
      locationGroup: { id: string }
      locationGroupZones: {
        pageInfo: { hasNextPage: boolean; endCursor: string | null }
        nodes: {
          zone: {
            id: string
            countries: { code: { countryCode: string | null; restOfWorld: boolean }; provinces: { code: string }[] }[]
          }
          methodDefinitions: { pageInfo?: Page; nodes: MethodNode[] }
        }[]
      }
    }[]
  } | null
}

const gramsPer: Record<string, number> = { GRAMS: 1, KILOGRAMS: 1000, OUNCES: 28.349523125, POUNDS: 453.59237 }

const bounds: Record<string, RateCondition["bound"]> = {
  GREATER_THAN_OR_EQUAL_TO: "atLeast",
  LESS_THAN_OR_EQUAL_TO: "atMost"
}

/** A rate's condition, with a weight in grams, or null for one results don't know. */
function condition({
  field,
  operator,
  conditionCriteria
}: MethodNode["methodConditions"][number]): RateCondition | null {
  const bound = bounds[operator]
  if (!bound) {
    return null
  }
  if (field === "TOTAL_PRICE" && conditionCriteria.amount !== undefined) {
    return { on: "price", bound, value: Number(conditionCriteria.amount) }
  }
  const grams = gramsPer[conditionCriteria.unit ?? ""]
  if (field === "TOTAL_WEIGHT" && grams && conditionCriteria.value !== undefined) {
    return { on: "weight", bound, value: conditionCriteria.value * grams }
  }
  return null
}

/** Every zone of a shipping profile, with all its rates. */
async function profileZones(query: AdminQuery, profileId: string, version: number) {
  const zones: (ResultZone & { id: string })[] = []
  const page = async (after: string | null, methodsAfter: string | null = null) => {
    const { deliveryProfile } = await request<ZonesData>(query, zonesQuery, { id: profileId, after, methodsAfter })
    if (!deliveryProfile) {
      throw new Error("Missing shipping profile")
    }
    if (deliveryProfile.version !== version) {
      return null
    }
    return deliveryProfile.profileLocationGroups
  }
  const first = await page(null)
  if (!first) {
    return null
  }
  for (const initial of first) {
    const select = (groups: typeof first | null) => {
      const match = groups?.find((group) => group.locationGroup?.id === initial.locationGroup?.id)
      if (!match) {
        throw new Error("Missing shipping group")
      }
      return match.locationGroupZones
    }
    const seen = new Set<string>()
    let after: string | null = null
    do {
      const group = select(after ? await page(after) : first)
      for (const { zone, methodDefinitions } of group.nodes) {
        const methods = [...methodDefinitions.nodes]
        const cursors = new Set<string>()
        let cursor = nextPage(methodDefinitions.pageInfo, cursors)
        while (cursor) {
          const more = select(await page(after, cursor)).nodes.find((row) => row.zone.id === zone.id)
          if (!more) {
            throw new Error("Missing shipping zone")
          }
          methods.push(...more.methodDefinitions.nodes)
          cursor = nextPage(more.methodDefinitions.pageInfo, cursors)
        }
        zones.push({
          id: zone.id,
          countries: zone.countries.map(({ code, provinces }) => ({
            code: shippingCountry(code),
            provinces: provinces.map((province) => province.code)
          })),
          rates: methods.map((node) => ({
            id: node.id,
            name: node.name,
            active: node.active,
            price: node.rateProvider.price ? Number(node.rateProvider.price.amount) : null,
            conditions: node.methodConditions.flatMap((each) => condition(each) ?? [])
          }))
        })
      }
      after = nextPage(group.pageInfo, seen)
    } while (after)
  }
  return zones
}

type Found = NonNullable<Awaited<ReturnType<typeof readOrder>>>

/**
 * Free shipping's cost for an order that may have got it, and its minimum order total then, or null when it didn't.
 * It reads only the shipping profiles the order's items ship from, and only when the order shipped at $0 by a rate that
 * isn't a carrier's.
 */
async function freeShipping(
  query: AdminQuery,
  { order, lines }: Found,
  rateIds: readonly string[],
  versions: Record<string, number> = {}
) {
  const shippingLines = order.shippingLines.nodes.map((line) => ({
    title: line.title,
    carrier: line.carrierIdentifier !== null,
    price: amount(line.originalPriceSet)
  }))
  if (rateIds.length === 0 || !shippingLines.some((line) => !line.carrier && line.price === 0)) {
    return null
  }
  const managed = new Set(rateIds)
  const profileIds = new Set<string>()
  for (const line of lines) {
    if (line.requiresShipping && !line.variant?.deliveryProfile) {
      return null
    }
    if (line.requiresShipping && line.variant?.deliveryProfile) {
      profileIds.add(line.variant.deliveryProfile.id)
    }
  }
  const profiles = []
  for (const id of profileIds) {
    if (!Number.isInteger(versions[id])) {
      return null
    }
    const zones = await profileZones(query, id, versions[id])
    if (!zones) {
      return null
    }
    profiles.push(zones)
  }
  const rateNames = new Set(
    profiles
      .flat()
      .flatMap((zone) =>
        zone.rates.flatMap((rate) => (managed.has(rate.id) && rate.active && rate.price === 0 ? [rate.name] : []))
      )
  )
  // An order only exposes titles. Do not attribute an ambiguous free option.
  for (const zone of profiles.flat()) {
    for (const rate of zone.rates) {
      if (!managed.has(rate.id) || !rate.active || rate.price !== 0) {
        rateNames.delete(rate.name)
      }
    }
  }
  if (!gotFreeShipping(shippingLines, rateNames)) {
    return null
  }
  const address = order.shippingAddress
  const destination: Destination | null = address?.countryCodeV2
    ? { country: address.countryCodeV2, province: address.provinceCode }
    : null
  const zones = destination ? profiles.flatMap((zones) => destinationZone(zones, destination, managed) ?? []) : []
  if (
    !zones.length ||
    zones.length !== profiles.length ||
    shippingLines.length !== 1 ||
    zones.some(
      (zone) =>
        zone.rates.filter(
          (rate) => managed.has(rate.id) && rate.active && rate.name === shippingLines[0].title && rate.price === 0
        ).length !== 1
    )
  ) {
    return null
  }
  const cost = freeShippingCost(zones, managed, {
    subtotal: amount(order.subtotalPriceSet),
    weight: Number(order.totalWeight ?? 0)
  })
  return { cost, minimum: freeShippingMinimum(zones, managed) }
}

const costColumns = (cost: RewardCost) =>
  "amount" in cost ? { cost: cost.amount, unknownCost: null } : { cost: null, unknownCost: cost.unknown }

/**
 * Records the rewards a new order got: free shipping, when it shipped by a free rate Rewards manages, and each tier's
 * gift. Each reward's cost and the amount it needed are worked out now, as the store has them. An order with none, or
 * a cancelled one, isn't kept. A duplicate event refreshes sales without repricing the original reward.
 */
export async function recordRewardOrder(
  env: Env,
  shop: string,
  query: AdminQuery,
  orderId: string,
  unavailable: ReadonlySet<string>
) {
  // A retried create event must not reprice a recorded gift or replace its exclusions after staff edit a tier.
  const [recorded] = await database(env)
    .select({ id: rewardOrders.orderId })
    .from(rewardOrders)
    .where(and(eq(rewardOrders.shop, shop), eq(rewardOrders.orderId, orderId)))
    .limit(1)
  if (recorded) {
    return recordRefund(env, shop, query, orderId)
  }
  let profiles = (await shippingModel(query)) === "profiles"
  const found = await readOrder(query, orderId, profiles).catch((error: unknown) => {
    if (!profiles) {
      throw error
    }
    profiles = false
    return readOrder(query, orderId)
  })
  if (!found || found.order.cancelledAt) {
    await forgetRewardOrders(env, shop, [orderId])
    return
  }
  const { shop: store, order, lines } = found
  if (!settingsAtOrder(store.rewardsSettings, order.createdAt)) {
    if (
      lines.some(
        (line) => resultLine(line).free && /^[A-Za-z0-9_-]{1,80}:[A-Za-z0-9_-]{1,80}$/.test(lineReward(line) ?? "")
      )
    ) {
      await flagGiftReview(query, orderId)
    }
    return
  }
  const settings = parseRewardsSettings(store.rewardsSettings?.jsonValue)
  const currencies = { store: store.currencyCode, order: order.presentmentCurrencyCode }
  const reserved = (settings.gifts.on ? settings.gifts.tiers : []).map((tier) => ({
    ...tier,
    gifts: tier.gifts.filter((gift) => gift.on && (gift.type !== "custom" || !unavailable.has(gift.id)))
  }))
  const gifts = orderGiftRewards(
    { ...settings.gifts, tiers: reserved },
    currencies,
    order.customAttributes,
    lines.map(resultLine)
  )
  const shipping =
    profiles && settings.freeShipping.on && (await shippingModel(query)) === "profiles"
      ? await freeShipping(query, found, settings.freeShipping.rateIds, settings.freeShipping.profileVersions).catch(
          () => null
        )
      : null
  const rewards = [
    ...(shipping
      ? [
          {
            shop,
            orderId,
            reward: freeShippingReward,
            tierMinimum: null,
            presentmentMinimum: null,
            shippingMinimum: shipping.minimum,
            ...costColumns(shipping.cost)
          }
        ]
      : []),
    ...gifts.map((gift) => ({
      shop,
      orderId,
      reward: gift.tierId,
      tierMinimum: gift.minimum,
      presentmentMinimum: gift.presentmentMinimum,
      shippingMinimum: null,
      ...costColumns(gift.cost)
    }))
  ]
  const db = database(env)
  const forget = [
    db.delete(orderRewards).where(and(eq(orderRewards.shop, shop), eq(orderRewards.orderId, orderId))),
    db.delete(rewardOrders).where(and(eq(rewardOrders.shop, shop), eq(rewardOrders.orderId, orderId)))
  ] as const
  if (rewards.length === 0) {
    await db.batch(forget)
    return
  }
  const excluded = await uncountedLines(query, orderId, settings.gifts.counting)
  for (const tier of reserved) {
    const item = lines.find(
      (line) =>
        resultLine(line).free &&
        tier.gifts.some(
          (gift) =>
            gift.type === "product" &&
            gift.variantId === line.variant?.id &&
            lineReward(line) === `${tier.id}:${gift.id}`
        )
    )
    if (item) {
      excluded.push(item.id)
    }
  }
  const uncounted = [...new Set(excluded)]
  // D1 binds at most 100 values to a query, so the lines go in a few at a time.
  const uncountedRows = chunks(
    uncounted.map((lineId) => ({ shop, orderId, lineId })),
    linesPerInsert
  ).map((rows) => db.insert(uncountedOrderLines).values(rows))
  await db.batch([
    ...forget,
    db.insert(rewardOrders).values({
      shop,
      orderId,
      orderedAt: new Date(order.createdAt),
      presentmentCurrency: order.presentmentCurrencyCode,
      ...orderAmounts(found, new Set(uncounted))
    }),
    db.insert(orderRewards).values(rewards),
    ...uncountedRows
  ])
}

/** How many uncounted lines one insert holds, at three values each. */
const linesPerInsert = 33

const tagMutation = `#graphql
  mutation RewardsBelowTierTag($id: ID!, $tags: [String!]!) {
    tagsAdd(id: $id, tags: $tags) {
      userErrors {
        message
      }
    }
  }
`

type TagData = { tagsAdd: { userErrors: { message: string }[] } }

/**
 * Keeps a rewarded order's amounts in step when it's refunded, so Results count its sales after refunds. When refunds
 * have taken it below a reward it got, it tags the order `Below rewards tier`, which staff can filter Orders by. Its
 * rewards and their costs stay as they were when it came in. An order Results don't hold is left alone, and a cancelled
 * one drops out.
 */
export async function recordRefund(env: Env, shop: string, query: AdminQuery, orderId: string) {
  const db = database(env)
  const order = and(eq(rewardOrders.shop, shop), eq(rewardOrders.orderId, orderId))
  const rewards = await db
    .select({
      tierMinimum: orderRewards.tierMinimum,
      presentmentMinimum: orderRewards.presentmentMinimum,
      shippingMinimum: orderRewards.shippingMinimum
    })
    .from(orderRewards)
    .where(and(eq(orderRewards.shop, shop), eq(orderRewards.orderId, orderId)))
  if (rewards.length === 0) {
    return
  }
  const found = await readOrder(query, orderId)
  if (!found || found.order.cancelledAt) {
    await forgetRewardOrders(env, shop, [orderId])
    return
  }
  const uncounted = await db
    .select({ lineId: uncountedOrderLines.lineId })
    .from(uncountedOrderLines)
    .where(and(eq(uncountedOrderLines.shop, shop), eq(uncountedOrderLines.orderId, orderId)))
  const amounts = orderAmounts(found, new Set(uncounted.map(({ lineId }) => lineId)))
  await db.update(rewardOrders).set(amounts).where(order)
  if (amounts.refunded && belowTier(amounts, rewards)) {
    const { tagsAdd } = await request<TagData>(query, tagMutation, { id: orderId, tags: [belowTierTag] })
    assertNoUserErrors(tagsAdd.userErrors)
  }
}

/** Drops orders from the results: a cancelled one, or those Shopify erases with a customer's data. */
export async function forgetRewardOrders(env: Env, shop: string, orderIds: readonly string[]) {
  const db = database(env)
  const [first, ...rest] = orderIds.flatMap((orderId) => [
    db.delete(orderRewards).where(and(eq(orderRewards.shop, shop), eq(orderRewards.orderId, orderId))),
    db.delete(rewardOrders).where(and(eq(rewardOrders.shop, shop), eq(rewardOrders.orderId, orderId)))
  ])
  if (first) {
    await db.batch([first, ...rest])
  }
}

/** Drops all of a shop's results, for Shopify's shop redaction. */
export async function forgetShopResults(env: Env, shop: string) {
  const db = database(env)
  await db.batch([
    db.delete(orderRewards).where(eq(orderRewards.shop, shop)),
    db.delete(rewardOrders).where(eq(rewardOrders.shop, shop))
  ])
}

/** Whether a shop has ever had an order that got a reward. */
export async function hasRewardedOrders(env: Env, shop: string) {
  const found = await database(env)
    .select({ orderId: rewardOrders.orderId })
    .from(rewardOrders)
    .where(eq(rewardOrders.shop, shop))
    .limit(1)
    .get()
  return found !== undefined
}

const day = 24 * 60 * 60 * 1000

/** How many of the given orders refunds took below a reward they got, from a row for each reward they got. */
function countBelowTier(rows: readonly (OrderAmounts & RecordedReward & { orderId: string })[]) {
  const orders = new Map<string, { amounts: OrderAmounts; rewards: RecordedReward[] }>()
  for (const { orderId, sales, giftSubtotal, presentmentGiftSubtotal, refunded, ...reward } of rows) {
    const order = orders.get(orderId) ?? {
      amounts: { sales, giftSubtotal, presentmentGiftSubtotal, refunded },
      rewards: []
    }
    order.rewards.push(reward)
    orders.set(orderId, order)
  }
  return [...orders.values()].filter(({ amounts, rewards }) => belowTier(amounts, rewards)).length
}

/**
 * A period's results: for free shipping and each tier, by its amount at the time, the orders that got it, their sales
 * after refunds and the costs that are known; how many orders' costs are unknown, by reason; how many orders refunds
 * took below a reward; and, when the period has rewarded orders, the whole store's sales from Shopify's reports. Those
 * are left out when the reports can't be read, as before staff grant the read_reports scope.
 */
export async function rewardResults(
  env: Env,
  shop: string,
  days: ResultPeriod,
  query: AdminQuery | null,
  now = Date.now()
): Promise<RewardResults> {
  const db = database(env)
  const inPeriod = and(eq(orderRewards.shop, shop), gte(rewardOrders.orderedAt, new Date(now - days * day)))
  const joined = and(eq(rewardOrders.shop, orderRewards.shop), eq(rewardOrders.orderId, orderRewards.orderId))
  const [rewarded, groups, unknown, reasons, refunded, first] = await Promise.all([
    hasRewardedOrders(env, shop),
    db
      .select({
        minimum: orderRewards.tierMinimum,
        orders: count(),
        sales: sum(rewardOrders.sales).mapWith(Number),
        cost: sum(orderRewards.cost).mapWith(Number),
        priced: count(orderRewards.cost)
      })
      .from(orderRewards)
      .innerJoin(rewardOrders, joined)
      .where(inPeriod)
      .groupBy(orderRewards.tierMinimum),
    db
      .select({ orders: countDistinct(orderRewards.orderId) })
      .from(orderRewards)
      .innerJoin(rewardOrders, joined)
      .where(and(inPeriod, isNull(orderRewards.cost)))
      .get(),
    db
      .select({ reason: orderRewards.unknownCost, orders: countDistinct(orderRewards.orderId) })
      .from(orderRewards)
      .innerJoin(rewardOrders, joined)
      .where(and(inPeriod, isNull(orderRewards.cost)))
      .groupBy(orderRewards.unknownCost),
    db
      .select({
        orderId: rewardOrders.orderId,
        sales: rewardOrders.sales,
        giftSubtotal: rewardOrders.giftSubtotal,
        presentmentGiftSubtotal: rewardOrders.presentmentGiftSubtotal,
        refunded: rewardOrders.refunded,
        tierMinimum: orderRewards.tierMinimum,
        presentmentMinimum: orderRewards.presentmentMinimum,
        shippingMinimum: orderRewards.shippingMinimum
      })
      .from(orderRewards)
      .innerJoin(rewardOrders, joined)
      .where(and(inPeriod, eq(rewardOrders.refunded, true))),
    db
      .select({ startedAt: min(rewardOrders.orderedAt) })
      .from(rewardOrders)
      .where(eq(rewardOrders.shop, shop))
      .get()
  ])
  const rows = resultRows(groups)
  const startedAt = first?.startedAt
  const store =
    query && startedAt && rows.length > 0
      ? await storeFigures(query, days, startedAt, now).catch((error: unknown) => {
          console.warn(`Shopify's sales reports for ${shop} couldn't be read`, error)
          return null
        })
      : null
  return {
    rewarded,
    rows,
    unknown: { orders: unknown?.orders ?? 0, reasons: unknownReasons(reasons) },
    belowTier: countBelowTier(refunded),
    store
  }
}
