import { type AdminQuery, assertNoUserErrors, request } from "../../../shared/adminApi"
import { parseVacation, type Vacation, vacationMetafield } from "../../../shared/vacation"

/** The delivery customization function's handle in its `shopify.extension.toml`. */
const functionHandle = "vacation-delivery"

type VacationData = {
  shop: { id: string; ianaTimezone: string; vacation: { jsonValue: unknown } | null }
  deliveryPromiseSettings: { deliveryDatesEnabled: boolean }
  shopifyFunctions: { nodes: { id: string; handle: string }[] }
  deliveryCustomizations: { nodes: { id: string; enabled: boolean; functionId: string }[] }
}

const vacationQuery = `#graphql
  query VacationSettings {
    shop {
      id
      ianaTimezone
      vacation: metafield(namespace: "$app", key: "vacation") {
        jsonValue
      }
    }
    deliveryPromiseSettings {
      deliveryDatesEnabled
    }
    shopifyFunctions(first: 25, apiType: "delivery_customization") {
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
  }
`

/** The app's delivery customization: the function that adds the ship date at checkout, switched on or off. */
export type ShipDates = { id: string; enabled: boolean } | null

export type VacationSettings = {
  shopId: string
  /** The store's time zone, which the vacation's dates are in. */
  timeZone: string
  vacation: Vacation | null
  /** Whether checkout shows Shopify's delivery dates, which don't know the store is away. */
  deliveryDatesEnabled: boolean
  shipDates: ShipDates
}

export async function fetchVacationSettings(query: AdminQuery): Promise<VacationSettings> {
  const data = await request<VacationData>(query, vacationQuery)
  const functionId = data.shopifyFunctions.nodes.find(({ handle }) => handle === functionHandle)?.id
  const customization = data.deliveryCustomizations.nodes.find((node) => node.functionId === functionId)
  return {
    shopId: data.shop.id,
    timeZone: data.shop.ianaTimezone,
    vacation: parseVacation(data.shop.vacation?.jsonValue),
    deliveryDatesEnabled: data.deliveryPromiseSettings.deliveryDatesEnabled,
    shipDates: customization ? { id: customization.id, enabled: customization.enabled } : null
  }
}

type UserErrors = { userErrors: { message: string }[] }

const setVacationMutation = `#graphql
  mutation SetVacation($metafields: [MetafieldsSetInput!]!) {
    metafieldsSet(metafields: $metafields) {
      userErrors {
        message
      }
    }
  }
`

const deleteVacationMutation = `#graphql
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

/**
 * Saves the store's vacation, and makes sure checkout's delivery function runs: it's created the first time, and
 * switched back on when staff switched it off. Outside the vacation it changes nothing.
 */
export async function saveVacation(query: AdminQuery, settings: VacationSettings, vacation: Vacation) {
  const metafields = [{ ownerId: settings.shopId, ...vacationMetafield, type: "json", value: JSON.stringify(vacation) }]
  const saved = await request<{ metafieldsSet: UserErrors }>(query, setVacationMutation, { metafields })
  assertNoUserErrors(saved.metafieldsSet.userErrors)
  if (!settings.shipDates) {
    const created = await request<{ deliveryCustomizationCreate: UserErrors }>(query, createShipDatesMutation, {
      deliveryCustomization: { functionHandle, title: "Vacation ship dates", enabled: true }
    })
    assertNoUserErrors(created.deliveryCustomizationCreate.userErrors)
  } else if (!settings.shipDates.enabled) {
    await enableShipDates(query, settings.shipDates)
  }
}

/** Switches checkout's delivery function back on after staff switched it off. */
export async function enableShipDates(query: AdminQuery, shipDates: NonNullable<ShipDates>) {
  const enabled = await request<{ deliveryCustomizationUpdate: UserErrors }>(query, enableShipDatesMutation, {
    id: shipDates.id,
    deliveryCustomization: { enabled: true }
  })
  assertNoUserErrors(enabled.deliveryCustomizationUpdate.userErrors)
}

/** Clears the store's vacation. The delivery function stays, and does nothing without one. */
export async function clearVacation(query: AdminQuery, settings: VacationSettings) {
  const metafields = [{ ownerId: settings.shopId, ...vacationMetafield }]
  const deleted = await request<{ metafieldsDelete: UserErrors }>(query, deleteVacationMutation, { metafields })
  assertNoUserErrors(deleted.metafieldsDelete.userErrors)
}
