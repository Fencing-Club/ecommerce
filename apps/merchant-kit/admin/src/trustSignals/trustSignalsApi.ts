// The Trust signals page's Admin API calls: the list and the store values its sentences use, saving the list, and
// what the live theme shows. See docs/trust-signals-page.md.
import { type AdminQuery, request } from "../../../shared/adminApi"
import { type TrustSignal } from "../../../shared/trustSignals"
import { editableSignals } from "../../../shared/trustSignalWrite"
import { liveThemeFiles } from "../themeFiles"
import { type ThemeStatus, themeStatus } from "./themeStatus"

/** A language the store publishes, by the ISO code Liquid's `request.locale.iso_code` gives. */
export type ShopLocale = { locale: string; name: string; primary: boolean }

export type TrustSignalsData = {
  shopId: string
  shopName?: string
  vacation?: unknown
  /** The list, or undefined when a newer version of the app saved it, so this page mustn't overwrite it. */
  signals: TrustSignal[] | undefined
  /** The saved list's digest, which a save checks so it never overwrites someone else's change. Null before the first. */
  digest: string | null
  /** Rewards' storefront copy and Structured data's store facts, as saved, for the store values. */
  rewards: unknown
  facts: unknown
  /** The store details' email and phone, which Liquid's `shop.email` and `shop.phone` give. */
  shopEmail: string
  shopPhone: string
  /** The store's own country, which the preview starts with. */
  shopCountry: string
  currency: string
  /** The store's time zone, which schedule dates use. */
  timeZone: string
  /** The countries the store ships to, as ISO codes. */
  countries: string[]
  policies?: { type: string; path: string }[]
  locales: ShopLocale[]
}

type Metafield = { jsonValue: unknown; compareDigest: string } | null

type Loaded = {
  shop: {
    id: string
    name: string
    vacation: Metafield
    contactEmail: string | null
    shopAddress: { phone: string | null; countryCodeV2: string | null }
    currencyCode: string
    ianaTimezone: string
    shipsToCountries: string[]
    shopPolicies: { type: string; body: string }[]
    trustSignals: Metafield
    features?: { marketDrivenShipping: boolean }
    rewards: Metafield
    facts: Metafield
  }
  shopLocales: ShopLocale[]
}

const loadQuery = `#graphql
  query TrustSignals {
    shop {
      id name
      features { marketDrivenShipping }
      vacation: metafield(namespace:"$app",key:"vacation"){jsonValue}
      contactEmail
      shopAddress { phone countryCodeV2 }
      currencyCode
      ianaTimezone
      shipsToCountries
      shopPolicies {type body}
      trustSignals: metafield(namespace: "$app", key: "trust_signals") { jsonValue compareDigest }
      rewards: metafield(namespace: "$app", key: "storefront-rewards") { jsonValue compareDigest }
      facts: metafield(namespace: "$app", key: "store_facts") { jsonValue compareDigest }
    }
    shopLocales(published: true) { locale name primary }
  }
`

export async function loadTrustSignals(query: AdminQuery): Promise<TrustSignalsData> {
  const { shop, shopLocales } = await request<Loaded>(query, loadQuery)
  return {
    shopId: shop.id,
    shopName: shop.name,
    vacation: shop.vacation?.jsonValue,
    signals: editableSignals(shop.trustSignals?.jsonValue),
    digest: shop.trustSignals?.compareDigest ?? null,
    rewards: shop.features?.marketDrivenShipping === false ? (shop.rewards?.jsonValue ?? null) : null,
    facts: shop.facts?.jsonValue ?? null,
    shopEmail: shop.contactEmail ?? "",
    shopPhone: shop.shopAddress.phone ?? "",
    shopCountry: shop.shopAddress.countryCodeV2 ?? "",
    currency: shop.currencyCode,
    timeZone: shop.ianaTimezone,
    countries: shop.shipsToCountries.filter((code) => /^[A-Z]{2}$/.test(code)),
    policies: shop.shopPolicies.flatMap(({ type, body }) => {
      if (!body.trim()) {
        return []
      }
      if (type === "REFUND_POLICY") {
        return [{ type, path: "/policies/refund-policy" }]
      }
      if (type === "SHIPPING_POLICY") {
        return [{ type, path: "/policies/shipping-policy" }]
      }
      return []
    }),
    locales: shopLocales
  }
}

/**
 * What the live theme shows: whether its own code reads the list, whether it can hold app blocks at all, and which
 * places have the app's blocks.
 */
export async function loadThemeStatus(query: AdminQuery): Promise<ThemeStatus> {
  const templates = await liveThemeFiles(query, ["templates/*", "sections/*.json"])
  const code = await liveThemeFiles(
    query,
    ["snippets/*.liquid", "sections/*.liquid", "blocks/*.liquid", "layout/*.liquid"],
    templates
  )
  return themeStatus(templates.name, [...templates.files, ...code.files])
}
