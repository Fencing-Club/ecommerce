// Vacation mode's side of the sync Worker: on each new order, it checks whether the store was away when the order was
// placed and, if so, emails the customer when it ships, and keeps which orders it emailed for the Vacation page. See
// docs/vacation.md.
import { and, count, desc, eq, inArray, ne, sql } from "drizzle-orm"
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
import { database } from "./db"
import { vacationEmails, vacations } from "./db/schema"
import type { EmailContext, EmailKindData, EmailSource } from "./emails"
import { isRefused, ResendError, sendBatch } from "./resend"
import { NotConnectedError } from "./restock"
import { fromHeader, shopSender } from "./sender"
import { type Env, shopAdmin } from "./shopify"
import { renderTemplate, shopTemplate } from "./templates"

/** What the vacation email's template reads, besides the store. */
export type VacationEmailVariables = {
  /** `total_price` is in cents, as Shopify's own templates and the `money` filter take it. */
  order: { name: string; order_status_url: string; total_price: number; item_count: number }
  customer: { first_name: string }
  vacation: { starts_on: string; ends_on: string; ships_on: string }
}

/**
 * Whether an order placed at `createdAt` gets the vacation email: the store has the email turned on and was away that
 * day, in the store's time zone.
 */
export const awayWhenPlaced = (vacation: Vacation, createdAt: string, timeZone: string) =>
  vacation.email && vacationPhase(vacation, localDate(new Date(createdAt), timeZone)) === "away"

type StoreInfo = {
  name: string
  email: string
  contactEmail: string
  currencyCode: string
  ianaTimezone: string
  primaryDomain: { url: string }
  vacation: { jsonValue: unknown } | null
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

/** What decides whether an order gets the email, which reads none of the customer's details. */
const orderCheckQuery = `#graphql
  query VacationOrderCheck($id: ID!) {
    shop {
      ianaTimezone
      vacation: metafield(namespace: "$app", key: "vacation") {
        jsonValue
      }
    }
    order(id: $id) {
      createdAt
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
      requiresShipping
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

type OrderNode = {
  name: string
  email: string | null
  statusPageUrl: string
  requiresShipping: boolean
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
    total_price: Math.round(Number(order.totalPriceSet.presentmentMoney.amount) * 100),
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
    return vacationDates(vacation)
  }
  const startsOn = addDays(localDate(new Date(), store.ianaTimezone), 7)
  const endsOn = addDays(startsOn, 11)
  return { starts_on: startsOn, ends_on: endsOn, ships_on: addDays(endsOn, 1) }
}

/** Every value the vacation email reads: the store's, besides an order's. */
const vacationEmailValues = (store: StoreInfo, variables: VacationEmailVariables) => ({
  shop: { name: store.name, url: store.primaryDomain.url, email: store.contactEmail || store.email },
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
    const values = vacationEmailValues(store, { ...orderValues(order), vacation: storeDates(store) })
    const context = { ...emailContext(store), currency: order.totalPriceSet.presentmentMoney.currencyCode }
    return { context, source: { values, to: order.email ?? sampleAddress } }
  }
}

/**
 * Keeps that a vacation emailed an order: its ID and name, and when, under the vacation's first day. The first email
 * of a shop's next vacation deletes the one before. An order already kept keeps its first time.
 */
async function recordVacationEmail(env: Env, shop: string, startsOn: string, orderId: string, orderName: string) {
  const db = database(env)
  const vacationId = sql`(select ${vacations.id} from ${vacations} where ${vacations.shop} = ${shop} and ${vacations.startsOn} = ${startsOn})`
  await db.batch([
    db.delete(vacations).where(and(eq(vacations.shop, shop), ne(vacations.startsOn, startsOn))),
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
    shop: { ianaTimezone: string; vacation: { jsonValue: unknown } | null }
    order: { createdAt: string } | null
  }>(query, orderCheckQuery, { id: orderId })
  const vacation = parseVacation(check.shop.vacation?.jsonValue)
  if (!vacation || !check.order || !awayWhenPlaced(vacation, check.order.createdAt, check.shop.ianaTimezone)) {
    return
  }
  const { shop: store, order } = await request<{ shop: StoreInfo; order: OrderNode | null }>(query, orderQuery, {
    id: orderId
  })
  if (!order?.email || !order.requiresShipping) {
    return
  }
  const sender = await shopSender(env, shop)
  const { template } = await shopTemplate(env, shop, "vacation")
  const values = vacationEmailValues(store, { ...orderValues(order), vacation: vacationDates(vacation) })
  const rendered = await renderTemplate(template, values, order.totalPriceSet.presentmentMoney.currencyCode)
  const email = {
    from: fromHeader(env, sender, store.name),
    to: order.email,
    replyTo: store.contactEmail || store.email,
    subject: rendered.subject,
    html: rendered.html
  }
  try {
    await sendBatch(env, [email], `vacation-${numericId(orderId)}`)
  } catch (error) {
    if (isRefused(error)) {
      console.warn(`Resend refused the vacation email for order ${numericId(orderId)} at ${shop}`, error)
      return
    }
    // A 409 means Resend took this order's email already, perhaps rendered from a template saved since.
    if (!(error instanceof ResendError && error.status === 409)) {
      throw error
    }
  }
  await recordVacationEmail(env, shop, vacation.startsOn, orderId, order.name)
}
