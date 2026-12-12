// Vacation mode's side of the sync Worker: on each new order, it checks whether the store was away when the order was
// placed and, if so, emails the customer when it ships. See docs/vacation.md.
import { request } from "../../shared/adminApi"
import type { emailKinds } from "../../shared/emailKinds"
import { addDays, localDate, parseVacation, shortDate, type Vacation, vacationPhase } from "../../shared/vacation"
import type { EmailContext, EmailKindData, EmailSource } from "./emails"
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

type StoreInfo = {
  name: string
  email: string
  currencyCode: string
  ianaTimezone: string
  primaryDomain: { url: string }
  vacation: { jsonValue: unknown } | null
}

const storeFields = `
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
`

const storeQuery = `#graphql
  query VacationEmailStore {
    shop {
      ${storeFields}
    }
  }
`

const recentOrdersQuery = `#graphql
  query VacationRecentOrders {
    shop {
      ianaTimezone
    }
    orders(first: 5, sortKey: CREATED_AT, reverse: true) {
      nodes {
        id
        name
        createdAt
      }
    }
  }
`

const orderQuery = `#graphql
  query VacationEmailOrder($id: ID!) {
    shop {
      ${storeFields}
    }
    order(id: $id) {
      name
      email
      statusPageUrl
      billingAddress {
        firstName
      }
      shippingAddress {
        firstName
      }
      totalPriceSet {
        shopMoney {
          amount
        }
      }
      lineItems(first: 250) {
        nodes {
          quantity
        }
      }
    }
  }
`

type OrderNode = {
  name: string
  email: string | null
  statusPageUrl: string
  billingAddress: { firstName: string | null } | null
  shippingAddress: { firstName: string | null } | null
  totalPriceSet: { shopMoney: { amount: string } }
  lineItems: { nodes: { quantity: number }[] }
}

const sampleAddress = "alex.rivera@example.com"

async function storeAdmin(env: Env, shop: string) {
  const admin = await shopAdmin(env, shop)
  if (!admin) {
    throw new NotConnectedError(`${shop} never connected`)
  }
  return admin
}

const emailContext = (store: StoreInfo): EmailContext => ({
  currency: store.currencyCode,
  shopName: store.name,
  ownerEmail: store.email
})

/** The store's vacation dates, or, when it has none, dates a week out: twelve days away, shipping the day after. */
function storeDates(store: StoreInfo): VacationEmailVariables["vacation"] {
  const vacation = parseVacation(store.vacation?.jsonValue)
  if (vacation) {
    return { starts_on: vacation.startsOn, ends_on: vacation.endsOn, ships_on: vacation.shipsOn }
  }
  const startsOn = addDays(localDate(new Date(), store.ianaTimezone), 7)
  const endsOn = addDays(startsOn, 11)
  return { starts_on: startsOn, ends_on: endsOn, ships_on: addDays(endsOn, 1) }
}

/** Every value the vacation email reads: the store's, besides an order's. */
export const vacationEmailValues = (
  store: Pick<StoreInfo, "name" | "email" | "primaryDomain">,
  variables: VacationEmailVariables
) => ({ shop: { name: store.name, url: store.primaryDomain.url, email: store.email }, ...variables })

function vacationSamples(store: StoreInfo) {
  const values = (firstName: string) =>
    vacationEmailValues(store, {
      order: { name: "#1001", order_status_url: store.primaryDomain.url, total_price: 4800, item_count: 2 },
      customer: { first_name: firstName },
      vacation: storeDates(store)
    })
  return {
    sample: { values: values("Alex"), to: sampleAddress },
    "sample-no-name": { values: values(""), to: sampleAddress }
  } satisfies Record<(typeof emailKinds)["vacation"]["samples"][number], EmailSource>
}

const orderSource = /^order:(gid:\/\/shopify\/Order\/\d+)$/

/**
 * What the email editor previews the vacation email with: made-up orders, or one of the store's latest orders, each
 * with the store's vacation dates, or dates a week out when it has none. The order's status page changes nothing.
 */
export const vacationEmail: EmailKindData = {
  async samples(env, shop) {
    const { shop: store } = await request<{ shop: StoreInfo }>(await storeAdmin(env, shop), storeQuery)
    return { context: emailContext(store), samples: vacationSamples(store) }
  },
  async recent(env, shop) {
    const found = await request<{
      shop: { ianaTimezone: string }
      orders: { nodes: { id: string; name: string; createdAt: string }[] }
    }>(await storeAdmin(env, shop), recentOrdersQuery)
    return found.orders.nodes.map((order) => ({
      id: `order:${order.id}`,
      label: `${order.name}, ${shortDate(localDate(new Date(order.createdAt), found.shop.ianaTimezone))}`
    }))
  },
  async source(env, shop, id) {
    const orderId = orderSource.exec(id)?.[1]
    if (!orderId) {
      return null
    }
    const found = await request<{ shop: StoreInfo; order: OrderNode | null }>(await storeAdmin(env, shop), orderQuery, {
      id: orderId
    })
    const { shop: store, order } = found
    if (!order) {
      return null
    }
    const values = vacationEmailValues(store, {
      order: {
        name: order.name,
        order_status_url: order.statusPageUrl,
        total_price: Math.round(Number(order.totalPriceSet.shopMoney.amount) * 100),
        item_count: order.lineItems.nodes.reduce((count, line) => count + line.quantity, 0)
      },
      // The name on the order's addresses: the customer's own needs read_customers, which the app doesn't ask for.
      customer: { first_name: order.billingAddress?.firstName ?? order.shippingAddress?.firstName ?? "" },
      vacation: storeDates(store)
    })
    return { context: emailContext(store), source: { values, to: order.email ?? sampleAddress } }
  }
}
