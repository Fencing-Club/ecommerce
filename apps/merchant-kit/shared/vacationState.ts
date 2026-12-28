import { type AdminQuery, request } from "./adminApi"
import { parseVacation, type Vacation } from "./vacation"

/** The functions' handles in their `shopify.extension.toml`. */
export const shipDatesHandle = "vacation-delivery"
export const checkoutRuleHandle = "vacation-checkout"

type Declaration = { jsonValue: unknown; compareDigest: string } | null
export const nativeKeys = {
  notice: "vacation_native_notice",
  shipDate: "vacation_native_product",
  cart: "vacation_native_cart"
}
type SettingsData = {
  shop: {
    id: string
    ianaTimezone: string
    myshopifyDomain: string
    vacation: { jsonValue: unknown; compareDigest: string } | null
    themeNotice: Declaration
    themeShipDate: Declaration
    themeCart: Declaration
    storeFacts: { jsonValue: unknown } | null
  }
  deliveryPromiseSettings: { deliveryDatesEnabled: boolean }
  shopifyFunctions: { nodes: { id: string; handle: string }[] }
  deliveryCustomizations: { nodes: { id: string; enabled: boolean; functionId: string }[] }
  validations: { nodes: { id: string; enabled: boolean; shopifyFunction: { id: string } }[] }
}

const settingsQuery = `#graphql
  query VacationSettings {
    shop {
      id
      ianaTimezone
      myshopifyDomain
      vacation: metafield(namespace: "$app", key: "vacation") {
        compareDigest
        jsonValue
      }
      themeNotice: metafield(namespace: "$app", key: "${nativeKeys.notice}") { jsonValue compareDigest }
      themeShipDate: metafield(namespace: "$app", key: "${nativeKeys.shipDate}") { jsonValue compareDigest }
      themeCart: metafield(namespace: "$app", key: "${nativeKeys.cart}") { jsonValue compareDigest }
      storeFacts: metafield(namespace: "$app", key: "store_facts") { jsonValue }
    }
    deliveryPromiseSettings {
      deliveryDatesEnabled
    }
    shopifyFunctions(first: 50) {
      nodes {
        id
        handle
      }
    }
    deliveryCustomizations(first: 100) {
      nodes {
        id
        enabled
        functionId
      }
    }
    validations(first: 100) {
      nodes {
        id
        enabled
        shopifyFunction {
          id
        }
      }
    }
  }
`

/** One of the app's checkout functions as the store has it: installed and switched on or off, or not yet installed. */
export type Installed = { id: string; enabled: boolean } | null

export type VacationState = {
  shopId: string
  /** The store's time zone, which the vacation's dates are in. */
  timeZone: string
  /** The store's `myshopify.com` address. */
  domain: string
  vacation: Vacation | null
  /** Whether checkout shows Shopify's delivery dates, which don't know the store is away. */
  deliveryDatesEnabled: boolean
  /** The delivery customization that adds the ship date to each option. */
  shipDates: Installed
  /** The checkout rule that closes checkout while orders are paused. */
  checkoutRule: Installed
  /** Which parts staff said their theme draws itself. */
  native: Record<keyof typeof nativeKeys, Declaration>
  storeFacts: unknown
  digest: string | null
}

/** A function's installation, found by the function's handle. */
function installed<T extends { id: string; enabled: boolean }>(
  data: SettingsData,
  handle: string,
  nodes: T[],
  functionOf: (node: T) => string
): Installed {
  const functionId = data.shopifyFunctions.nodes.find((node) => node.handle === handle)?.id
  const node = nodes.find((each) => functionOf(each) === functionId)
  return node ? { id: node.id, enabled: node.enabled } : null
}

export async function vacationState(query: AdminQuery) {
  const data = await request<SettingsData>(query, settingsQuery)
  const vacation = parseVacation(data.shop.vacation?.jsonValue)
  const timeZone = data.shop.ianaTimezone
  if (data.shop.vacation && (!vacation || !data.shop.vacation.compareDigest)) {
    throw new Error("Unreadable vacation")
  }
  const settings: VacationState = {
    shopId: data.shop.id,
    timeZone,
    domain: data.shop.myshopifyDomain,
    vacation,
    deliveryDatesEnabled: data.deliveryPromiseSettings.deliveryDatesEnabled,
    shipDates: installed(data, shipDatesHandle, data.deliveryCustomizations.nodes, (node) => node.functionId),
    checkoutRule: installed(data, checkoutRuleHandle, data.validations.nodes, (node) => node.shopifyFunction.id),
    native: { notice: data.shop.themeNotice, shipDate: data.shop.themeShipDate, cart: data.shop.themeCart },
    storeFacts: data.shop.storeFacts?.jsonValue,
    digest: data.shop.vacation?.compareDigest ?? null
  }
  return settings
}
