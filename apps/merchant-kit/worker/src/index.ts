// Merchant Kit's server. It serves the embedded admin and answers its calls, takes shoppers' back-in-stock requests
// through the app proxy and emails them when stock comes back, and keeps the storefront copy in step when offers
// change outside the app, such as an offer deleted or paused on Shopify's Discounts list. Shopify reports each change
// as an event, which waits in an SQS queue the Worker reads each minute, and the Worker rebuilds the copy with the
// app's own code. Once a day it rebuilds every connected shop's copy, and once an hour it sends any alerts left
// waiting. See docs/sync-worker.md and docs/events.md.
import { syncStorefrontOffers } from "../../shared/storefrontOffers"
import { handleApi } from "./api"
import { type ShopifyEvent, shopifyEvent } from "./events"
import { readQueue, sqsQueue } from "./queue"
import { forgetCustomer, forgetShopRestock, hasWaitingFor, sendRestockAlerts, sweepRestock } from "./restock"
import { removeSendingDomain } from "./sender"
import { connectedShops, connectShop, type Env, forgetShop, idTokenShop, shopAdmin, shopDomain } from "./shopify"
import { handleStorefront } from "./storefront"
import { forgetShopTemplates } from "./templates"

export type { Env } from "./shopify"

/** The admin's UI extensions call the Worker from Shopify's extension host. */
const corsHeaders = {
  "access-control-allow-origin": "https://extensions.shopifycdn.com",
  "access-control-allow-methods": "POST",
  "access-control-allow-headers": "authorization",
  "access-control-max-age": "86400"
}

/** Rebuilds a shop's storefront copy. A shop that never connected has no token, so it's left alone. */
async function syncShop(env: Env, shop: string) {
  const admin = await shopAdmin(env, shop)
  if (admin) {
    await syncStorefrontOffers(admin)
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

const syncTopics = new Set(["discounts/create", "discounts/update", "discounts/delete"])

/** What the Worker can hand work that outlasts the scheduled event. */
type Context = { waitUntil(promise: Promise<unknown>): void }

/** Erases everything the app holds for a shop: its sending domain, in Resend too, its email and its tokens. */
async function eraseShop(env: Env, shop: string) {
  await removeSendingDomain(env, shop)
  await forgetShopRestock(env, shop)
  await forgetShopTemplates(env, shop)
  await forgetShop(env, shop)
}

/** The fields of an event's payload, or of a value in it, or none when it isn't an object. */
const fields = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null ? Object.fromEntries(Object.entries(value)) : {}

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
 * A discount change rebuilds the shop's copy, and a stock change sends the alerts it makes due. Uninstalling drops
 * the shop's tokens. Of Shopify's privacy requests, a customer's redaction drops their back-in-stock requests, and the
 * shop's redaction, two days after it uninstalls, erases all it had. A customer's data request needs only an answer:
 * staff find what the app holds for an address on the Back in stock page.
 */
async function handleEvent(env: Env, { topic, shop, payload }: ShopifyEvent) {
  if (topic === "app/uninstalled") {
    await forgetShop(env, shop)
  } else if (topic === "shop/redact") {
    await eraseShop(env, shop)
  } else if (topic === "customers/redact") {
    const { email } = fields(fields(payload).customer)
    if (typeof email === "string") {
      await forgetCustomer(env, shop, email)
    }
  } else if (topic === "inventory_levels/update") {
    await stockChanged(env, shop, fields(payload))
  } else if (syncTopics.has(topic)) {
    await syncShop(env, shop)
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
 * The embedded admin's files. A page loads only inside the admin of the shop it's for: Shopify requires every HTML
 * response to name the shop and the admin in `frame-ancestors`. Any other path gets the app's one HTML page, which
 * picks the page by its path.
 */
async function adminFile(request: Request, env: Env) {
  const response = await env.ASSETS.fetch(request)
  if (!response.headers.get("content-type")?.startsWith("text/html")) {
    return response
  }
  const shop = new URL(request.url).searchParams.get("shop") ?? ""
  const ancestors = shopDomain.test(shop) ? `https://${shop} https://admin.shopify.com` : "https://admin.shopify.com"
  const page = new Response(response.body, response)
  page.headers.set("content-security-policy", `frame-ancestors ${ancestors};`)
  return page
}

export async function handle(request: Request, env: Env): Promise<Response> {
  const { pathname } = new URL(request.url)
  if (pathname.startsWith("/api/")) {
    return handleApi(request, env, pathname.slice("/api".length))
  }
  if (pathname.startsWith("/proxy/")) {
    return handleStorefront(request, env, pathname.slice("/proxy".length))
  }
  if (pathname === "/connect" && request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders })
  }
  if (pathname === "/connect" && request.method === "POST") {
    return connect(request, env)
  }
  if (request.method === "GET" || request.method === "HEAD") {
    return adminFile(request, env)
  }
  return new Response(null, { status: 404 })
}

/**
 * Rebuilds every connected shop's copy, which also renews each shop's tokens, so a shop that goes 90 days without a
 * discount change or an admin visit keeps its refresh token.
 */
async function syncEveryShop(env: Env) {
  for (const shop of await connectedShops(env)) {
    await syncShop(env, shop).catch((error: unknown) => console.error(`The daily sync for ${shop} failed`, error))
  }
}

/** Reads the events waiting in the queue, once it's set up. */
async function readEvents(env: Env) {
  const queue = sqsQueue(env)
  if (queue) {
    await readQueue(queue, (body) => receiveEvent(env, body))
  }
}

/** The schedules in `triggers` in wrangler.jsonc that aren't the hourly alert sweep: reading the queue, and the daily rebuild. */
export const everyMinute = "* * * * *"
const dailySync = "17 9 * * *"

function scheduledJob(cron: string, env: Env) {
  if (cron === everyMinute) {
    return readEvents(env)
  }
  return cron === dailySync ? syncEveryShop(env) : sweepRestock(env)
}

export default {
  fetch: handle,
  scheduled: (controller: { cron: string }, env: Env, context: Context) =>
    context.waitUntil(scheduledJob(controller.cron, env))
}
