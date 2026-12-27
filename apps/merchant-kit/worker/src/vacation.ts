// Vacation mode's side of the sync Worker: on each new order, it checks whether the store was away when the order was
// placed and, if so, emails the customer when it ships, and keeps which orders it emailed for the Vacation page. See
// docs/vacation.md.
import { and, count, desc, eq, inArray, sql } from "drizzle-orm"
import { type AdminQuery, numericId, request } from "../../shared/adminApi"
import type { emailKinds } from "../../shared/emailKinds"
import {
  addDays,
  localDate,
  parseVacation,
  shortDate,
  type Vacation,
  type VacationEmailPage,
  vacationEmailsPerPage,
  vacationPhase
} from "../../shared/vacation"
import { dispatchConflict } from "../../shared/vacationDispatch"
import { database } from "./db"
import { vacationEmails, vacations } from "./db/schema"
import { replyAddress } from "./emailIdentity"
import type { EmailContext, EmailKindData, EmailSource } from "./emails"
import { isRefused, ResendError, sendBatch } from "./resend"
import { fromHeader, shopSender } from "./sender"
import { type Env, requireShopAdmin } from "./shopify"
import { renderTemplate, shopTemplate } from "./templates"

/** What the vacation email's template reads, besides the store. */
export type VacationEmailVariables = {
  /** `total_price` uses hundredths (fractional for three-decimal currencies), as Shopify's own templates and the `money` filter take it. */
  order: { name: string; order_status_url: string; total_price: number; item_count: number }
  customer: { first_name: string }
  vacation: { starts_on: string; ends_on: string; ships_on: string }
}

/**
 * Whether an order placed at `createdAt` gets the vacation email: the store has the email turned on and was away that
 * day, in the store's time zone.
 */
export const awayWhenPlaced = (vacation: Vacation, createdAt: string, timeZone: string) =>
  vacation.orders === "keep" &&
  vacation.email &&
  vacationPhase(vacation, localDate(new Date(createdAt), timeZone)) === "away"

type StoreInfo = {
  name: string
  email: string
  contactEmail: string
  currencyCode: string
  ianaTimezone: string
  primaryDomain: { url: string }
  vacation: { jsonValue: unknown } | null
  storeFacts: { jsonValue: unknown } | null
}

const storeFields = `
  name
  email
  contactEmail
  currencyCode
  ianaTimezone
  primaryDomain {
    url
  }
  storeFacts: metafield(namespace: "$app", key: "store_facts") { jsonValue }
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

// Never guess a method from a localized rate title. Read eligibility before customer data,
// then refresh it when reading the recipient in case of cancellation or a settings change.
const deliveryFields = `
  createdAt
  test
  cancelledAt
  sourceName
  requiresShipping
  displayFulfillmentStatus
  shippingLines(first: 2, includeRemovals: false) {
    nodes { deliveryCategory }
    pageInfo { hasNextPage }
  }
`
type Delivery = {
  createdAt: string
  test: boolean
  cancelledAt: string | null
  sourceName: string | null
  requiresShipping: boolean
  displayFulfillmentStatus: string
  shippingLines: { nodes: { deliveryCategory: string | null }[]; pageInfo: { hasNextPage: boolean } }
}

function eligibleOrder(order: Delivery, vacation: Vacation, zone: string, facts: unknown) {
  const lines = order.shippingLines
  const method = lines?.nodes[0]?.deliveryCategory?.toLowerCase()
  return (
    order.sourceName === "web" &&
    order.test === false &&
    order.cancelledAt === null &&
    order.requiresShipping &&
    order.displayFulfillmentStatus === "UNFULFILLED" &&
    lines?.nodes.length === 1 &&
    !lines.pageInfo.hasNextPage &&
    (method === "shipping" || method === "pickup_point") &&
    awayWhenPlaced(vacation, order.createdAt, zone) &&
    vacationPhase(vacation, localDate(new Date(), zone)) === "away" &&
    !dispatchConflict(vacation.shipsOn, facts)
  )
}

const orderCheckQuery = `#graphql
  query VacationOrderCheck($id: ID!) {
    shop {
      storeFacts: metafield(namespace: "$app", key: "store_facts") { jsonValue }
      ianaTimezone
      vacation: metafield(namespace: "$app", key: "vacation") {
        jsonValue
      }
    }
    order(id: $id) {
      ${deliveryFields}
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
      customerLocale
      ${deliveryFields}
      subtotalLineItemsQuantity
      billingAddress {
        firstName
      }
      shippingAddress {
        firstName
      }
      totalPriceSet {
        presentmentMoney {
          amount
          currencyCode
        }
      }
    }
  }
`

type OrderNode = Delivery & {
  name: string
  email: string | null
  customerLocale?: string | null
  statusPageUrl: string
  subtotalLineItemsQuantity: number
  billingAddress: { firstName: string | null } | null
  shippingAddress: { firstName: string | null } | null
  totalPriceSet: { presentmentMoney: { amount: string; currencyCode: string } }
}

/**
 * What the template reads of an order, as the customer paid: its total in their currency. The first name is the one on
 * the order's billing or shipping address. Items count with their quantities, as the order was placed.
 */
const orderValues = (order: OrderNode): Pick<VacationEmailVariables, "order" | "customer"> => ({
  order: {
    name: order.name,
    order_status_url: order.statusPageUrl,
    total_price: Number((Number(order.totalPriceSet.presentmentMoney.amount) * 100).toFixed(3)),
    item_count: order.subtotalLineItemsQuantity
  },
  customer: { first_name: order.billingAddress?.firstName ?? order.shippingAddress?.firstName ?? "" }
})

const vacationDates = (vacation: Vacation): VacationEmailVariables["vacation"] => ({
  starts_on: vacation.startsOn,
  ends_on: vacation.endsOn,
  ships_on: vacation.shipsOn
})

const sampleAddress = "alex.rivera@example.com"

async function storeAdmin(env: Env, shop: string) {
  const admin = await requireShopAdmin(env, shop)
  return admin
}

const emailContext = (store: StoreInfo): EmailContext => ({
  currency: store.currencyCode,
  shopName: store.name,
  ownerEmail: store.email,
  replyTo: store.contactEmail?.trim() || undefined
})

/** The store's vacation dates, or, when it has none, dates a week out: twelve days away, shipping the day after. */
function storeDates(store: StoreInfo): VacationEmailVariables["vacation"] {
  const vacation = parseVacation(store.vacation?.jsonValue)
  if (vacation) {
    return vacationDates(vacation)
  }
  const startsOn = addDays(localDate(new Date(), store.ianaTimezone), 7)
  const endsOn = addDays(startsOn, 11)
  return { starts_on: startsOn, ends_on: endsOn, ships_on: addDays(endsOn, 1) }
}

/** Every value the vacation email reads: the store's, besides an order's. */
const vacationEmailValues = (store: StoreInfo, variables: VacationEmailVariables) => ({
  shop: { name: store.name, url: store.primaryDomain.url, email: store.contactEmail?.trim() || "" },
  ...variables
})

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
    store.contactEmail = (await replyAddress(env, shop, store.contactEmail)) ?? ""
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
    store.contactEmail = (await replyAddress(env, shop, store.contactEmail)) ?? ""
    if (!order) {
      return null
    }
    const values = {
      ...vacationEmailValues(store, { ...orderValues(order), vacation: storeDates(store) }),
      locale: order.customerLocale ?? "en"
    }
    const context = { ...emailContext(store), currency: order.totalPriceSet.presentmentMoney.currencyCode }
    return { context, source: { values, to: order.email ?? sampleAddress } }
  }
}

/**
 * Keeps that a vacation emailed an order: its ID and name, and when, under the vacation's first day. The first email
 * for an order keeps its original time even when a later schedule replaces the active vacation.
 */
async function recordVacationEmail(env: Env, shop: string, startsOn: string, orderId: string, orderName: string) {
  const db = database(env)
  const vacationId = sql`(select ${vacations.id} from ${vacations} where ${vacations.shop} = ${shop} and ${vacations.startsOn} = ${startsOn})`
  await db.batch([
    db.insert(vacations).values({ shop, startsOn }).onConflictDoNothing(),
    db.insert(vacationEmails).values({ vacationId, orderId, orderName, sentAt: new Date() }).onConflictDoNothing()
  ])
}

/**
 * A page of the emails a shop's vacation sent, newest first, by the vacation's first day, and how many it sent. A
 * vacation the app kept nothing for sent none.
 */
export async function vacationEmailPage(
  env: Env,
  shop: string,
  startsOn: string,
  page: number
): Promise<VacationEmailPage> {
  const db = database(env)
  const ofVacation = and(eq(vacations.shop, shop), eq(vacations.startsOn, startsOn))
  const joined = eq(vacations.id, vacationEmails.vacationId)
  const [counted, rows] = await db.batch([
    db.select({ total: count() }).from(vacationEmails).innerJoin(vacations, joined).where(ofVacation),
    db
      .select({ orderId: vacationEmails.orderId, orderName: vacationEmails.orderName, sentAt: vacationEmails.sentAt })
      .from(vacationEmails)
      .innerJoin(vacations, joined)
      .where(ofVacation)
      .orderBy(desc(vacationEmails.sentAt), desc(vacationEmails.orderId))
      .limit(vacationEmailsPerPage)
      .offset((page - 1) * vacationEmailsPerPage)
  ])
  return {
    total: counted[0]?.total ?? 0,
    emails: rows.map((row) => ({ ...row, sentAt: row.sentAt.getTime() }))
  }
}

/** Drops the orders Shopify erases with a customer's data from a shop's vacation emails. */
export async function forgetVacationEmails(env: Env, shop: string, orderIds: readonly string[]) {
  const db = database(env)
  const shopVacations = db.select({ id: vacations.id }).from(vacations).where(eq(vacations.shop, shop))
  const [first, ...rest] = orderIds.map((orderId) =>
    db
      .delete(vacationEmails)
      .where(and(inArray(vacationEmails.vacationId, shopVacations), eq(vacationEmails.orderId, orderId)))
  )
  if (first) {
    await db.batch([first, ...rest])
  }
}

/** Drops a shop's vacation and its emails, for Shopify's shop redaction. */
export async function forgetShopVacations(env: Env, shop: string) {
  await database(env).delete(vacations).where(eq(vacations.shop, shop))
}

/**
 * Emails a new order's customer when it ships, when the store was away the day it was placed and something in the order
 * ships. The order's details are read only then. It comes from the store's verified domain, or the app's address until
 * the store has one. An order whose event comes again within a day is emailed once: Resend sends a key's email once for
 * 24 hours, and turns the key away with a 409 when the email changed. Each email Resend took is kept for the Vacation
 * page. An address Resend refuses is logged, as sending again can't help; any other failure throws, so the event is
 * tried again.
 */
export async function sendVacationEmail(env: Env, shop: string, query: AdminQuery, orderId: string) {
  const check = await request<{
    shop: Pick<StoreInfo, "ianaTimezone" | "vacation" | "storeFacts">
    order: Delivery | null
  }>(query, orderCheckQuery, { id: orderId })
  const vacation = parseVacation(check.shop.vacation?.jsonValue)
  if (
    !vacation ||
    !check.order ||
    !eligibleOrder(check.order, vacation, check.shop.ianaTimezone, check.shop.storeFacts?.jsonValue)
  ) {
    return
  }
  // The provider forgets its idempotency key after a day. Check retained receipts before reading customer details.
  const db = database(env)
  const [receipt] = await db
    .select({ orderId: vacationEmails.orderId })
    .from(vacationEmails)
    .innerJoin(vacations, eq(vacationEmails.vacationId, vacations.id))
    .where(and(eq(vacations.shop, shop), eq(vacationEmails.orderId, orderId)))
    .limit(1)
  if (receipt) {
    return
  }
  const { shop: store, order } = await request<{ shop: StoreInfo; order: OrderNode | null }>(query, orderQuery, {
    id: orderId
  })
  if (!order?.email || !order.requiresShipping) {
    return
  }
  const current = parseVacation(store.vacation?.jsonValue)
  if (
    !current ||
    current.startsOn !== vacation.startsOn ||
    order.createdAt !== check.order.createdAt ||
    !eligibleOrder(order, current, store.ianaTimezone, store.storeFacts?.jsonValue)
  ) {
    return
  }
  const sender = await shopSender(env, shop)
  const { template } = await shopTemplate(env, shop, "vacation")
  store.contactEmail = (await replyAddress(env, shop, store.contactEmail)) ?? ""
  const values = {
    ...vacationEmailValues(store, { ...orderValues(order), vacation: vacationDates(current) }),
    locale: order.customerLocale ?? "en"
  }
  const rendered = await renderTemplate(template, values, order.totalPriceSet.presentmentMoney.currencyCode)
  const email = {
    from: fromHeader(env, sender, store.name),
    to: order.email,
    replyTo: store.contactEmail?.trim() || undefined,
    subject: rendered.subject,
    html: rendered.html
  }
  try {
    await sendBatch(env, shop, "vacation", [email], `vacation-${shop}-${numericId(orderId)}`)
  } catch (error) {
    if (isRefused(error)) {
      console.warn("Vacation email refused by provider")
      return
    }
    // A concurrent request is also a 409. Only a confirmed key reuse with a different payload proves acceptance.
    if (
      !(
        error instanceof ResendError &&
        error.status === 409 &&
        /already been used|has been used with another request body|different payload/i.test(error.message)
      )
    ) {
      throw error
    }
  }
  await recordVacationEmail(env, shop, vacation.startsOn, orderId, order.name)
}
