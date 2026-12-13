// Merchant Kit's server. It serves the embedded admin and answers its calls, takes shoppers' back-in-stock requests
// through the app proxy and emails them when stock comes back, and keeps the storefront copy in step when offers and
// rewards change outside the app, such as an offer paused on Shopify's Discounts list or the free shipping rate edited
// in the shipping settings. Shopify reports each change as an event, which waits in an SQS queue the Worker reads each
// minute, and the Worker rebuilds the copy with the app's own code. It also adds the custom gifts a shopper chose to
// each new order, records the rewards each order got for the Rewards page's results, and checks each shop's structured
// data, through its own queue, with Google's verdict from Search Console for shops that connect it. Once a day it
// rebuilds every connected shop's copy, refreshes its store facts from Shopify's shipping settings and reads Search
// Console's rich result impressions, once an hour it sends any alerts left waiting and starts the structured data
// checks due at 6 AM in each shop's time zone, and every five minutes it turns free shipping's rates on or off at its
// dates. See docs/sync-worker.md, docs/events.md, docs/app-home.md, docs/structured-data-issues.md and
// docs/search-console.md.
import type { AdminQuery } from "../../shared/adminApi"
import { fetchRewards, syncFreeShippingDates, syncGiftDates, syncStorefrontRewards } from "../../shared/rewardsAdmin"
import { rewardedOrdersMeta } from "../../shared/rewardsResults"
import { syncStoreFacts } from "../../shared/storeFactsSync"
import { syncStorefrontOffers } from "../../shared/storefrontOffers"
import { handleApi } from "./api"
import { handleAppProxy } from "./appProxy"
import { forgetSignatures } from "./crawlerSignatures"
import { type ShopifyEvent, shopifyEvent } from "./events"
import {
  forgetGiftTakes,
  forgetShopGiftStock,
  giftStockChanged,
  readGiftStock,
  returnGiftStock,
  takeGiftStock
} from "./giftStock"
import { addCustomGiftsToOrder } from "./orderGifts"
import { readQueue, sqsQueue } from "./queue"
import { forgetCustomer, forgetShopRestock, hasWaitingFor, sendRestockAlerts, sweepRestock } from "./restock"
import {
  forgetRewardOrders,
  forgetShopResults,
  hasRewardedOrders,
  recordRefund,
  recordRewardOrder
} from "./rewardResults"
import {
  callbackPath,
  connectPath,
  finishSignIn,
  forgetSearchConsole,
  pruneImpressions,
  refreshSearchConsole,
  searchConsoleShops,
  startSignIn
} from "./searchConsole"
import { removeSendingDomain } from "./sender"
import {
  accessToken,
  adminQuery,
  connectedShops,
  connectShop,
  type Env,
  forgetShop,
  idTokenShop,
  shopAdmin,
  shopDomain
} from "./shopify"
import {
  type CheckMessage,
  CheckRunningError,
  continueCheck,
  forgetShopChecks,
  pruneChecks,
  refreshTimeZone,
  scheduleChecks,
  startCheck,
  themePublished
} from "./structuredDataChecks"
import { forgetShopTemplates } from "./templates"
import { forgetShopVacations, forgetVacationEmails, sendVacationEmail } from "./vacation"

export type { Env } from "./shopify"

/** The admin's UI extensions call the Worker from Shopify's extension host. */
const corsHeaders = {
  "access-control-allow-origin": "https://extensions.shopifycdn.com",
  "access-control-allow-methods": "POST",
  "access-control-allow-headers": "authorization",
  "access-control-max-age": "86400"
}

/**
 * Rebuilds a shop's storefront copy: its offers and its rewards. Each is rebuilt even when the other fails, and then
 * the first failure is thrown. A shop that never connected has no token, so it's left alone.
 */
async function syncShop(env: Env, shop: string) {
  const admin = await shopAdmin(env, shop)
  if (!admin) {
    return
  }
  const rewards = async () => syncStorefrontRewards(admin, await fetchRewards(admin, () => readGiftStock(env, shop)))
  const results = await Promise.allSettled([syncStorefrontOffers(admin), rewards()])
  const failed = results.find((result) => result.status === "rejected")
  if (failed) {
    throw failed.reason
  }
}

/** The Offers page and the settings panel connect the shop with the admin's ID token each time they open. */
async function connect(request: Request, env: Env) {
  const idToken = request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1]
  const shop = idToken ? await idTokenShop(idToken, env) : null
  if (!idToken || !shop) {
    return new Response(null, { status: 401, headers: corsHeaders })
  }
  await connectShop(env, shop, idToken)
  return new Response(null, { status: 204, headers: corsHeaders })
}

/** The fields of an event's payload, or of a value in it, or none when it isn't an object. */
const fields = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null ? Object.fromEntries(Object.entries(value)) : {}

/** The orders a customer redaction names, which it gives as numbers. */
const redactedOrders = (ids: unknown) =>
  Array.isArray(ids)
    ? ids
        .filter((id): id is number | string => typeof id === "number" || typeof id === "string")
        .map((id) => `gid://shopify/Order/${id}`)
    : []

/** The order an order event names: it carries only the order's ID. */
function eventOrder(payload: unknown) {
  const orderId = fields(payload).admin_graphql_api_id
  if (typeof orderId !== "string") {
    throw new Error("The order event named no order")
  }
  return orderId
}

/** Takes a new order's custom gifts from their stock, and updates checkout and the storefront when one ran out. */
async function takeOrderGifts(env: Env, shop: string, query: AdminQuery, orderId: string) {
  if ((await takeGiftStock(env, shop, query, orderId)).length > 0) {
    await giftStockChanged(env, shop, query)
  }
}

/** Puts back a cancelled order's custom gifts, and updates checkout and the storefront when one came back. */
async function returnOrderGifts(env: Env, shop: string, orderId: string) {
  const query = (await returnGiftStock(env, shop, orderId)).length > 0 ? await shopAdmin(env, shop) : null
  if (query) {
    await giftStockChanged(env, shop, query)
  }
}

/**
 * Adds the custom gifts a new order's shopper chose to it, takes them from their stock, records the rewards it got,
 * and sends the vacation email when the store was away. Each runs even when another fails, and then the first failure
 * is thrown. A shop that never connected has no token, so it's left alone.
 */
async function orderCreated(env: Env, shop: string, payload: unknown) {
  const orderId = eventOrder(payload)
  const token = await accessToken(env, shop)
  if (!token) {
    return
  }
  const query = adminQuery(shop, token)
  const results = await Promise.allSettled([
    addCustomGiftsToOrder(query, orderId),
    takeOrderGifts(env, shop, query, orderId),
    recordRewardOrder(env, shop, query, orderId),
    sendVacationEmail(env, shop, query, orderId)
  ])
  const failed = results.find((result) => result.status === "rejected")
  if (failed) {
    throw failed.reason
  }
}

/**
 * Keeps a refunded order's sales in step for Results, and tags it when refunds took it below a reward it got. The
 * event carries only the order's ID, which the refund gives as a number.
 */
async function orderRefunded(env: Env, shop: string, payload: unknown) {
  const orderId = fields(payload).order_id
  if (typeof orderId !== "number" && typeof orderId !== "string") {
    throw new Error("The refund event named no order")
  }
  const query = await shopAdmin(env, shop)
  if (query) {
    await recordRefund(env, shop, query, `gid://shopify/Order/${orderId}`)
  }
}

/** Discounts hold the offers and the Rewards gifts; shipping profiles hold the free shipping rate. */
const syncTopics = new Set([
  "discounts/create",
  "discounts/update",
  "discounts/delete",
  "profiles/create",
  "profiles/update",
  "profiles/delete"
])

/** What the Worker can hand work that outlasts the scheduled event. */
type Context = { waitUntil(promise: Promise<unknown>): void }

/**
 * Erases everything the app holds for a shop: its sending domain, in Resend too, its email, its rewarded orders, its
 * vacation emails, its structured data checks, its Search Console connection, at Google too, and its tokens and crawler
 * signatures.
 */
async function eraseShop(env: Env, shop: string) {
  await removeSendingDomain(env, shop)
  await forgetShopRestock(env, shop)
  await forgetShopTemplates(env, shop)
  await forgetShopResults(env, shop)
  await forgetSearchConsole(env, shop)
  await forgetShopGiftStock(env, shop)
  await forgetShopVacations(env, shop)
  await forgetShopChecks(env, shop)
  await forgetSignatures(env, shop)
  await forgetShop(env, shop)
}

/**
 * Google's sign-in window comes back here. Once a shop connects, a check of the whole store starts, so Google's
 * verdict on each page comes without waiting for the morning.
 */
async function searchConsoleCallback(request: Request, env: Env) {
  const { shop, page } = await finishSignIn(request, env)
  if (shop) {
    await startCheck(env, shop, "manual").catch((error: unknown) => {
      if (!(error instanceof CheckRunningError)) {
        console.error(`The check after connecting Search Console for ${shop} didn't start`, error)
      }
    })
  }
  return page
}

/**
 * Sends the alerts a stock change makes due, when anyone waits for the item. A failed send is logged rather than
 * tried again from the queue: the hourly sweep sends what's left waiting.
 */
async function stockChanged(env: Env, shop: string, payload: Record<string, unknown>) {
  const item = payload.inventory_item_id
  if (typeof item !== "number" && typeof item !== "string") {
    return
  }
  const inventoryItemId = `gid://shopify/InventoryItem/${item}`
  if (await hasWaitingFor(env, shop, inventoryItemId)) {
    await sendRestockAlerts(env, shop, { inventoryItemIds: [inventoryItemId] }).catch((error: unknown) =>
      console.error(`Back-in-stock alerts for ${shop} failed`, error)
    )
  }
}

/**
 * A discount or shipping profile change rebuilds the shop's copy, a stock change sends the alerts it makes due, a new
 * order gets its custom gifts, its rewards recorded and, while the store is away, the vacation email, a refund updates
 * a rewarded order's sales, and a cancelled one leaves the results. Uninstalling drops the shop's tokens and crawler
 * signatures. Of Shopify's privacy requests, a customer's redaction drops their back-in-stock requests and their
 * orders' results and vacation emails, and the shop's redaction, two days after it uninstalls, erases all it had. A
 * customer's data request needs only an answer: staff find what the app holds for an address on the Back in stock page.
 */
async function handleEvent(env: Env, { topic, shop, payload }: ShopifyEvent) {
  if (topic === "app/uninstalled") {
    await forgetShop(env, shop)
    await forgetSignatures(env, shop)
  } else if (topic === "shop/redact") {
    await eraseShop(env, shop)
  } else if (topic === "customers/redact") {
    const { customer, orders_to_redact } = fields(payload)
    const { email } = fields(customer)
    if (typeof email === "string") {
      await forgetCustomer(env, shop, email)
    }
    const orderIds = redactedOrders(orders_to_redact)
    await forgetRewardOrders(env, shop, orderIds)
    await forgetGiftTakes(env, shop, orderIds)
    await forgetVacationEmails(env, shop, orderIds)
  } else if (topic === "inventory_levels/update") {
    await stockChanged(env, shop, fields(payload))
  } else if (syncTopics.has(topic)) {
    await syncShop(env, shop)
  } else if (topic === "orders/create") {
    await orderCreated(env, shop, payload)
  } else if (topic === "refunds/create") {
    await orderRefunded(env, shop, payload)
  } else if (topic === "orders/cancelled") {
    const orderId = eventOrder(payload)
    await forgetRewardOrders(env, shop, [orderId])
    await returnOrderGifts(env, shop, orderId)
  } else if (topic === "themes/publish") {
    const { id, name } = fields(payload)
    await themePublished(env, shop, { id, name })
  }
}

/**
 * Handles one queue message. One that isn't a Shopify event is logged and dropped, as trying it again can't help. A
 * failed event throws, so it stays queued and is tried again.
 */
export async function receiveEvent(env: Env, body: string) {
  const event = shopifyEvent(body)
  if (!event) {
    console.warn("Dropped a queue message that isn't a Shopify event")
    return
  }
  try {
    await handleEvent(env, event)
  } catch (error) {
    throw new Error(`The ${event.topic} event for ${event.shop} failed`, { cause: error })
  }
}

/**
 * The app's page, marked when the shop has had an order that got a reward, so the Rewards page's skeleton has a Results
 * card. The admin opens the app with its ID token in the address, which names the shop.
 */
async function markRewardedOrders(response: Response, url: URL, env: Env) {
  const idToken = url.searchParams.get("id_token")
  const shop = idToken ? await idTokenShop(idToken, env) : null
  if (!shop || !response.body || !(await hasRewardedOrders(env, shop))) {
    return response
  }
  const html = await response.text()
  const marked = new Response(
    html.replace("</head>", `<meta name="${rewardedOrdersMeta}" content="true"></head>`),
    response
  )
  // The page is no longer the file as stored, so its length and tag no longer describe it.
  marked.headers.delete("content-length")
  marked.headers.delete("etag")
  return marked
}

/**
 * The embedded admin's files. A page loads only inside the admin of the shop it's for: Shopify requires every HTML
 * response to name the shop and the admin in `frame-ancestors`. Any other path gets the app's one HTML page, which
 * picks the page by its path.
 */
async function adminFile(request: Request, env: Env) {
  const response = await env.ASSETS.fetch(request)
  if (!response.headers.get("content-type")?.startsWith("text/html")) {
    return response
  }
  const url = new URL(request.url)
  const shop = url.searchParams.get("shop") ?? ""
  const ancestors = shopDomain.test(shop) ? `https://${shop} https://admin.shopify.com` : "https://admin.shopify.com"
  const marked = await markRewardedOrders(response, url, env)
  const page = new Response(marked.body, marked)
  page.headers.set("content-security-policy", `frame-ancestors ${ancestors};`)
  return page
}

export async function handle(request: Request, env: Env): Promise<Response> {
  const { pathname } = new URL(request.url)
  if (pathname.startsWith("/api/")) {
    return handleApi(request, env, pathname.slice("/api".length))
  }
  if (pathname.startsWith("/proxy/")) {
    return handleAppProxy(request, env, pathname.slice("/proxy".length))
  }
  if (pathname === "/connect" && request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders })
  }
  if (pathname === "/connect" && request.method === "POST") {
    return connect(request, env)
  }
  if (pathname === connectPath && request.method === "GET") {
    return startSignIn(request, env)
  }
  if (pathname === callbackPath && request.method === "GET") {
    return searchConsoleCallback(request, env)
  }
  if (request.method === "GET" || request.method === "HEAD") {
    return adminFile(request, env)
  }
  return new Response(null, { status: 404 })
}

/** Refreshes a shop's store facts, so a change to its shipping settings reaches search engines within a day. */
async function syncFacts(env: Env, shop: string) {
  const token = await accessToken(env, shop)
  if (token) {
    await syncStoreFacts(adminQuery(shop, token))
  }
}

/**
 * Rebuilds every connected shop's copy and refreshes its store facts and time zone, which also renews each shop's
 * tokens, so a shop that goes 90 days without a discount change or an admin visit keeps its refresh token, and reads
 * what Search Console says for each shop that connected it. Then drops structured data checks and Search Console
 * impressions older than 90 days.
 */
async function syncEveryShop(env: Env) {
  const withSearchConsole = new Set(await searchConsoleShops(env))
  for (const shop of await connectedShops(env)) {
    await syncShop(env, shop).catch((error: unknown) => console.error(`The daily sync for ${shop} failed`, error))
    await syncFacts(env, shop).catch((error: unknown) => console.error(`The store facts for ${shop} failed`, error))
    await refreshTimeZone(env, shop).catch((error: unknown) => console.error(`The time zone for ${shop} failed`, error))
    if (withSearchConsole.has(shop)) {
      await refreshSearchConsole(env, shop).catch((error: unknown) =>
        console.error(`Search Console for ${shop} failed`, error)
      )
    }
  }
  await pruneChecks(env)
  await pruneImpressions(env)
}

/** Reads the events waiting in the queue, once it's set up. */
async function readEvents(env: Env) {
  const queue = sqsQueue(env)
  if (queue) {
    await readQueue(queue, (body) => receiveEvent(env, body))
  }
}

/**
 * Turns each connected shop's free shipping rates on when its dates start and off when they end, rebuilding the copy
 * when it changed one, and writes checkout's gift settings again when a tier's own dates start or end. Each changes at
 * most five minutes late.
 */
async function syncEveryShopDates(env: Env) {
  for (const shop of await connectedShops(env)) {
    try {
      const admin = await shopAdmin(env, shop)
      if (!admin) {
        continue
      }
      const readStock = () => readGiftStock(env, shop)
      if (await syncFreeShippingDates(admin)) {
        await syncStorefrontRewards(admin, await fetchRewards(admin, readStock))
      }
      await syncGiftDates(admin, readStock)
    } catch (error) {
      console.error(`The reward dates for ${shop} failed`, error)
    }
  }
}

/** The daily rebuild's schedule in wrangler.jsonc. */
export const dailyCron = "17 9 * * *"

/** The hourly schedule in wrangler.jsonc: the back-in-stock sweep, and the structured data checks due. */
export const sweepCron = "7 * * * *"

/**
 * The schedule that reads the queue each minute. Every fifth minute it also checks free shipping's dates, which keeps
 * the Worker to three cron triggers.
 */
export const everyMinute = "* * * * *"

/** What a cron trigger tells the Worker: which schedule fired, and the minute it was due. */
type Controller = { cron: string; scheduledTime: number }

/** The work a schedule starts, by its cron. */
async function scheduledWork({ cron, scheduledTime }: Controller, env: Env) {
  if (cron === dailyCron) {
    return syncEveryShop(env)
  }
  if (cron === sweepCron) {
    return Promise.all([sweepRestock(env), scheduleChecks(env)])
  }
  await readEvents(env)
  if (new Date(scheduledTime).getUTCMinutes() % 5 === 0) {
    await syncEveryShopDates(env)
  }
}

/** A queue message as the Worker gets it. */
type QueueMessage = { body: unknown; ack(): void; retry(): void }

const isCheckMessage = (body: unknown): body is CheckMessage =>
  typeof body === "object" &&
  body !== null &&
  typeof Reflect.get(body, "shop") === "string" &&
  typeof Reflect.get(body, "checkId") === "number"

/** Carries each structured data check on by a few pages. A message that fails comes back, up to the retry limit. */
export async function checkQueue(batch: { messages: readonly QueueMessage[] }, env: Env) {
  for (const message of batch.messages) {
    if (!isCheckMessage(message.body)) {
      message.ack()
      continue
    }
    try {
      await continueCheck(env, message.body)
      message.ack()
    } catch (error) {
      console.error(`The structured data check ${message.body.checkId} failed a step`, error)
      message.retry()
    }
  }
}

export default {
  fetch: handle,
  scheduled: (controller: Controller, env: Env, context: Context) => context.waitUntil(scheduledWork(controller, env)),
  queue: checkQueue
}
