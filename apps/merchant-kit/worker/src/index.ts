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
import { forFeature, owns, registrations } from "./apps"
import { consumeArchive, isArchiveMessage } from "./blogWriter/archive"
import { consumeBlog, dispatchBlog, isBlogMessage } from "./blogWriter/jobs"
import { dispatchMarkets } from "./blogWriter/marketResearch"
import { eraseBlog } from "./blogWriter/storage"
import { forgetSignatures } from "./crawlerSignatures"
import { type ShopifyEvent, shopifyEvent } from "./events"
import {
  forgetGiftTakes,
  forgetShopGiftStock,
  giftStockChanged,
  readGiftStock,
  returnGiftStock,
  takeGiftStock,
  unavailableForOrder
} from "./giftStock"
import { cancelSelection, expiredSelections } from "./googleGrants"
import { isSetup, setupCallback, setupRedirect } from "./googleSetup"
import { releaseInstallation } from "./installation"
import { merchantClient } from "./merchantApi"
import { forgetMerchant, merchantTick, startMerchantRefresh } from "./merchantSync"
import { addCustomGiftsToOrder } from "./orderGifts"
import { mergeTick, forgetMerges, fulfillmentChanged } from "./orderMerge/route"
import { readQueue, sqsQueue } from "./queue"
import { connectDeliveryEvents, deliverySecret } from "./resend"
import {
  continueRounds,
  forgetCustomer,
  forgetShopRestock,
  hasWaitingFor,
  sendRestockAlerts,
  sweepRestock
} from "./restock"
import { deliveryEvent } from "./restockAdmin"
import { checkRestockShop } from "./restockChecks"
import {
  forgetRewardOrders,
  forgetShopResults,
  hasRewardedOrders,
  recordRefund,
  recordRewardOrder
} from "./rewardResults"
import { runScheduled, shopTasks, sweepShops } from "./schedule"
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
import { forgetDeliveryWindows, removeSendingDomain } from "./sender"
import {
  accessToken,
  adminQuery,
  connectShop,
  type Env,
  currentShopEvent,
  endInstallation,
  idTokenShop,
  shopAdmin,
  shopDomain
} from "./shopify"
import { publicationStatus } from "./storefront"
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
import { forgetBranding, forgetShopTemplates } from "./templates"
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
  if (!owns(env, "offers") && !owns(env, "rewards")) {
    return
  }
  const admin = await shopAdmin(env, shop)
  if (!admin) {
    return
  }
  const rewards = async () => syncStorefrontRewards(admin, await fetchRewards(admin, () => readGiftStock(env, shop)))
  const results = await Promise.allSettled([
    owns(env, "offers") && syncStorefrontOffers(admin),
    owns(env, "rewards") && rewards()
  ])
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
  try {
    await connectShop(env, shop, idToken)
  } catch {
    return new Response(null, { status: 503, headers: corsHeaders })
  }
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
 * Reserve stock before editing the order or recording costs. A failed edit does not block reporting.
 * Vacation runs independently. A shop that never connected has no token, so it's left alone.
 */
async function orderCreated(env: Env, shop: string, payload: unknown) {
  const event = fields(payload)
  if (event.test === true && typeof event.source_identifier === "string" && event.source_identifier.startsWith("om-")) {
    return
  }
  const orderId = eventOrder(payload)
  const token = await accessToken(env, shop)
  if (!token) {
    return
  }
  const query = adminQuery(shop, token)
  const work: Promise<unknown>[] = []
  if (owns(env, "rewards")) {
    const stock = takeOrderGifts(env, shop, query, orderId).then(() => unavailableForOrder(env, shop, orderId))
    work.push(
      stock.then((unavailable) => addCustomGiftsToOrder(query, orderId, unavailable)),
      stock.then((unavailable) => recordRewardOrder(env, shop, query, orderId, unavailable))
    )
  }
  if (owns(env, "vacation")) {
    work.push(sendVacationEmail(env, shop, query, orderId))
  }
  const results = await Promise.allSettled(work)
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

/** Each registration owns its feature data. Only the last owner removes the shop's shared sender and profile. */
async function eraseShop(env: Env, shop: string) {
  if (owns(env, "order-merge")) {
    await forgetMerges(env, shop)
  }
  if (owns(env, "blog-writer")) {
    await eraseBlog(env, shop)
  }
  if (owns(env, "back-in-stock")) {
    await forgetShopRestock(env, shop)
  }
  if (owns(env, "rewards")) {
    await forgetShopResults(env, shop)
    await forgetShopGiftStock(env, shop)
  }
  if (owns(env, "structured-data")) {
    await cancelSelection(env, shop)
    await forgetSearchConsole(env, shop)
    await forgetMerchant(env, shop)
    await forgetShopChecks(env, shop)
    await forgetSignatures(env, shop)
  }
  if (owns(env, "vacation")) {
    await forgetShopVacations(env, shop)
  }
  await forgetDeliveryWindows(env, shop)
  await forgetShopTemplates(env, shop)
  await releaseInstallation(env, shop, async () => {
    await removeSendingDomain(env, shop)
    await forgetBranding(env, shop)
  })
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
async function handleEvent(env: Env, { topic, shop, payload, triggeredAt }: ShopifyEvent) {
  if (topic === "app/uninstalled") {
    await endInstallation(env, shop, triggeredAt)
    await forgetSignatures(env, shop)
  } else if (topic === "shop/redact") {
    await endInstallation(env, shop, triggeredAt, () => eraseShop(env, shop))
  } else if (topic === "customers/redact") {
    const { customer, orders_to_redact } = fields(payload)
    const { email } = fields(customer)
    if (owns(env, "back-in-stock") && typeof email === "string") {
      await forgetCustomer(env, shop, email)
    }
    const orderIds = redactedOrders(orders_to_redact)
    if (owns(env, "order-merge")) {
      await forgetMerges(env, shop, orderIds)
    }
    if (owns(env, "rewards")) {
      await forgetRewardOrders(env, shop, orderIds)
    }
    if (owns(env, "rewards")) {
      await forgetGiftTakes(env, shop, orderIds)
    }
    if (owns(env, "vacation")) {
      await forgetVacationEmails(env, shop, orderIds)
    }
  } else if (!(await currentShopEvent(env, shop, triggeredAt))) {
    return
  } else if (owns(env, "back-in-stock") && topic === "inventory_levels/update") {
    await stockChanged(env, shop, fields(payload))
  } else if (owns(env, "offers") && (topic === "collections/update" || topic === "collections/delete")) {
    const admin = await shopAdmin(env, shop)
    if (admin) {
      await syncStorefrontOffers(admin)
    }
  } else if (syncTopics.has(topic)) {
    await syncShop(env, shop)
  } else if ((owns(env, "rewards") || owns(env, "vacation")) && topic === "orders/create") {
    await orderCreated(env, shop, payload)
  } else if (owns(env, "order-merge") && (topic === "fulfillments/create" || topic === "fulfillments/update")) {
    const id = fields(payload).order_id
    if ((typeof id === "number" || typeof id === "string") && /^\d+$/.test(String(id))) {
      await fulfillmentChanged(env, shop, "gid://shopify/Order/" + id)
    }
  } else if (owns(env, "rewards") && topic === "refunds/create") {
    await orderRefunded(env, shop, payload)
  } else if (owns(env, "rewards") && topic === "orders/cancelled") {
    const orderId = eventOrder(payload)
    await forgetRewardOrders(env, shop, [orderId])
    await returnOrderGifts(env, shop, orderId)
  } else if (owns(env, "structured-data") && topic === "themes/publish") {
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
    const registration = registrations(env).find(
      (candidate) => !!event.source && candidate.SHOPIFY_EVENT_SOURCE === event.source
    )
    if (!registration) {
      throw new Error("Unrecognized Shopify event source")
    }
    await handleEvent(registration, event)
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
  const rewarded = shop && owns(env, "rewards") && (await hasRewardedOrders(env, shop))
  if (!response.body || (!rewarded && !env.app)) {
    return response
  }
  let html = await response.text()
  if (env.app) {
    const title = env.app.feature
      .split("-")
      .map((word) => (word === "in" ? word : word.charAt(0).toUpperCase() + word.slice(1)))
      .join(" ")
    html = html.replace("<title>Merchant Kit</title>", "<title>" + title + "</title>")
    html = html.replace(
      "</head>",
      `<meta name="app-handle" content="${env.app.handle}"><meta name="app-feature" content="${env.app.feature}"></head>`
    )
    html = html.replace(
      /(<meta name="shopify-api-key" content=")[^"]*"/,
      (_, start: string) => start + env.SHOPIFY_CLIENT_ID + '"'
    )
  }
  const marked = new Response(
    rewarded ? html.replace("</head>", `<meta name="${rewardedOrdersMeta}" content="true"></head>`) : html,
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

export async function handle(request: Request, root: Env): Promise<Response> {
  const result = await route(request, root)
  const { pathname } = new URL(request.url)
  if (
    pathname.startsWith("/api/") ||
    pathname.startsWith("/proxy/") ||
    pathname === "/connect" ||
    pathname === connectPath ||
    pathname === callbackPath ||
    result.headers.get("content-type")?.startsWith("text/html")
  ) {
    const response = new Response(result.body, result)
    response.headers.set("cache-control", "no-store")
    return response
  }
  return result
}
async function route(request: Request, root: Env): Promise<Response> {
  const { pathname, origin } = new URL(request.url)
  if (pathname === "/webhooks/resend" && request.method === "POST") {
    return deliveryEvent(root, request)
  }
  const env = registrations(root).find((candidate) => !candidate.app || candidate.app.origin === origin)
  if (!env) {
    return new Response(null, { status: 404 })
  }
  if (pathname.startsWith("/api/")) {
    return handleApi(request, env, pathname.slice("/api".length))
  }
  if (pathname.startsWith("/proxy/")) {
    if (!owns(env, pathname === "/proxy/rewards-cart" ? "rewards" : "back-in-stock")) {
      return new Response(null, { status: 403 })
    }
    return handleAppProxy(request, env, pathname.slice("/proxy".length))
  }
  if (pathname === "/connect" && request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders })
  }
  if (pathname === "/connect" && request.method === "POST") {
    return connect(request, env)
  }
  if (owns(env, "structured-data") && pathname === connectPath && request.method === "GET") {
    const url = new URL(request.url)
    if (isSetup(url, "ticket")) {
      return setupRedirect(env, url)
    }
    return startSignIn(request, env)
  }
  if (owns(env, "structured-data") && pathname === callbackPath && request.method === "GET") {
    const url = new URL(request.url)
    if (isSetup(url, "state")) {
      return setupCallback(env, url)
    }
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
    await syncStoreFacts(adminQuery(shop, token), undefined, (url) => publicationStatus(env, shop, url))
  }
}

/** Keep independent work moving even if one provider fails. The checkpoint
 * retries an affected shop once, after the rest of the current page. */
async function dailySweep(env: Env, tick: number, due: boolean, schedule: ReturnType<typeof shopTasks>) {
  if (!owns(env, "offers") && !owns(env, "rewards") && !owns(env, "structured-data")) {
    return
  }
  let connected: Promise<Set<string>> | undefined
  async function sync(shop: string) {
    // A retry may run after an uninstall. Resolve current access first.
    if (!(await accessToken(env, shop))) {
      return
    }
    let failed = false
    const recordFailure = () => {
      failed = true
    }
    if (!owns(env, "structured-data")) {
      return syncShop(env, shop)
    }
    await syncShop(env, shop).catch(recordFailure)
    await syncFacts(env, shop).catch(recordFailure)
    await refreshTimeZone(env, shop).catch(recordFailure)
    if (merchantClient(env)) {
      await startMerchantRefresh(env, shop).catch(recordFailure)
    }
    connected ??= searchConsoleShops(env).then((shops) => new Set(shops))
    if ((await connected).has(shop)) {
      await refreshSearchConsole(env, shop).catch(recordFailure)
    }
    if (failed) {
      throw new Error("Daily refresh incomplete")
    }
  }
  const scheduled = (shop: string) => schedule(shop, () => sync(shop))
  await sweepShops(env, "daily", tick, due, scheduled, async () => {
    if (!owns(env, "structured-data")) {
      return
    }
    await pruneChecks(env)
    await pruneImpressions(env)
  })
}

async function readEvents(env: Env, schedule: ReturnType<typeof shopTasks>) {
  const queue = sqsQueue(env)
  if (queue) {
    await readQueue(queue, (body, shop) => schedule(shop, () => receiveEvent(env, body)), syncTopics)
  }
}

async function syncShopDates(env: Env, shop: string) {
  const admin = await shopAdmin(env, shop)
  if (!admin) {
    return
  }
  const readStock = () => readGiftStock(env, shop)
  try {
    if (await syncFreeShippingDates(admin, Date.now(), readStock)) {
      await syncStorefrontRewards(admin, await fetchRewards(admin, readStock))
    }
  } finally {
    await syncGiftDates(admin, readStock)
  }
}

async function checkDeliverySetup(env: Env) {
  if (!(await deliverySecret(env))) {
    await connectDeliveryEvents(env)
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

/** Run independent tasks immediately. Wait for all of them even when one provider fails. */
async function scheduledWork({ cron, scheduledTime }: Controller, root: Env) {
  const tasks: Promise<void>[] = []
  const schedule = shopTasks()
  const now = new Date(scheduledTime)
  const minute = now.getUTCMinutes()
  const due = minute % 5 === 0
  const apps = registrations(root)
  // Read the shared queue once. Each message selects its own registration.
  if (cron === sweepCron) {
    tasks.push(runScheduled("delivery", () => connectDeliveryEvents(root)))
  } else if (cron !== dailyCron) {
    tasks.push(runScheduled("events", () => readEvents(root, schedule)))
    if (due) {
      tasks.push(runScheduled("delivery", () => checkDeliverySetup(root)))
    }
  }
  for (const env of apps) {
    if (cron === dailyCron) {
      tasks.push(dailySweep(env, scheduledTime, true, schedule))
      continue
    }
    // Leave the first tick of each sweep to the trigger that starts it.
    if (owns(env, "back-in-stock") && (cron === sweepCron || minute !== 7)) {
      tasks.push(
        sweepShops(env, "restock", scheduledTime, cron === sweepCron, (shop) =>
          schedule(shop, () => sweepRestock(env, shop, scheduledTime))
        )
      )
    }
    if (cron === sweepCron) {
      if (owns(env, "structured-data")) {
        tasks.push(
          runScheduled("checks", () => scheduleChecks(env)),
          runScheduled("google-setup", async () => {
            await expiredSelections(env, scheduledTime)
          })
        )
      }
      continue
    }
    if (owns(env, "blog-writer")) {
      if (due) {
        tasks.push(runScheduled("blog-search", () => dispatchMarkets(env, scheduledTime)))
      }
      tasks.push(runScheduled("blog-writer", () => dispatchBlog(env, scheduledTime)))
    }
    if (owns(env, "order-merge")) {
      tasks.push(runScheduled("order-merge", () => mergeTick(env, scheduledTime, schedule)))
    }
    if (owns(env, "structured-data")) {
      tasks.push(runScheduled("merchant-center", () => merchantTick(env, scheduledTime)))
    }
    if (owns(env, "back-in-stock")) {
      tasks.push(
        runScheduled("rounds", () => continueRounds(env, scheduledTime)),
        sweepShops(env, "signup", scheduledTime, minute % 15 === 1, (shop) =>
          schedule(shop, () => checkRestockShop(env, shop, scheduledTime))
        )
      )
    }
    if (owns(env, "rewards")) {
      tasks.push(sweepShops(env, "dates", scheduledTime, due, (shop) => schedule(shop, () => syncShopDates(env, shop))))
    }
    if (now.getUTCHours() !== 9 || minute !== 17) {
      tasks.push(dailySweep(env, scheduledTime, false, schedule))
    }
  }
  const results = await Promise.allSettled(tasks)
  if (results.some((task) => task.status === "rejected")) {
    throw new Error("A scheduled task failed")
  }
}

/** A queue message as the Worker gets it. */
type QueueMessage = { body: unknown; attempts?: number; ack(): void; retry(): void }

const isCheckMessage = (body: unknown): body is CheckMessage =>
  typeof body === "object" &&
  body !== null &&
  typeof Reflect.get(body, "shop") === "string" &&
  typeof Reflect.get(body, "checkId") === "number"

/** Carries each structured data check on by a few pages. A message that fails comes back, up to the retry limit. */
export async function checkQueue(batch: { messages: readonly QueueMessage[] }, env: Env) {
  for (const message of batch.messages) {
    if (isArchiveMessage(message.body) || isBlogMessage(message.body)) {
      try {
        if (isArchiveMessage(message.body)) {
          await consumeArchive(forFeature(env, "blog-writer"), message.body)
        } else {
          await consumeBlog(forFeature(env, "blog-writer"), message.body)
        }
        message.ack()
      } catch {
        message.retry()
      }
      continue
    }
    if (!isCheckMessage(message.body)) {
      message.ack()
      continue
    }
    try {
      await continueCheck(forFeature(env, "structured-data"), message.body, (message.attempts ?? 1) > 1)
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
