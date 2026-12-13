// What the Vacation page reads from and writes to Shopify: the vacation metafield, checkout's two functions, the live
// theme's blocks and the orders placed while away. It reads the vacation emails sent from the app's server. See
// docs/vacation.md.
import { type AdminQuery, assertNoUserErrors, request } from "../../../shared/adminApi"
import {
  addDays,
  parseVacation,
  type Vacation,
  type VacationEmailPage,
  vacationMetafield,
  vacationPhase
} from "../../../shared/vacation"
import type { AdminApi } from "../adminApi"
import { workerJson } from "../workerApi"
import { type ThemeDraws, type ThemePart, type ThemeSetup, themeSetup } from "./vacationSetup"

/** The functions' handles in their `shopify.extension.toml`. */
const shipDatesHandle = "vacation-delivery"
const checkoutRuleHandle = "vacation-checkout"

/** For each part a theme can draw itself, the metafield that says it does, so the app's block isn't needed. */
const themeDrawsMetafields: Record<ThemePart, { namespace: "$app"; key: string }> = {
  notice: { namespace: "$app", key: "vacation_theme_notice" },
  shipDate: { namespace: "$app", key: "vacation_theme_ship_date" }
}

type SettingsData = {
  shop: {
    id: string
    ianaTimezone: string
    myshopifyDomain: string
    currencyCode: string
    vacation: { jsonValue: unknown } | null
    themeNotice: { jsonValue: unknown } | null
    themeShipDate: { jsonValue: unknown } | null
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
      currencyCode
      vacation: metafield(namespace: "$app", key: "vacation") {
        jsonValue
      }
      themeNotice: metafield(namespace: "$app", key: "vacation_theme_notice") {
        jsonValue
      }
      themeShipDate: metafield(namespace: "$app", key: "vacation_theme_ship_date") {
        jsonValue
      }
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
    deliveryCustomizations(first: 25) {
      nodes {
        id
        enabled
        functionId
      }
    }
    validations(first: 25) {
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

type ThemeData = {
  themes: {
    nodes: {
      name: string
      files: { nodes: { filename: string; body: { content?: string } }[] }
    }[]
  }
}

const themeQuery = `#graphql
  query VacationTheme {
    themes(first: 1, roles: [MAIN]) {
      nodes {
        id
        name
        files(filenames: ["config/settings_data.json", "templates/product.json"], first: 2) {
          nodes {
            filename
            body {
              ... on OnlineStoreThemeFileBodyText {
                content
              }
            }
          }
        }
      }
    }
  }
`

const ordersCountQuery = `#graphql
  query OrdersWhileAway($query: String!) {
    ordersCount(query: $query, limit: null) {
      count
    }
  }
`

/** One of the app's checkout functions as the store has it: installed and switched on or off, or not yet installed. */
export type Installed = { id: string; enabled: boolean } | null

export type VacationSettings = {
  shopId: string
  /** The store's time zone, which the vacation's dates are in. */
  timeZone: string
  /** The store's `myshopify.com` address. */
  domain: string
  /** The store's currency, which the checkout example's prices are in. */
  currencyCode: string
  vacation: Vacation | null
  /** Whether checkout shows Shopify's delivery dates, which don't know the store is away. */
  deliveryDatesEnabled: boolean
  /** The delivery customization that adds the ship date to each option. */
  shipDates: Installed
  /** The checkout rule that closes checkout while orders are paused. */
  checkoutRule: Installed
  /** Which parts staff said their theme draws itself. */
  themeDraws: ThemeDraws
  /** What the live theme has of the app's blocks, or null when the app can't read the theme. */
  theme: ThemeSetup | null
  /** How many orders came in while the store was away, for a vacation that has started, when Shopify says. */
  ordersWhileAway: number | null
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

/** The live theme's blocks. A store that hasn't approved `read_themes` yet answers with an error, read as unknown. */
async function fetchTheme(query: AdminQuery) {
  try {
    const data = await request<ThemeData>(query, themeQuery)
    const theme = data.themes.nodes[0]
    if (!theme) {
      return null
    }
    const file = (name: string) => theme.files.nodes.find((each) => each.filename === name)?.body.content ?? ""
    return themeSetup(theme.name, file("config/settings_data.json"), file("templates/product.json"))
  } catch {
    return null
  }
}

/** Orders placed from the first day away through the last, in the store's time zone. */
async function fetchOrdersWhileAway(query: AdminQuery, vacation: Vacation) {
  const search = `created_at:>=${vacation.startsOn} created_at:<${addDays(vacation.endsOn, 1)}`
  try {
    const data = await request<{ ordersCount: { count: number } }>(query, ordersCountQuery, { query: search })
    return data.ordersCount.count
  } catch {
    return null
  }
}

export async function fetchVacationSettings(query: AdminQuery, today: (timeZone: string) => string) {
  const [data, theme] = await Promise.all([request<SettingsData>(query, settingsQuery), fetchTheme(query)])
  const vacation = parseVacation(data.shop.vacation?.jsonValue)
  const timeZone = data.shop.ianaTimezone
  const started = vacation !== null && today(timeZone) >= vacation.startsOn
  const settings: VacationSettings = {
    shopId: data.shop.id,
    timeZone,
    domain: data.shop.myshopifyDomain,
    currencyCode: data.shop.currencyCode,
    vacation,
    deliveryDatesEnabled: data.deliveryPromiseSettings.deliveryDatesEnabled,
    shipDates: installed(data, shipDatesHandle, data.deliveryCustomizations.nodes, (node) => node.functionId),
    checkoutRule: installed(data, checkoutRuleHandle, data.validations.nodes, (node) => node.shopifyFunction.id),
    themeDraws: {
      notice: data.shop.themeNotice?.jsonValue === true,
      shipDate: data.shop.themeShipDate?.jsonValue === true
    },
    theme,
    ordersWhileAway: started ? await fetchOrdersWhileAway(query, vacation) : null
  }
  return settings
}

type UserErrors = { userErrors: { message: string }[] }

const setMetafieldsMutation = `#graphql
  mutation SetVacation($metafields: [MetafieldsSetInput!]!) {
    metafieldsSet(metafields: $metafields) {
      userErrors {
        message
      }
    }
  }
`

const deleteMetafieldsMutation = `#graphql
  mutation DeleteVacation($metafields: [MetafieldIdentifierInput!]!) {
    metafieldsDelete(metafields: $metafields) {
      userErrors {
        message
      }
    }
  }
`

const createShipDatesMutation = `#graphql
  mutation CreateShipDates($deliveryCustomization: DeliveryCustomizationInput!) {
    deliveryCustomizationCreate(deliveryCustomization: $deliveryCustomization) {
      userErrors {
        message
      }
    }
  }
`

const enableShipDatesMutation = `#graphql
  mutation EnableShipDates($id: ID!, $deliveryCustomization: DeliveryCustomizationInput!) {
    deliveryCustomizationUpdate(id: $id, deliveryCustomization: $deliveryCustomization) {
      userErrors {
        message
      }
    }
  }
`

const createCheckoutRuleMutation = `#graphql
  mutation CreateCheckoutRule($validation: ValidationCreateInput!) {
    validationCreate(validation: $validation) {
      userErrors {
        message
      }
    }
  }
`

const enableCheckoutRuleMutation = `#graphql
  mutation EnableCheckoutRule($id: ID!, $validation: ValidationUpdateInput!) {
    validationUpdate(id: $id, validation: $validation) {
      userErrors {
        message
      }
    }
  }
`

async function setMetafields(query: AdminQuery, metafields: object[]) {
  const saved = await request<{ metafieldsSet: UserErrors }>(query, setMetafieldsMutation, { metafields })
  assertNoUserErrors(saved.metafieldsSet.userErrors)
}

/**
 * Saves the store's vacation, and makes sure the function its orders setting needs runs: checkout's ship dates while
 * orders keep coming in, or the checkout rule while they're paused. Each is installed the first time and switched back
 * on when staff switched it off. Outside the vacation neither changes anything.
 */
export async function saveVacation(query: AdminQuery, settings: VacationSettings, vacation: Vacation) {
  await setMetafields(query, [
    { ownerId: settings.shopId, ...vacationMetafield, type: "json", value: JSON.stringify(vacation) }
  ])
  if (vacation.orders === "keep") {
    if (!settings.shipDates) {
      const created = await request<{ deliveryCustomizationCreate: UserErrors }>(query, createShipDatesMutation, {
        deliveryCustomization: { functionHandle: shipDatesHandle, title: "Vacation ship dates", enabled: true }
      })
      assertNoUserErrors(created.deliveryCustomizationCreate.userErrors)
    } else if (!settings.shipDates.enabled) {
      await enableShipDates(query, settings.shipDates)
    }
  } else if (!settings.checkoutRule) {
    const created = await request<{ validationCreate: UserErrors }>(query, createCheckoutRuleMutation, {
      validation: { functionHandle: checkoutRuleHandle, title: "Vacation checkout rule", enable: true }
    })
    assertNoUserErrors(created.validationCreate.userErrors)
  } else if (!settings.checkoutRule.enabled) {
    await enableCheckoutRule(query, settings.checkoutRule)
  }
}

/** Switches checkout's ship dates back on after staff switched them off. */
export async function enableShipDates(query: AdminQuery, shipDates: NonNullable<Installed>) {
  const enabled = await request<{ deliveryCustomizationUpdate: UserErrors }>(query, enableShipDatesMutation, {
    id: shipDates.id,
    deliveryCustomization: { enabled: true }
  })
  assertNoUserErrors(enabled.deliveryCustomizationUpdate.userErrors)
}

/** Switches the checkout rule back on after staff switched it off. */
export async function enableCheckoutRule(query: AdminQuery, checkoutRule: NonNullable<Installed>) {
  const enabled = await request<{ validationUpdate: UserErrors }>(query, enableCheckoutRuleMutation, {
    id: checkoutRule.id,
    validation: { enable: true }
  })
  assertNoUserErrors(enabled.validationUpdate.userErrors)
}

/** Deletes the store's vacation. The functions stay, and do nothing without one. */
export async function clearVacation(query: AdminQuery, settings: VacationSettings) {
  const metafields = [{ ownerId: settings.shopId, ...vacationMetafield }]
  const deleted = await request<{ metafieldsDelete: UserErrors }>(query, deleteMetafieldsMutation, { metafields })
  assertNoUserErrors(deleted.metafieldsDelete.userErrors)
}

/** Saves whether the store's theme draws one of the parts itself. */
export async function saveThemeDraws(query: AdminQuery, settings: VacationSettings, part: ThemePart, draws: boolean) {
  const metafield = { ownerId: settings.shopId, ...themeDrawsMetafields[part] }
  if (draws) {
    await setMetafields(query, [{ ...metafield, type: "boolean", value: "true" }])
    return
  }
  const metafields = [metafield]
  const deleted = await request<{ metafieldsDelete: UserErrors }>(query, deleteMetafieldsMutation, { metafields })
  assertNoUserErrors(deleted.metafieldsDelete.userErrors)
}

/**
 * The first day of the vacation whose emails the page lists: one under way or over that kept taking orders, as only
 * those send the email. Null when there's none to list.
 */
export function emailedVacation(vacation: Vacation | null, today: string) {
  if (!vacation || vacation.orders !== "keep") {
    return null
  }
  const phase = vacationPhase(vacation, today)
  return phase === "away" || phase === "over" ? vacation.startsOn : null
}

/**
 * How many emails a vacation sent, for the page's count: null when the server couldn't say, or when the vacation never
 * had the email on and sent none.
 */
export const emailsSent = (vacation: Vacation, emails: VacationEmailPage | "failed" | undefined) =>
  emails && emails !== "failed" && (vacation.email || emails.total > 0) ? emails.total : null

/** A page of the emails a vacation sent, newest first, or "failed" when the app's server couldn't say. */
export async function fetchVacationEmails(
  api: Pick<AdminApi, "idToken">,
  startsOn: string,
  page: number
): Promise<VacationEmailPage | "failed"> {
  const search = new URLSearchParams({ startsOn, page: String(page) })
  try {
    return await workerJson<VacationEmailPage>(api, `/api/vacation/emails?${search}`)
  } catch {
    return "failed"
  }
}
