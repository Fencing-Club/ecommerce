// Vacation mode's side of the sync Worker: on each new order, it checks whether the store was away when the order was
// placed and, if so, emails the customer when it ships. See docs/vacation.md.
import { request } from "../../shared/adminApi"
import { addDays, localDate, parseVacation, type Vacation, vacationPhase } from "../../shared/vacation"
import type { PreviewContext } from "./emails"
import { NotConnectedError } from "./restock"
import { type Env, shopAdmin } from "./shopify"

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

type PreviewShopData = {
  shop: {
    name: string
    email: string
    currencyCode: string
    ianaTimezone: string
    primaryDomain: { url: string }
    vacation: { jsonValue: unknown } | null
  }
}

const previewShopQuery = `#graphql
  query VacationEmailPreview {
    shop {
      name
      email
      currencyCode
      ianaTimezone
      primaryDomain {
        url
      }
      vacation: metafield(namespace: "$app", key: "vacation") {
        jsonValue
      }
    }
  }
`

/** Dates for a preview when the store has no vacation: away from a week from today for twelve days. */
function sampleDates(today: string) {
  const startsOn = addDays(today, 7)
  const endsOn = addDays(startsOn, 11)
  return { startsOn, endsOn, shipsOn: addDays(endsOn, 1) }
}

/**
 * The vacation email's preview values: a sample order, from the store, with the store's vacation dates, or sample
 * dates when it has none.
 */
export async function vacationPreview(env: Env, shop: string): Promise<PreviewContext> {
  const admin = await shopAdmin(env, shop)
  if (!admin) {
    throw new NotConnectedError(`${shop} never connected`)
  }
  const { shop: store } = await request<PreviewShopData>(admin, previewShopQuery)
  const dates = parseVacation(store.vacation?.jsonValue) ?? sampleDates(localDate(new Date(), store.ianaTimezone))
  const variables: VacationEmailVariables = {
    order: { name: "#1001", order_status_url: store.primaryDomain.url, total_price: 4800, item_count: 2 },
    customer: { first_name: "Alex" },
    vacation: { starts_on: dates.startsOn, ends_on: dates.endsOn, ships_on: dates.shipsOn }
  }
  return {
    values: { shop: { name: store.name, url: store.primaryDomain.url, email: store.email }, ...variables },
    currency: store.currencyCode,
    shopName: store.name,
    ownerEmail: store.email
  }
}
