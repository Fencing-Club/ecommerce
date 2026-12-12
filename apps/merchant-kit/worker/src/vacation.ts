// Vacation mode's side of the sync Worker: on each new order, it checks whether the store was away when the order was
// placed and, if so, emails the customer when it ships. See docs/vacation.md.
import { type AdminQuery, request } from "../../shared/adminApi"
import { localDate, parseVacation, type Vacation, vacationPhase } from "../../shared/vacation"

/** The parts of the orders/create webhook's order the vacation email reads. */
export type OrderPayload = {
  id: number
  name: string
  email: string | null
  created_at: string
  order_status_url: string | null
  total_price: string
  currency: string
  customer: { first_name: string | null } | null
  line_items: { quantity: number; requires_shipping: boolean }[]
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null

const isLineItem = (value: unknown): value is OrderPayload["line_items"][number] =>
  isRecord(value) && typeof value.quantity === "number" && typeof value.requires_shipping === "boolean"

export const isOrderPayload = (value: unknown): value is OrderPayload =>
  isRecord(value) &&
  typeof value.id === "number" &&
  typeof value.name === "string" &&
  (value.email === null || typeof value.email === "string") &&
  typeof value.created_at === "string" &&
  (value.order_status_url === null || typeof value.order_status_url === "string") &&
  typeof value.total_price === "string" &&
  typeof value.currency === "string" &&
  (value.customer === null ||
    (isRecord(value.customer) &&
      (value.customer.first_name === null || typeof value.customer.first_name === "string"))) &&
  Array.isArray(value.line_items) &&
  value.line_items.every(isLineItem)

/** What the vacation email's template reads, besides the store. */
export type VacationEmailVariables = {
  /** `total_price` is in cents, as Shopify's own templates and the `money` filter take it. */
  order: { name: string; order_status_url: string; total_price: number; item_count: number }
  customer: { first_name: string }
  vacation: { starts_on: string; ends_on: string; ships_on: string }
}

/**
 * The vacation email an order gets, or null when it gets none: the store has the email turned off, or wasn't away on
 * the day the order was placed, in the store's time zone, or the order has no email address, or nothing in it ships.
 */
export function vacationEmailFor(order: OrderPayload, vacation: Vacation, timeZone: string) {
  const placedOn = localDate(new Date(order.created_at), timeZone)
  const ships = order.line_items.some((line) => line.requires_shipping)
  if (!vacation.email || !order.email || !ships || vacationPhase(vacation, placedOn) !== "away") {
    return null
  }
  const variables: VacationEmailVariables = {
    order: {
      name: order.name,
      order_status_url: order.order_status_url ?? "",
      total_price: Math.round(Number(order.total_price) * 100),
      item_count: order.line_items.reduce((count, line) => count + line.quantity, 0)
    },
    customer: { first_name: order.customer?.first_name ?? "" },
    vacation: { starts_on: vacation.startsOn, ends_on: vacation.endsOn, ships_on: vacation.shipsOn }
  }
  return { to: order.email, currency: order.currency, variables }
}

type ShopVacationData = { shop: { ianaTimezone: string; vacation: { jsonValue: unknown } | null } }

const shopVacationQuery = `#graphql
  query ShopVacation {
    shop {
      ianaTimezone
      vacation: metafield(namespace: "$app", key: "vacation") {
        jsonValue
      }
    }
  }
`

/** The store's vacation and time zone, or null when it has no vacation set. */
export async function fetchShopVacation(query: AdminQuery) {
  const { shop } = await request<ShopVacationData>(query, shopVacationQuery)
  const vacation = parseVacation(shop.vacation?.jsonValue)
  return vacation ? { vacation, timeZone: shop.ianaTimezone } : null
}
