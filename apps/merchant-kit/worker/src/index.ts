// The sync Worker keeps the storefront copy in step when offers change outside the app, such as an offer deleted or
// paused on Shopify's Discounts list. Shopify reports each discount change as an event, which waits in an SQS queue
// the Worker reads each minute, and the Worker rebuilds the copy with the app's own code. It also rebuilds every
// connected shop's copy once a day. See docs/sync-worker.md and docs/events.md.
import type { AdminQuery } from "../../shared/adminApi"
import { syncStorefrontOffers } from "../../shared/storefrontOffers"
import { type ShopifyEvent, shopifyEvent } from "./events"
import { readQueue, sqsQueue } from "./queue"
import { accessToken, adminApiVersion, connectedShops, connectShop, type Env, forgetShop, idTokenShop } from "./shopify"

export type { Env } from "./shopify"

/** The admin's UI extensions call the Worker from Shopify's extension host. */
const corsHeaders = {
  "access-control-allow-origin": "https://extensions.shopifycdn.com",
  "access-control-allow-methods": "POST",
  "access-control-allow-headers": "authorization",
  "access-control-max-age": "86400"
}

/** Admin API calls with the shop's offline token, in the shape the app's shared code takes. */
const adminQuery =
  (shop: string, token: string): AdminQuery =>
  async (query, options) => {
    const response = await fetch(`https://${shop}/admin/api/${adminApiVersion}/graphql.json`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-shopify-access-token": token },
      body: JSON.stringify({ query, variables: options?.variables })
    })
    if (!response.ok) {
      throw new Error(`The Admin API answered ${response.status} for ${shop}`)
    }
    return response.json()
  }

/** Rebuilds a shop's storefront copy. A shop that never connected has no token, so it's left alone. */
async function syncShop(env: Env, shop: string) {
  const token = await accessToken(env, shop)
  if (token) {
    await syncStorefrontOffers(adminQuery(shop, token))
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

/** Uninstalling the app, and Shopify's privacy request to erase the shop's data, drop its tokens. */
const forgetTopics = new Set(["app/uninstalled", "shop/redact"])

/**
 * A discount change rebuilds the shop's copy, and uninstalling or erasing the shop drops its tokens. The app keeps no
 * customer data, so the customer privacy requests need nothing. A failed rebuild throws, so the event stays queued.
 */
async function handleEvent(env: Env, event: ShopifyEvent) {
  if (forgetTopics.has(event.topic)) {
    await forgetShop(env, event.shop)
  } else if (syncTopics.has(event.topic)) {
    await syncShop(env, event.shop)
  }
}

/** Handles one queue message. One that isn't a Shopify event is logged and dropped, as trying it again can't help. */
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

export async function handle(request: Request, env: Env): Promise<Response> {
  const { pathname } = new URL(request.url)
  if (pathname === "/connect" && request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders })
  }
  if (pathname === "/connect" && request.method === "POST") {
    return connect(request, env)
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

/** The cron that reads the queue each minute; the other is the daily run. */
export const everyMinute = "* * * * *"

export default {
  fetch: handle,
  scheduled: (controller: { cron: string }, env: Env, context: { waitUntil(promise: Promise<unknown>): void }) =>
    context.waitUntil(controller.cron === everyMinute ? readEvents(env) : syncEveryShop(env))
}
