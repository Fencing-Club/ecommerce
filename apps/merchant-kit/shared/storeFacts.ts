import { isRecord } from "./valueGuards"
/**
 * Store facts: what search engines need to know about a store that Liquid can't read from Shopify. Its return policy,
 * when orders ship and how long they take, the days it's closed, when customers can reach it and when they can visit.
 * Some come from Shopify's own settings through the Admin API, which Liquid can't reach, such as shipping zones and
 * fulfillment time; staff enter the rest on the Structured data page, and only what Shopify doesn't hold. Anything
 * Liquid can read itself, such as the store's name, logo, email, phone, address and policies, isn't copied here.
 *
 * The app saves them as JSON in an app-owned shop metafield; the app embed turns them into JSON-LD, and themes can read
 * them too. See docs/store-facts.md, which describes the same shape for theme authors.
 *
 * Other stores' themes rely on this shape, so `version` says which one a value has. Adding an optional field keeps
 * the version; renaming, removing or changing what a field means makes a new one, and readers leave out a version
 * they don't know.
 */

export const storeFactsVersion = 1

export const storeFactsMetafield = { namespace: "$app", key: "store_facts" } as const

export const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const
export type Weekday = (typeof weekdays)[number]

/** A span of opening hours on one day, in 24-hour `HH:MM` times in the shop's time zone. A day can have several. */
export type Hours = { day: Weekday; opens: string; closes: string }

/** Whole days, as a fastest and slowest. */
export type DayRange = { min: number; max: number }

/** An amount in a currency, with the amount as a decimal string as the Admin API gives money. */
export type Money = { amount: string; currencyCode: string }

/** `days`: a set number of days from delivery. `unlimited`: any time. `none`: no returns. */
export const returnWindows = ["days", "unlimited", "none"] as const
export type ReturnWindow = (typeof returnWindows)[number]

export const returnMethods = ["mail", "inStore", "kiosk"] as const
export type ReturnMethod = (typeof returnMethods)[number]

/** `free`: returns cost nothing. `flat`: the store charges `flatFee` for return postage. `customer`: customers pay
 * their own postage. */
export const returnFees = ["free", "flat", "customer"] as const
export type ReturnFee = (typeof returnFees)[number]

/** How customers get a return label: they print one, it comes in the box, or they arrange their own. */
export const returnLabels = ["print", "inBox", "customer"] as const
export type ReturnLabel = (typeof returnLabels)[number]

export const itemConditions = ["new", "used", "damaged", "refurbished"] as const
export type ItemCondition = (typeof itemConditions)[number]

export const refundTypes = ["full", "exchange", "storeCredit"] as const
export type RefundType = (typeof refundTypes)[number]

export const contactTypes = ["customerService", "sales", "technicalSupport", "billingSupport"] as const
export type ContactType = (typeof contactTypes)[number]

export type ReturnPolicy = {
  window: ReturnWindow
  /** When `window` is `days`. */
  days?: number
  /** Where the policy applies: the countries customers send items back from, as ISO 3166-1 alpha-2 codes. */
  countries: string[]
  /** The country items go back to, when it isn't the one they come from. */
  returnTo?: string
  methods: ReturnMethod[]
  fee: ReturnFee
  /** When `fee` is `flat`. */
  flatFee?: Money
  /** Faulty items go back free, whatever `fee` says. */
  defectsFree?: boolean
  restockingPercent?: number
  label?: ReturnLabel
  conditions?: ItemCondition[]
  refunds: RefundType[]
}

export type PackageWeight = { unitCode: "KGM" | "LBR"; minValue?: number; maxValue?: number }
/** All bounds are inclusive. Only Shopify can supply rates and their eligibility evidence. */
export type Rate = Money & {
  minOrder?: Money
  maxOrder?: Money
  weight?: PackageWeight
  transit?: DayRange
}

const shippingReasons = [
  "markets",
  "locations",
  "customization",
  "profiles",
  "noDirectRate",
  "carrier",
  "coverage",
  "checkout",
  "unknown"
] as const
export type ShippingReason = (typeof shippingReasons)[number]
function isReason(value: unknown): value is ShippingReason {
  return shippingReasons.some((reason) => reason === value)
}

export type Zone = {
  id: string
  name: string
  countries: string[]
  rates: Rate[]
  /** Some methods can only be priced at checkout. */
  checkoutRates: boolean
  /** A new check is required before conditional, regional or free rates can be published. */
  verified?: true
  marketId?: string
  reason?: ShippingReason
  withheld?: boolean
  regions?: string[]
  transit?: DayRange
}

/** Explicit variant membership only. A missing key never implies the general profile. */
export type ProductRates = {
  byVariant: Record<string, string>
  profiles: Record<string, { name: string; countries: Record<string, Money> }>
}

/** How orders ship: Shopify's zones, rates and fulfillment time, with the cutoff, days and transit times staff give. */
export type Shipping = {
  issue?: ShippingReason
  productRates?: ProductRates
  /** Orders placed after this `HH:MM` time in the shop's time zone ship from the next shipping day. From staff. */
  cutoff?: string
  /** The days orders leave. From staff. */
  days?: Weekday[]
  /** Business days from order to handing to the carrier: Shopify's fulfillment time, under Delivery estimates. */
  fulfillmentDays?: number
  zones: Zone[]
}

/**
 * Days the store is closed and ships nothing, from `startsOn` through `endsOn`, as `YYYY-MM-DD` in the shop's time
 * zone. Orders placed then ship on `shipsOn`, or else the first shipping day after `endsOn`. Vacation mode's
 * `$app:vacation` uses the same three fields, and readers treat a vacation as one more closure.
 */
export type Closure = { name: string; startsOn: string; endsOn: string; shipsOn?: string }

/** A team customers can contact besides the store's own email and phone, which Liquid reads from Shopify. */
export type Contact = { type: ContactType; name?: string; email?: string; phone?: string; hours?: Hours[] }

export type PublicIdentity = {
  name: string
  url: string
  email: string
  phone: string
  timeZone: string
  currency: string
  address: string[]
}

/** Snapshot the merchant actually reviewed. A later change must not silently expand consent. */
export type Publication = { identity: PublicIdentity; checkedOn: string }

export type StoreFacts = {
  publication?: Publication
  version: typeof storeFactsVersion
  returns?: ReturnPolicy
  shipping?: Shipping
  closures: Closure[]
  /** When the store's email and phone are answered. Empty: any time. */
  supportHours: Hours[]
  contacts: Contact[]
  /** When customers can visit the store, at its address in Settings > General. Empty: there's nowhere to visit. */
  hours: Hours[]
  /** Where that address is, from Shopify. */
  location?: { latitude: number; longitude: number }
}

export const emptyStoreFacts: StoreFacts = {
  version: storeFactsVersion,
  closures: [],
  supportHours: [],
  contacts: [],
  hours: []
}

/** Google reads at most 50 countries for a return policy. */
export const maxReturnCountries = 50
export const maxReturnDays = 365
export const maxDays = 99
export const maxClosures = 50
export const maxContacts = 10

const isOneOf =
  <T extends string>(values: readonly T[]) =>
  (value: unknown): value is T =>
    values.some((one) => one === value)

export const isWeekday = isOneOf(weekdays)
const isReturnWindow = isOneOf(returnWindows)
const isReturnMethod = isOneOf(returnMethods)
const isReturnFee = isOneOf(returnFees)
const isReturnLabel = isOneOf(returnLabels)
const isItemCondition = isOneOf(itemConditions)
const isRefundType = isOneOf(refundTypes)
const isContactType = isOneOf(contactTypes)

const isWholeNumberBetween = (value: unknown, min: number, max: number): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= min && value <= max

const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/
export const isTime = (value: unknown): value is string => typeof value === "string" && timePattern.test(value)

const datePattern = /^\d{4}-\d{2}-\d{2}$/
/** A real calendar date written `YYYY-MM-DD`. */
export const isDate = (value: unknown): value is string =>
  typeof value === "string" && datePattern.test(value) && new Date(`${value}T00:00:00Z`).toISOString().startsWith(value)

export const isCountryCode = (value: unknown): value is string => typeof value === "string" && /^[A-Z]{2}$/.test(value)

/** An E.164 phone number: a plus, the country code and the number, with no spaces. */
export const isPhone = (value: unknown): value is string => typeof value === "string" && /^\+[1-9]\d{6,14}$/.test(value)

export const isEmail = (value: unknown): value is string =>
  typeof value === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)

const isAmount = (value: unknown): value is string => typeof value === "string" && /^\d+(\.\d+)?$/.test(value)

const isCurrencyCode = (value: unknown): value is string => typeof value === "string" && /^[A-Z]{3}$/.test(value)

/** A positive amount. */
const isMoney = (value: unknown): value is Money =>
  isRecord(value) && isAmount(value.amount) && Number(value.amount) > 0 && isCurrencyCode(value.currencyCode)

const isDayRange = (value: unknown): value is DayRange =>
  isRecord(value) &&
  isWholeNumberBetween(value.min, 0, maxDays) &&
  isWholeNumberBetween(value.max, 0, maxDays) &&
  value.min <= value.max

/** A list where every entry passes, with no repeats. */
const listOf = <T>(value: unknown, isItem: (item: unknown) => item is T): T[] | undefined =>
  Array.isArray(value) && value.every(isItem) && new Set(value).size === value.length ? value : undefined

const isHours = (value: unknown): value is Hours =>
  isRecord(value) && isWeekday(value.day) && isTime(value.opens) && isTime(value.closes) && value.opens < value.closes

const hoursList = (value: unknown): Hours[] | undefined =>
  Array.isArray(value) && value.every(isHours) ? value : undefined

function parseReturns(value: unknown): ReturnPolicy | undefined {
  if (!isRecord(value) || !isReturnWindow(value.window) || !isReturnFee(value.fee)) {
    return undefined
  }
  const countries = listOf(value.countries, isCountryCode)
  const methods = listOf(value.methods, isReturnMethod)
  const refunds = listOf(value.refunds, isRefundType)
  if (!countries?.length || countries.length > maxReturnCountries || !methods || !refunds) {
    return undefined
  }
  if (value.window === "days" && !isWholeNumberBetween(value.days, 1, maxReturnDays)) {
    return undefined
  }
  if (value.fee === "flat" && !isMoney(value.flatFee)) {
    return undefined
  }
  const conditions = value.conditions === undefined ? undefined : listOf(value.conditions, isItemCondition)
  const optionalOk =
    (value.returnTo === undefined || isCountryCode(value.returnTo)) &&
    (value.defectsFree === undefined || typeof value.defectsFree === "boolean") &&
    (value.restockingPercent === undefined || isWholeNumberBetween(value.restockingPercent, 1, 100)) &&
    (value.label === undefined || isReturnLabel(value.label)) &&
    (value.conditions === undefined || conditions !== undefined)
  if (!optionalOk) {
    return undefined
  }
  return {
    window: value.window,
    ...(value.window === "days" ? { days: value.days as number } : {}),
    countries,
    ...(value.returnTo === undefined ? {} : { returnTo: value.returnTo as string }),
    methods,
    fee: value.fee,
    ...(value.fee === "flat" ? { flatFee: value.flatFee as Money } : {}),
    ...(value.defectsFree === undefined ? {} : { defectsFree: value.defectsFree as boolean }),
    ...(value.restockingPercent === undefined ? {} : { restockingPercent: value.restockingPercent as number }),
    ...(value.label === undefined ? {} : { label: value.label as ReturnLabel }),
    ...(conditions === undefined ? {} : { conditions }),
    refunds
  }
}

export function isWeight(value: unknown): value is PackageWeight {
  if (!isRecord(value) || (value.unitCode !== "KGM" && value.unitCode !== "LBR")) {
    return false
  }
  const { minValue, maxValue } = value
  return (
    (minValue !== undefined || maxValue !== undefined) &&
    (minValue === undefined || (typeof minValue === "number" && Number.isFinite(minValue) && minValue >= 0)) &&
    (maxValue === undefined ||
      (typeof maxValue === "number" && Number.isFinite(maxValue) && maxValue > (minValue ?? 0)))
  )
}

export const isRate = (value: unknown): value is Rate =>
  isRecord(value) &&
  isAmount(value.amount) &&
  Number.isFinite(Number(value.amount)) &&
  isCurrencyCode(value.currencyCode) &&
  (value.minOrder === undefined ||
    (isMoney(value.minOrder) &&
      value.minOrder.currencyCode === value.currencyCode &&
      Number.isFinite(Number(value.minOrder.amount)))) &&
  (value.maxOrder === undefined ||
    (isMoney(value.maxOrder) &&
      value.maxOrder.currencyCode === value.currencyCode &&
      Number.isFinite(Number(value.maxOrder.amount)) &&
      (!value.minOrder || Number(value.minOrder.amount) < Number(value.maxOrder.amount)))) &&
  (value.weight === undefined || isWeight(value.weight)) &&
  (value.transit === undefined || isDayRange(value.transit))

function isProductRates(value: unknown): value is ProductRates {
  if (!isRecord(value) || !isRecord(value.byVariant) || !isRecord(value.profiles)) {
    return false
  }
  const { byVariant, profiles } = value
  return (
    Object.entries(profiles).every(
      ([id, profile]) =>
        /^\d+$/.test(id) &&
        isRecord(profile) &&
        typeof profile.name === "string" &&
        isRecord(profile.countries) &&
        Object.entries(profile.countries).every(
          ([country, price]) => isCountryCode(country) && isRate(price) && Object.keys(price).length === 2
        )
    ) &&
    Object.entries(byVariant).every(
      ([id, profile]) => /^\d+$/.test(id) && typeof profile === "string" && Object.hasOwn(profiles, profile)
    )
  )
}

const isZone = (value: unknown): value is Zone =>
  isRecord(value) &&
  typeof value.id === "string" &&
  typeof value.name === "string" &&
  !!listOf(value.countries, isCountryCode)?.length &&
  Array.isArray(value.rates) &&
  value.rates.every(isRate) &&
  (value.verified === undefined || value.verified === true) &&
  (value.marketId === undefined || (typeof value.marketId === "string" && /^\d+$/.test(value.marketId))) &&
  (value.reason === undefined || isReason(value.reason)) &&
  (value.withheld === undefined || typeof value.withheld === "boolean") &&
  (value.regions === undefined ||
    (Array.isArray(value.regions) && value.regions.every((v: unknown) => typeof v === "string"))) &&
  typeof value.checkoutRates === "boolean" &&
  (value.transit === undefined || isDayRange(value.transit))

function parseShipping(value: unknown): Shipping | undefined {
  if (!isRecord(value) || (value.issue !== undefined && !isReason(value.issue))) {
    return undefined
  }
  const days = value.days === undefined ? undefined : listOf(value.days, isWeekday)
  if ((value.days !== undefined && !days?.length) || !Array.isArray(value.zones)) {
    return undefined
  }
  if (value.cutoff !== undefined && !isTime(value.cutoff)) {
    return undefined
  }
  if (value.fulfillmentDays !== undefined && !isWholeNumberBetween(value.fulfillmentDays, 0, maxDays)) {
    return undefined
  }
  return {
    ...(value.issue ? { issue: value.issue } : {}),
    ...(isProductRates(value.productRates) ? { productRates: value.productRates } : {}),
    ...(value.cutoff === undefined ? {} : { cutoff: value.cutoff as string }),
    ...(days ? { days } : {}),
    ...(value.fulfillmentDays === undefined ? {} : { fulfillmentDays: value.fulfillmentDays as number }),
    zones: value.zones.filter(isZone)
  }
}

export const isClosure = (value: unknown): value is Closure =>
  isRecord(value) &&
  typeof value.name === "string" &&
  value.name.trim().length > 0 &&
  isDate(value.startsOn) &&
  isDate(value.endsOn) &&
  value.startsOn <= value.endsOn &&
  (value.shipsOn === undefined || (isDate(value.shipsOn) && value.shipsOn > value.endsOn))

const isContact = (value: unknown): value is Contact =>
  isRecord(value) &&
  isContactType(value.type) &&
  (value.name === undefined || (typeof value.name === "string" && value.name.trim().length > 0)) &&
  (value.email !== undefined || value.phone !== undefined) &&
  (value.email === undefined || isEmail(value.email)) &&
  (value.phone === undefined || isPhone(value.phone)) &&
  (value.hours === undefined || hoursList(value.hours) !== undefined)

const isLocation = (value: unknown): value is { latitude: number; longitude: number } =>
  isRecord(value) &&
  typeof value.latitude === "number" &&
  Math.abs(value.latitude) <= 90 &&
  typeof value.longitude === "number" &&
  Math.abs(value.longitude) <= 180

/**
 * Reads stored store facts. A value of another version gives undefined. A group that isn't valid reads as missing,
 * and a list keeps only its valid entries, so one bad entry never hides the rest.
 */
function approved(value: unknown): value is Publication {
  if (!isRecord(value) || !isDate(value.checkedOn) || !isRecord(value.identity)) {
    return false
  }
  const p = value.identity
  return (
    typeof p.name === "string" &&
    p.name.trim().length > 0 &&
    typeof p.url === "string" &&
    /^https:\/\/[^/?#\s]+$/.test(p.url) &&
    (p.email === "" || isEmail(p.email)) &&
    (p.phone === "" || isPhone(p.phone)) &&
    typeof p.timeZone === "string" &&
    isCurrencyCode(p.currency) &&
    Array.isArray(p.address) &&
    p.address.every((v: unknown) => typeof v === "string")
  )
}

export function parseStoreFacts(value: unknown): StoreFacts | undefined {
  if (!isRecord(value) || value.version !== storeFactsVersion) {
    return undefined
  }
  const returns = parseReturns(value.returns)
  const shipping = parseShipping(value.shipping)
  return {
    version: storeFactsVersion,
    ...(approved(value.publication) ? { publication: value.publication } : {}),
    ...(returns ? { returns } : {}),
    ...(shipping ? { shipping } : {}),
    closures: Array.isArray(value.closures) ? value.closures.filter(isClosure).slice(0, maxClosures) : [],
    supportHours: Array.isArray(value.supportHours) ? value.supportHours.filter(isHours) : [],
    contacts: Array.isArray(value.contacts) ? value.contacts.filter(isContact).slice(0, maxContacts) : [],
    hours: Array.isArray(value.hours) ? value.hours.filter(isHours) : [],
    ...(isLocation(value.location) ? { location: value.location } : {})
  }
}
