import { type AdminQuery, request } from "../../../shared/adminApi"
// What the Structured data page reads besides the store facts: the store's own details from Shopify, the vacation
// Vacation mode saved, and the Worker's check of the live storefront.
import { type ShopAddress, shopAddressDetails } from "../../../shared/shopAddress"
import type { StorefrontCheck } from "../../../shared/storefrontCheck"
import { activeThemeChildren, liveThemeFiles, merchantKitBlock, parseThemeJson } from "../../../shared/themeFiles"
import { parseVacation, type Vacation } from "../../../shared/vacation"
import { isRecord } from "../../../shared/valueGuards"
import type { AdminApi } from "../adminApi"

export type ShopDetails = {
  name: string
  email: string
  url: string
  timeZone: string
  currencyCode: string
  address: {
    postal?: string[]
    lines: string[]
    city: string | undefined
    phone: string | undefined
    countryCode: string | undefined
  }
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
    shopAddress: ShopAddress
    shopPolicies: { type: string; body: string }[]
    vacation: { jsonValue: unknown } | null
  }
}

const shopQuery = `#graphql
  query StructuredDataShop {
    shop {
      name
      email: contactEmail
      url
      ianaTimezone
      currencyCode
      shopAddress {
        formatted(withCompany: false)
        address1 address2 provinceCode zip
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
    address: shopAddressDetails(shop.shopAddress),
    policies: shop.shopPolicies.filter(({ body }) => body.trim() !== "").map(({ type }) => type),
    vacation: parseVacation(shop.vacation?.jsonValue)
  }
}

/** The theme editor's app embeds, with Merchant Kit's structured data embed picked out to turn on. */
export const embedEditorLink = (appId: string) =>
  `shopify://admin/themes/current/editor?context=apps&activateAppId=${appId}/structured-data`

export function structuredEmbedEnabled(content: string) {
  const settings = parseThemeJson(content)
  if (!isRecord(settings)) {
    return undefined
  }
  const { current, presets } = settings
  // A theme can name its active preset instead of embedding the settings in current.
  const active =
    typeof current === "string" && isRecord(presets) && Object.hasOwn(presets, current) ? presets[current] : current
  if (!isRecord(active)) {
    return undefined
  }
  return activeThemeChildren(active, "blocks").some(({ type }) => merchantKitBlock(type, "structured-data"))
}

/** Asks the app's Worker to read the live storefront, as a visitor would. */
export async function checkStorefront(api: Pick<AdminApi, "idToken" | "query">): Promise<StorefrontCheck> {
  const response = await fetch("/api/storefront-check", {
    method: "POST",
    headers: { authorization: `Bearer ${await api.idToken()}` }
  })
  if (!response.ok) {
    throw new Error(`The storefront check answered ${response.status}`)
  }
  const check: StorefrontCheck = await response.json()
  if (check.status !== "checked") {
    return check
  }
  const settings = "config/settings_data.json"
  const configured = await liveThemeFiles(api.query, [settings])
    .then(({ files }) => structuredEmbedEnabled(files.find((f) => f.filename === settings)?.content ?? ""))
    .catch(() => undefined)
  return { ...check, configured }
}
