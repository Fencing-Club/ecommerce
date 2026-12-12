import { maxCollectionsPerList } from "../../../shared/offer"
import {
  byMinimum,
  type CustomerRule,
  type FreeShippingSettings,
  type Gift,
  type GiftSettings,
  type GiftStock,
  localTime,
  type RewardDates,
  type RewardsSettings,
  withinDates
} from "../../../shared/rewards"
import type { GiftProduct } from "../../../shared/rewardsAdmin"
import { maxRuleTags, maxTiers, rewardedTag } from "../../../shared/rewardsCheckout"
import { type FreeShippingForm, type FoundRate, readFreeShippingForm, type Zone } from "../../../shared/rewardsShipping"

/**
 * The Rewards page's form: what each field holds as typed, how it turns into settings, the checks Save runs and the
 * Summary. See docs/rewards-page.md.
 */

/** Up to 20 product gifts across every tier: Liquid looks up at most 20 products by handle on a page. */
export const maxProductGifts = 20

export type CustomersField = { match: "everyone" | "any" | "none"; tags: string[] }

/** Dates as the fields hold them: a date and a time in the store's time zone. */
export type DatesField = { set: boolean; startDate: string; startTime: string; endDate: string; endTime: string }

export type FreeShippingField = {
  on: boolean
  minimum: string
  name: string
  zones: string[]
  ownMinimums: string[]
  customers: CustomersField
  dates: DatesField
}

/** Shopify passes at most 100 collection IDs to checkout, so counting names 100 at most. */
export const maxCountingCollections = maxCollectionsPerList

/** A collection as the Collections field shows it. */
export type CollectionChip = { id: string; title: string }

/** What counts toward tiers: all products, or all but, or only, products in the collections. */
export type CountingField = { mode: "all" | "except" | "only"; collections: CollectionChip[] }

/**
 * A tier as typed. `amounts` holds its own amount for each other currency, blank to convert. Its customers' Everyone
 * reads "Same as all gifts": the tier adds no rule of its own.
 */
export type TierField = {
  id: string
  minimum: string
  amounts: Record<string, string>
  customers: CustomersField
  dates: DatesField
  gifts: Gift[]
}

export type GiftsField = {
  on: boolean
  customers: CustomersField
  counting: CountingField
  dates: DatesField
  oncePerCustomer: boolean
  addCustomGiftsToOrders: boolean
  tiers: TierField[]
  /** Each tracked custom gift's stock, by gift ID. A gift that isn't in it isn't tracked. */
  stock: Record<string, number>
}

export type RewardsForm = { freeShipping: FreeShippingField; gifts: GiftsField }

const everyone: CustomersField = { match: "everyone", tags: [] }

const customersField = (rule: CustomerRule | null): CustomersField =>
  rule ? { match: rule.match, tags: rule.tags } : everyone

const customerRule = (field: CustomersField): CustomerRule | null =>
  field.match === "everyone" ? null : { match: field.match, tags: field.tags }

/** An amount as the field shows it: two decimals, or empty. */
export const amountField = (amount: number | null) => (amount === null ? "" : amount.toFixed(2))

/** An amount field's value, to the cent, or null when it's empty or not a number. */
export function parseAmount(value: string) {
  const amount = Number(value.replace(/,/g, "").trim())
  return value.trim() === "" || !Number.isFinite(amount) ? null : Math.round(amount * 100) / 100
}

export const noDates: DatesField = { set: false, startDate: "", startTime: "00:00", endDate: "", endTime: "00:00" }

/** A UTC time as the store's date and time fields. */
function localFields(time: string | null, timeZone: string) {
  if (!time) {
    return { date: "", time: "00:00" }
  }
  const local = localTime(time, timeZone)
  return { date: local.slice(0, 10), time: local.slice(11, 16) }
}

export function datesField(dates: RewardDates, timeZone: string): DatesField {
  if (dates.startsAt === null && dates.endsAt === null) {
    return noDates
  }
  const start = localFields(dates.startsAt, timeZone)
  const end = localFields(dates.endsAt, timeZone)
  return { set: true, startDate: start.date, startTime: start.time, endDate: end.date, endTime: end.time }
}

/** The UTC time of a date and time in the store's time zone. */
export function storeTime(date: string, time: string, timeZone: string) {
  const [year, month, day] = date.split("-").map(Number)
  const [hour, minute] = (time || "00:00").split(":").map(Number)
  const asUtc = Date.UTC(year, month - 1, day, hour, minute)
  // The store's offset at that moment: how far its clock is from UTC. Read twice so a time near a clock change lands.
  const offset = (utc: number) => Date.parse(`${localTime(new Date(utc).toISOString(), timeZone)}Z`) - utc
  const guess = asUtc - offset(asUtc)
  return new Date(asUtc - offset(guess)).toISOString()
}

/** The dates a field gives, as UTC times. An empty date is no start or no end. */
export function rewardDates(field: DatesField, timeZone: string): RewardDates {
  if (!field.set) {
    return { startsAt: null, endsAt: null }
  }
  return {
    startsAt: field.startDate ? storeTime(field.startDate, field.startTime, timeZone) : null,
    endsAt: field.endDate ? storeTime(field.endDate, field.endTime, timeZone) : null
  }
}

/** What the form shows beyond the settings and the rates. */
export type FormSources = {
  timeZone: string
  /** The other currencies the store sells in. Amounts for a currency it no longer sells in are dropped. */
  otherCurrencies: readonly string[]
  /** The counting collections that still exist, by global ID. */
  collections: ReadonlyMap<string, CollectionChip>
  stock: GiftStock
}

/** A tier's own amounts as the fields show them, for the currencies the store sells in. */
const amountFields = (amounts: Record<string, number>, currencies: readonly string[]) =>
  Object.fromEntries(
    currencies.flatMap((currency) => (currency in amounts ? [[currency, amountField(amounts[currency])]] : []))
  )

/** The form for the saved settings and the rates as they are. */
export function toForm(
  settings: RewardsSettings,
  zones: readonly Zone[],
  { timeZone, otherCurrencies, collections, stock }: FormSources
): RewardsForm {
  const { counting } = settings.gifts
  const rates = readFreeShippingForm(zones, settings.freeShipping.rateIds)
  return {
    freeShipping: {
      // Deleting the rate from every zone in the shipping settings turns free shipping off.
      on: settings.freeShipping.on && rates.zones.length > 0,
      minimum: amountField(rates.minimum),
      name: rates.name,
      zones: rates.zones,
      ownMinimums: rates.ownMinimums,
      customers: customersField(settings.freeShipping.customers),
      dates: datesField(settings.freeShipping, timeZone)
    },
    gifts: {
      on: settings.gifts.on,
      customers: customersField(settings.gifts.customers),
      counting: {
        mode: counting?.mode ?? "all",
        // A deleted collection drops out, as it no longer counts or leaves anything out.
        collections: (counting?.collectionIds ?? []).flatMap((id) => {
          const collection = collections.get(id)
          return collection ? [{ id, title: collection.title }] : []
        })
      },
      dates: datesField(settings.gifts, timeZone),
      oncePerCustomer: settings.gifts.oncePerCustomer,
      addCustomGiftsToOrders: settings.gifts.addCustomGiftsToOrders,
      tiers: byMinimum(settings.gifts.tiers).map((tier) => ({
        id: tier.id,
        minimum: amountField(tier.minimum),
        amounts: amountFields(tier.amounts, otherCurrencies),
        customers: customersField(tier.customers),
        dates: datesField(tier, timeZone),
        gifts: tier.gifts
      })),
      stock: Object.fromEntries(stock)
    }
  }
}

/** Fills Free shipping from a free rate the store already has, which checking Offer free shipping takes over. */
export function takeOverField(field: FreeShippingField, zones: readonly Zone[], found: FoundRate): FreeShippingField {
  const rates = readFreeShippingForm(zones, found.rateIds)
  return {
    ...field,
    on: true,
    minimum: amountField(rates.minimum),
    name: rates.name,
    zones: rates.zones,
    ownMinimums: rates.ownMinimums
  }
}

/** The rates' part of Free shipping, as saving takes it. */
export const freeShippingForm = (field: FreeShippingField): FreeShippingForm => ({
  minimum: parseAmount(field.minimum),
  name: field.name.trim(),
  zones: field.zones,
  ownMinimums: field.ownMinimums.filter((zone) => field.zones.includes(zone))
})

/** Free shipping's settings from the form. Rate IDs come from the save. */
export const freeShippingSettings = (
  field: FreeShippingField,
  timeZone: string,
  rateIds: string[]
): FreeShippingSettings => ({
  on: field.on,
  ...rewardDates(field.dates, timeZone),
  customers: customerRule(field.customers),
  rateIds
})

/** A tier's own amounts from its fields: those filled in, more than 0. */
const tierAmounts = (amounts: Record<string, string>) =>
  Object.fromEntries(
    Object.entries(amounts).flatMap(([currency, value]) => {
      const amount = parseAmount(value)
      return amount !== null && amount > 0 ? [[currency, amount]] : []
    })
  )

/** Gift settings from the form, tiers lowest first. Stock isn't part of them: the Worker keeps it. */
export const giftSettings = (field: GiftsField, timeZone: string): GiftSettings => ({
  on: field.on,
  ...rewardDates(field.dates, timeZone),
  customers: customerRule(field.customers),
  counting:
    field.counting.mode === "all"
      ? null
      : { mode: field.counting.mode, collectionIds: field.counting.collections.map(({ id }) => id) },
  oncePerCustomer: field.oncePerCustomer,
  addCustomGiftsToOrders: field.addCustomGiftsToOrders,
  tiers: byMinimum(
    field.tiers.map((tier) => ({
      id: tier.id,
      minimum: parseAmount(tier.minimum) ?? 0,
      amounts: tierAmounts(tier.amounts),
      customers: customerRule(tier.customers),
      ...rewardDates(tier.dates, timeZone),
      gifts: tier.gifts
    }))
  )
})

/**
 * The stock changes a save sends the Worker: each tracked custom gift whose count staff changed, and null for a gift
 * no longer tracked or no longer in any tier. Counts staff didn't touch aren't sent, so orders taken while the page was
 * open aren't overwritten.
 */
export function stockChanges(field: GiftsField, saved: GiftsField): Record<string, number | null> {
  const customIds = new Set(
    field.tiers.flatMap((tier) => tier.gifts.flatMap((gift) => (gift.type === "custom" ? [gift.id] : [])))
  )
  const changes: Record<string, number | null> = {}
  for (const [id, count] of Object.entries(field.stock)) {
    if (customIds.has(id) && saved.stock[id] !== count) {
      changes[id] = count
    }
  }
  for (const id of Object.keys(saved.stock)) {
    if (!customIds.has(id) || !(id in field.stock)) {
      changes[id] = null
    }
  }
  return changes
}

/** Tiers lowest first, as the page shows them after a save. */
export const sortTiers = (tiers: readonly TierField[]) =>
  tiers.toSorted((a, b) => (parseAmount(a.minimum) ?? 0) - (parseAmount(b.minimum) ?? 0))

/** Where a check's problem is, so the banner can link to it and the field can show it. */
export type ProblemField =
  | "freeShipping.minimum"
  | "freeShipping.name"
  | "freeShipping.zones"
  | "freeShipping.tags"
  | "freeShipping.dates"
  | "gifts.tags"
  | "gifts.collections"
  | "gifts.dates"
  | "gifts.tiers"
  | `tier.${string}.minimum`
  | `tier.${string}.gifts`
  | `tier.${string}.rules`
  | `currency.${string}.${string}`

/**
 * A check's problem: the message key and, for a tier, its ID. A currency amount that isn't more than an earlier
 * tier's names that tier's amount, in the currency and in the store's.
 */
export type Problem = {
  field: ProblemField
  message: string
  tierId?: string
  before?: { currency: string; amount: number; minimum: number }
}

/** A customers and dates check's problem, before it's placed in a section, a tier or the tier dialog. */
export type RuleProblem = { field: "tags" | "dates"; message: "enterTag" | "endAfterStart" | "endInFuture" }

/** The checks for customers and dates. Only changed dates must end in the future. */
export function ruleChecks(
  field: { customers: CustomersField; dates: DatesField },
  saved: DatesField,
  timeZone: string,
  now: number
): RuleProblem[] {
  const problems: RuleProblem[] = []
  if (field.customers.match !== "everyone" && field.customers.tags.length === 0) {
    problems.push({ field: "tags", message: "enterTag" })
  }
  const { startsAt, endsAt } = rewardDates(field.dates, timeZone)
  const datesChanged = JSON.stringify(field.dates) !== JSON.stringify(saved)
  if (startsAt && endsAt && Date.parse(endsAt) <= Date.parse(startsAt)) {
    problems.push({ field: "dates", message: "endAfterStart" })
  } else if (endsAt && datesChanged && Date.parse(endsAt) <= now) {
    problems.push({ field: "dates", message: "endInFuture" })
  }
  return problems
}

const ruleProblems = (
  section: "freeShipping" | "gifts",
  field: { customers: CustomersField; dates: DatesField },
  saved: DatesField,
  timeZone: string,
  now: number
): Problem[] =>
  ruleChecks(field, saved, timeZone, now).map(({ field: part, message }) => ({ field: `${section}.${part}`, message }))

/**
 * The checks for each other currency's amounts: a filled-in amount is more than 0, and more than the amount of the
 * nearest lower tier that has one in that currency. A blank converts, so it has nothing to compare.
 */
function currencyProblems(tiers: readonly TierField[], currencies: readonly string[]): Problem[] {
  const sorted = sortTiers(tiers)
  return currencies.flatMap((currency) => {
    const problems: Problem[] = []
    let before: { amount: number; minimum: number } | null = null
    for (const tier of sorted) {
      const value = tier.amounts[currency] ?? ""
      if (value.trim() === "") {
        continue
      }
      const amount = parseAmount(value)
      const field = `currency.${currency}.${tier.id}` as const
      if (amount === null || amount <= 0) {
        problems.push({ field, message: "enterAmount", tierId: tier.id })
        continue
      }
      if (before && amount <= before.amount) {
        problems.push({ field, message: "moreThanTier", tierId: tier.id, before: { currency, ...before } })
      }
      before = { amount, minimum: parseAmount(tier.minimum) ?? 0 }
    }
    return problems
  })
}

/** The problems Save stops for, in the order the page shows its fields. */
/**
 * Every tag the gifts' customer rules name goes to checkout in one list, which holds 100 at most. The problem goes on
 * the rule whose tags take the list past that: the gifts' rule, with the tag one gift order per customer adds, or the
 * first tier's rule that does.
 */
function tagLimitProblems(gifts: GiftsField): Problem[] {
  const named = new Set<string>()
  const add = ({ match, tags }: CustomersField) => {
    if (match !== "everyone") {
      for (const tag of tags) {
        named.add(tag)
      }
    }
  }
  add(gifts.customers)
  if (gifts.oncePerCustomer) {
    named.add(rewardedTag)
  }
  if (named.size > maxRuleTags) {
    return [{ field: "gifts.tags", message: "tooManyTags" }]
  }
  for (const tier of gifts.tiers) {
    add(tier.customers)
    if (named.size > maxRuleTags) {
      return [{ field: `tier.${tier.id}.rules`, message: "tooManyTags", tierId: tier.id }]
    }
  }
  return []
}

export function checkForm(
  form: RewardsForm,
  saved: RewardsForm,
  { timeZone, otherCurrencies }: Pick<FormSources, "timeZone" | "otherCurrencies">,
  now = Date.now()
): Problem[] {
  const problems: Problem[] = []
  const { freeShipping, gifts } = form
  if (freeShipping.on) {
    if ((parseAmount(freeShipping.minimum) ?? 0) <= 0) {
      problems.push({ field: "freeShipping.minimum", message: "enterMinimum" })
    }
    if (freeShipping.name.trim() === "") {
      problems.push({ field: "freeShipping.name", message: "enterRateName" })
    }
    if (freeShipping.zones.length === 0) {
      problems.push({ field: "freeShipping.zones", message: "chooseZone" })
    }
    problems.push(...ruleProblems("freeShipping", freeShipping, saved.freeShipping.dates, timeZone, now))
  }
  if (gifts.on) {
    problems.push(...ruleProblems("gifts", gifts, saved.gifts.dates, timeZone, now))
    if (gifts.counting.mode !== "all" && gifts.counting.collections.length === 0) {
      problems.push({ field: "gifts.collections", message: "chooseCollection" })
    }
    if (gifts.tiers.length === 0) {
      problems.push({ field: "gifts.tiers", message: "addTier" })
    }
    problems.push(...tagLimitProblems(gifts))
  }
  const amounts = gifts.tiers.map((tier) => parseAmount(tier.minimum))
  gifts.tiers.forEach((tier, index) => {
    const amount = amounts[index]
    if (amount === null || amount <= 0) {
      problems.push({ field: `tier.${tier.id}.minimum`, message: "enterAmount", tierId: tier.id })
    } else if (amounts.indexOf(amount) !== index) {
      problems.push({ field: `tier.${tier.id}.minimum`, message: "uniqueAmount", tierId: tier.id })
    }
    if (tier.gifts.length === 0) {
      problems.push({ field: `tier.${tier.id}.gifts`, message: "addGift", tierId: tier.id })
    }
    const savedDates = saved.gifts.tiers.find(({ id }) => id === tier.id)?.dates ?? noDates
    for (const { message } of ruleChecks(tier, savedDates, timeZone, now)) {
      problems.push({ field: `tier.${tier.id}.rules`, message, tierId: tier.id })
    }
  })
  problems.push(...currencyProblems(gifts.tiers, otherCurrencies))
  return problems
}

/** Whether more tiers can be added. */
export const canAddTier = (tiers: readonly TierField[]) => tiers.length < maxTiers

/** How many product gifts the tiers hold. */
export const productGiftCount = (tiers: readonly TierField[]) =>
  tiers.reduce((count, tier) => count + tier.gifts.filter((gift) => gift.type === "product").length, 0)

/** Why a gift isn't offered, for its badge, or null when it is. */
export type GiftState = "off" | "outOfStock" | "notOnOnlineStore" | "deleted" | null

export function giftState(
  gift: Gift,
  products: ReadonlyMap<string, GiftProduct>,
  stock: Record<string, number>
): GiftState {
  if (!gift.on) {
    return "off"
  }
  if (gift.type === "custom") {
    return stock[gift.id] === 0 ? "outOfStock" : null
  }
  const product = products.get(gift.variantId)
  if (!product) {
    return "deleted"
  }
  if (!product.onlineStore) {
    return "notOnOnlineStore"
  }
  return product.availableForSale ? null : "outOfStock"
}

/** A gift's name: a product gift's product title while it exists, or the name kept from when it was chosen. */
export const giftName = (gift: Gift, products: ReadonlyMap<string, GiftProduct>) =>
  gift.type === "product" ? (products.get(gift.variantId)?.productTitle ?? gift.name) : gift.name

/** Whether a reward with dates hasn't started or has ended, for its badge. */
export function scheduleState(dates: RewardDates, now = Date.now()): "scheduled" | "ended" | null {
  if (withinDates(dates, now)) {
    return null
  }
  return dates.startsAt && Date.parse(dates.startsAt) > now ? "scheduled" : "ended"
}

/** A tier's gifts as one phrase: names joined with "or" up to three, or how many past that. */
export type GiftList = { kind: "names"; names: string[] } | { kind: "count"; count: number }

export function offeredList(
  tier: TierField,
  products: ReadonlyMap<string, GiftProduct>,
  stock: Record<string, number>
): GiftList | null {
  const names = tier.gifts
    .filter((gift) => giftState(gift, products, stock) === null)
    .map((gift) => giftName(gift, products))
  if (names.length === 0) {
    return null
  }
  return names.length > 3 ? { kind: "count", count: names.length } : { kind: "names", names }
}

/** Whether two rewards' dates share any time: a tier's and the dates for all gifts. No dates is always. */
export function datesOverlap(a: RewardDates, b: RewardDates) {
  const start = Math.max(
    a.startsAt ? Date.parse(a.startsAt) : -Infinity,
    b.startsAt ? Date.parse(b.startsAt) : -Infinity
  )
  const end = Math.min(a.endsAt ? Date.parse(a.endsAt) : Infinity, b.endsAt ? Date.parse(b.endsAt) : Infinity)
  return start < end
}

/** A new tier: no amount, no gifts, and the rules for all gifts. */
export const newTier = (): TierField => ({
  id: newId("t"),
  minimum: "",
  amounts: {},
  customers: { match: "everyone", tags: [] },
  dates: noDates,
  gifts: []
})

/** A short id for a new tier or gift. IDs only need to be unique within the store's settings. */
export const newId = (prefix: string) => `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
