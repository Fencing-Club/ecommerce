import {
  parseTrustSignals,
  signalsFor,
  type TrustSignalIcon,
  trustSignalsMetafield
} from "../../../shared/trustSignals"
import { returnDays, storeFactsMetafield } from "../../../shared/trustSignalValues"

/** The checkout icons this block shows, from the set checkout's s-icon offers. */
export type CheckoutIcon =
  | "calendar"
  | "check-circle"
  | "clock"
  | "credit-card"
  | "delivered"
  | "email"
  | "gift-card"
  | "globe"
  | "location"
  | "lock"
  | "mobile"
  | "profile"
  | "question-circle"
  | "return"
  | "star"
  | "store"
  | "truck"

/** The nearest checkout icon to each signal icon, or null where checkout has none close, so the signal shows without. */
const checkoutIcons: Record<TrustSignalIcon, CheckoutIcon | null> = {
  truck: "truck",
  "package-check": "delivered",
  "rotate-ccw": "return",
  "shield-check": "check-circle",
  lock: "lock",
  "badge-check": "check-circle",
  star: "star",
  gift: "gift-card",
  "clock-3": "clock",
  "calendar-check": "calendar",
  "messages-square": "question-circle",
  phone: "mobile",
  mail: "email",
  users: "profile",
  "map-pin": "location",
  store: "store",
  award: "star",
  "heart-handshake": null,
  "credit-card": "credit-card",
  leaf: null,
  recycle: null,
  globe: "globe",
  ruler: null
}

/** Where a signal's detail goes: beside the sentence, under it, or nowhere. */
export type Details = "beside" | "under" | "hidden"

const detailsChoices = new Map<unknown, Details>([
  ["Beside the sentence", "beside"],
  ["Under the sentence", "under"],
  ["Hidden", "hidden"]
])

/** The block's Details setting from the checkout editor. Beside the sentence until staff choose, as in the theme blocks. */
export const detailsFrom = (setting: unknown): Details => detailsChoices.get(setting) ?? "beside"

/** An app metafield as checkout and customer accounts give it. */
export type MetafieldEntry = { target: { type: string }; metafield: { namespace: string; key: string; value: unknown } }

/** A shop metafield's JSON, or undefined when it's missing or isn't JSON. */
function shopJson(entries: readonly MetafieldEntry[], { namespace, key }: { namespace: string; key: string }): unknown {
  const value = entries.find(
    ({ target, metafield }) => target.type === "shop" && metafield.namespace === namespace && metafield.key === key
  )?.metafield.value
  if (typeof value !== "string") {
    return undefined
  }
  try {
    return JSON.parse(value)
  } catch {
    return undefined
  }
}

/** A page on the store opens from the storefront's address; a web address opens as it is. */
function signalHref(link: string, storefrontUrl: string | undefined): string | undefined {
  if (!link.startsWith("/")) {
    return link === "" ? undefined : link
  }
  return storefrontUrl === undefined ? undefined : `${storefrontUrl.replace(/\/+$/, "")}${link}`
}

export type Order = {
  metafields: readonly MetafieldEntry[]
  /** Country codes from the order's shipping address, its billing address and checkout's localization, when known. */
  shippingCountry: string | undefined
  billingCountry: string | undefined
  checkoutCountry: string | undefined
  /** The language checkout shows, by its ISO code. */
  language: string
  storefrontUrl: string | undefined
  now: Date
}

/** What the block shows of one signal. */
export type BlockSignal = {
  id: string
  icon: CheckoutIcon | null
  text: string
  detail: string
  href: string | undefined
}

/**
 * The signals set to the Thank you page that a shopper sees, by the theme blocks' rules. Their country is the order's
 * shipping country, else its billing country, else checkout's. Checkout gives neither the store's currency, which the
 * free shipping minimum needs, nor its email and phone, so signals that use those values don't show here.
 */
export function thankYouSignals(order: Order): BlockSignal[] {
  const { metafields, language, storefrontUrl, now } = order
  const country = order.shippingCountry || order.billingCountry || order.checkoutCountry || ""
  const signals = parseTrustSignals(shopJson(metafields, trustSignalsMetafield)) ?? []
  const days = returnDays(shopJson(metafields, storeFactsMetafield), country)
  const values = days === undefined ? {} : { return_days: String(days) }
  return signalsFor(signals, "thank_you", { country, locale: language, now, values }).map((signal) => ({
    id: signal.id,
    icon: signal.icon === null ? null : checkoutIcons[signal.icon],
    text: signal.text,
    detail: signal.detail,
    href: signalHref(signal.link, storefrontUrl)
  }))
}
