// Merchant Kit's server. It serves the embedded admin, and keeps the storefront copy in step when offers and rewards
// change outside the app, such as an offer paused on Shopify's Discounts list or the free shipping rate edited in the
// shipping settings: Shopify reports each discount and shipping profile change by webhook, and the Worker rebuilds the
// copy with the app's own code. It also adds the custom gifts a shopper chose to each new order, once a day rebuilds
// every connected shop's copy and refreshes its store facts from Shopify's shipping settings, and every five minutes
// turns free shipping's rates on or off at its dates. See docs/sync-worker.md and docs/app-home.md.
import { type AdminQuery, adminApiVersion } from "../../shared/adminApi"
import { syncFreeShippingDates, syncStorefrontRewards } from "../../shared/rewardsAdmin"
import { syncStoreFacts } from "../../shared/storeFactsSync"
import { syncStorefrontOffers } from "../../shared/storefrontOffers"
import { addCustomGiftsToOrder } from "./orderGifts"
import {
  accessToken,
  connectedShops,
  connectShop,
  type Env,
  forgetShop,
  idTokenShop,
  isSignedWebhook,
  shopDomain
} from "./shopify"
import { checkStorefront } from "./storefront"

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

/** A shop's Admin API, or null for a shop that never connected and so has no token. */
async function shopQuery(env: Env, shop: string) {
  const token = await accessToken(env, shop)
  return token ? adminQuery(shop, token) : null
}

/**
 * Rebuilds a shop's storefront copy: its offers and its rewards. Each is rebuilt even when the other fails, and then
 * the first failure is thrown.
 */
async function syncShop(env: Env, shop: string) {
  const query = await shopQuery(env, shop)
  if (!query) {
    return
  }
  const results = await Promise.allSettled([syncStorefrontOffers(query), syncStorefrontRewards(query)])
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

/** The Structured data page, served from the Worker's own address, checks the live storefront of its shop. */
async function storefrontCheck(request: Request, env: Env) {
  const idToken = request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1]
  const shop = idToken ? await idTokenShop(idToken, env) : null
  if (!shop) {
    return new Response(null, { status: 401 })
  }
  return Response.json(await checkStorefront(shop))
}

/** Adds the custom gifts a new order's shopper chose to it. A shop that never connected has no token, so it's left alone. */
async function addOrderGifts(env: Env, shop: string, body: ArrayBuffer) {
  const order: unknown = JSON.parse(new TextDecoder().decode(body))
  const orderId =
    typeof order === "object" && order !== null && "admin_graphql_api_id" in order ? order.admin_graphql_api_id : null
  if (typeof orderId !== "string") {
    throw new Error("The order webhook named no order")
  }
  const token = await accessToken(env, shop)
  if (token) {
    await addCustomGiftsToOrder(adminQuery(shop, token), orderId)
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

/** Uninstalling the app, and Shopify's privacy request to erase the shop's data, drop its tokens. */
const forgetTopics = new Set(["app/uninstalled", "shop/redact"])

/**
 * A discount or shipping profile change rebuilds the shop's copy, a new order gets its custom gifts, and uninstalling
 * or erasing the shop drops its tokens. The app keeps no customer data, so the customer privacy requests need only an
 * answer. A failure answers 500, so Shopify sends the webhook again.
 */
async function webhook(request: Request, env: Env) {
  const body = await request.arrayBuffer()
  if (!(await isSignedWebhook(body, request.headers.get("x-shopify-hmac-sha256"), env.SHOPIFY_CLIENT_SECRET))) {
    return new Response(null, { status: 401 })
  }
  const shop = request.headers.get("x-shopify-shop-domain") ?? ""
  const topic = request.headers.get("x-shopify-topic") ?? ""
  if (!shopDomain.test(shop)) {
    return new Response(null, { status: 400 })
  }
  try {
    if (forgetTopics.has(topic)) {
      await forgetShop(env, shop)
    } else if (syncTopics.has(topic)) {
      await syncShop(env, shop)
    } else if (topic === "orders/create") {
      await addOrderGifts(env, shop, body)
    }
  } catch (error) {
    console.error(`The ${topic} webhook for ${shop} failed`, error)
    return new Response(null, { status: 500 })
  }
  return new Response(null, { status: 200 })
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
  if (pathname === "/connect" && request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders })
  }
  if (pathname === "/connect" && request.method === "POST") {
    return connect(request, env)
  }
  if (pathname === "/api/storefront-check" && request.method === "POST") {
    return storefrontCheck(request, env)
  }
  if (pathname === "/webhooks" && request.method === "POST") {
    return webhook(request, env)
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
 * Rebuilds every connected shop's copy and refreshes its store facts, which also renews each shop's tokens, so a shop
 * that goes 90 days without a discount change or an admin visit keeps its refresh token.
 */
async function syncEveryShop(env: Env) {
  for (const shop of await connectedShops(env)) {
    await syncShop(env, shop).catch((error: unknown) => console.error(`The daily sync for ${shop} failed`, error))
    await syncFacts(env, shop).catch((error: unknown) => console.error(`The store facts for ${shop} failed`, error))
  }
}

/**
 * Turns each connected shop's free shipping rates on when its dates start and off when they end, and rebuilds the copy
 * when it changed one. A shop's rates change at most five minutes late.
 */
async function syncEveryShopDates(env: Env) {
  for (const shop of await connectedShops(env)) {
    try {
      const query = await shopQuery(env, shop)
      if (query && (await syncFreeShippingDates(query))) {
        await syncStorefrontRewards(query)
      }
    } catch (error) {
      console.error(`The free shipping dates for ${shop} failed`, error)
    }
  }
}

/** The daily rebuild's schedule in wrangler.jsonc. Any other schedule is the five-minute dates check. */
export const dailyCron = "17 9 * * *"

export default {
  fetch: handle,
  scheduled: (controller: { cron: string }, env: Env, context: { waitUntil(promise: Promise<unknown>): void }) =>
    context.waitUntil(controller.cron === dailyCron ? syncEveryShop(env) : syncEveryShopDates(env))
}
