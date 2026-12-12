// What the Structured data page reads besides the store facts: the store's own details from Shopify, the vacation
// Vacation mode saved, and the Worker's check of the live storefront.
import { type AdminQuery, request } from "../../../shared/adminApi"
import type { StorefrontCheck } from "../../../shared/storefrontCheck"
import { parseVacation, type Vacation } from "../../../shared/vacation"
import type { AdminApi } from "../adminApi"

export type ShopDetails = {
  name: string
  email: string
  url: string
  timeZone: string
  currencyCode: string
  address: { lines: string[]; city: string | undefined; phone: string | undefined; countryCode: string | undefined }
  /** The kinds of policy the store has written, such as `REFUND_POLICY`. */
  policies: string[]
  vacation: Vacation | null
}

type ShopQuery = {
  shop: {
    name: string
    email: string
    url: string
    ianaTimezone: string
    currencyCode: string
    shopAddress: { formatted: string[]; city: string | null; phone: string | null; countryCodeV2: string | null }
    shopPolicies: { type: string; body: string }[]
    vacation: { jsonValue: unknown } | null
  }
}

const shopQuery = `#graphql
  query StructuredDataShop {
    shop {
      name
      email
      url
      ianaTimezone
      currencyCode
      shopAddress {
        formatted(withCompany: false)
        city
        phone
        countryCodeV2
      }
      shopPolicies {
        type
        body
      }
      vacation: metafield(namespace: "$app", key: "vacation") {
        jsonValue
      }
    }
  }
`

export async function fetchShopDetails(query: AdminQuery): Promise<ShopDetails> {
  const { shop } = await request<ShopQuery>(query, shopQuery)
  return {
    name: shop.name,
    email: shop.email,
    url: shop.url,
    timeZone: shop.ianaTimezone,
    currencyCode: shop.currencyCode,
    address: {
      lines: shop.shopAddress.formatted,
      city: shop.shopAddress.city ?? undefined,
      phone: shop.shopAddress.phone ?? undefined,
      countryCode: shop.shopAddress.countryCodeV2 ?? undefined
    },
    policies: shop.shopPolicies.filter(({ body }) => body.trim() !== "").map(({ type }) => type),
    vacation: parseVacation(shop.vacation?.jsonValue)
  }
}

/** The theme editor's app embeds, with Merchant Kit's structured data embed picked out to turn on. */
export const embedEditorLink = (appId: string) =>
  `shopify://admin/themes/current/editor?context=apps&activateAppId=${appId}/structured-data`

/** Asks the app's Worker to read the live storefront, as a visitor would. */
export async function checkStorefront(api: Pick<AdminApi, "idToken">): Promise<StorefrontCheck> {
  const response = await fetch("/api/storefront-check", {
    method: "POST",
    headers: { authorization: `Bearer ${await api.idToken()}` }
  })
  if (!response.ok) {
    throw new Error(`The storefront check answered ${response.status}`)
  }
  return response.json()
}
