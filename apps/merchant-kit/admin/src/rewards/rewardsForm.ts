import {
  byMinimum,
  type CustomerRule,
  type FreeShippingSettings,
  type Gift,
  type GiftSettings,
  localTime,
  type RewardDates,
  type RewardsSettings,
  withinDates
} from "../../../shared/rewards"
import type { GiftProduct } from "../../../shared/rewardsAdmin"
import { maxTiers } from "../../../shared/rewardsCheckout"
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

export type TierField = { id: string; minimum: string; gifts: Gift[] }

export type GiftsField = {
  on: boolean
  customers: CustomersField
  dates: DatesField
  oncePerCustomer: boolean
  addCustomGiftsToOrders: boolean
  tiers: TierField[]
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

const noDates: DatesField = { set: false, startDate: "", startTime: "00:00", endDate: "", endTime: "00:00" }

/** A UTC time as the store's date and time fields. */
function localFields(time: string | null, timeZone: string) {
  if (!time) {
    return { date: "", time: "00:00" }
  }
  const local = localTime(time, timeZone)
  return { date: local.slice(0, 10), time: local.slice(11, 16) }
}

function datesField(dates: RewardDates, timeZone: string): DatesField {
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

/** The form for the saved settings and the rates as they are. */
export function toForm(settings: RewardsSettings, zones: readonly Zone[], timeZone: string): RewardsForm {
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
      dates: datesField(settings.gifts, timeZone),
      oncePerCustomer: settings.gifts.oncePerCustomer,
      addCustomGiftsToOrders: settings.gifts.addCustomGiftsToOrders,
      tiers: byMinimum(settings.gifts.tiers).map((tier) => ({
        id: tier.id,
        minimum: amountField(tier.minimum),
        gifts: tier.gifts
      }))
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

/** Gift settings from the form, tiers lowest first. */
export const giftSettings = (field: GiftsField, timeZone: string): GiftSettings => ({
  on: field.on,
  ...rewardDates(field.dates, timeZone),
  customers: customerRule(field.customers),
  oncePerCustomer: field.oncePerCustomer,
  addCustomGiftsToOrders: field.addCustomGiftsToOrders,
  tiers: byMinimum(
    field.tiers.map((tier) => ({ id: tier.id, minimum: parseAmount(tier.minimum) ?? 0, gifts: tier.gifts }))
  )
})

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
  | "gifts.dates"
  | "gifts.tiers"
  | `tier.${string}.minimum`
  | `tier.${string}.gifts`

/** A check's problem: the message key and, for a tier, its ID. */
export type Problem = { field: ProblemField; message: string; tierId?: string }

/** The checks for a section's customers and dates. Only changed dates must end in the future. */
function ruleProblems(
  section: "freeShipping" | "gifts",
  field: { customers: CustomersField; dates: DatesField },
  saved: DatesField,
  timeZone: string,
  now: number
): Problem[] {
  const problems: Problem[] = []
  if (field.customers.match !== "everyone" && field.customers.tags.length === 0) {
    problems.push({ field: `${section}.tags`, message: "enterTag" })
  }
  const { startsAt, endsAt } = rewardDates(field.dates, timeZone)
  const datesChanged = JSON.stringify(field.dates) !== JSON.stringify(saved)
  if (startsAt && endsAt && Date.parse(endsAt) <= Date.parse(startsAt)) {
    problems.push({ field: `${section}.dates`, message: "endAfterStart" })
  } else if (endsAt && datesChanged && Date.parse(endsAt) <= now) {
    problems.push({ field: `${section}.dates`, message: "endInFuture" })
  }
  return problems
}

/** The problems Save stops for, in the order the page shows its fields. */
export function checkForm(form: RewardsForm, saved: RewardsForm, timeZone: string, now = Date.now()): Problem[] {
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
    if (gifts.tiers.length === 0) {
      problems.push({ field: "gifts.tiers", message: "addTier" })
    }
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
  })
  return problems
}

/** Whether more tiers can be added. */
export const canAddTier = (tiers: readonly TierField[]) => tiers.length < maxTiers

/** How many product gifts the tiers hold. */
export const productGiftCount = (tiers: readonly TierField[]) =>
  tiers.reduce((count, tier) => count + tier.gifts.filter((gift) => gift.type === "product").length, 0)

/** Why a gift isn't offered, for its badge, or null when it is. */
export type GiftState = "off" | "outOfStock" | "notOnOnlineStore" | "deleted" | null

export function giftState(gift: Gift, products: ReadonlyMap<string, GiftProduct>): GiftState {
  if (!gift.on) {
    return "off"
  }
  if (gift.type === "custom") {
    return null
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

export function offeredList(tier: TierField, products: ReadonlyMap<string, GiftProduct>): GiftList | null {
  const names = tier.gifts.filter((gift) => giftState(gift, products) === null).map((gift) => giftName(gift, products))
  if (names.length === 0) {
    return null
  }
  return names.length > 3 ? { kind: "count", count: names.length } : { kind: "names", names }
}

/** A short id for a new tier or gift. IDs only need to be unique within the store's settings. */
export const newId = (prefix: string) => `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
