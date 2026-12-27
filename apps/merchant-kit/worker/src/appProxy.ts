import { emailIdentity } from "./emailIdentity"
// What shoppers reach through the app proxy, at /apps/merchant-kit on each shop's storefront: asking for a
// back-in-stock alert, unsubscribing from them, and the collections of the products in the cart, which the Rewards bar
// counts gifts with. Shopify signs each request, which names the shop. See docs/back-in-stock.md and
// docs/rewards-storefront.md.
import { addRestockRequest, RequestError, unsubscribe } from "./restock"
import { testSignup } from "./restockChecks"
import { type Env, NotConnectedError, proxyShop } from "./shopify"
import { unsubscribePage } from "./unsubscribe"

/** A request's fields, from the form the theme posts as JSON or as a plain form. */
async function fields(request: Request): Promise<Record<string, unknown>> {
  const type = request.headers.get("content-type") ?? ""
  if (type.startsWith("application/json")) {
    const body: unknown = await request.json().catch(() => null)
    return typeof body === "object" && body !== null ? Object.fromEntries(Object.entries(body)) : {}
  }
  return Object.fromEntries((await request.formData().catch(() => new FormData())).entries())
}

/** Takes a shopper's alert request. The answer says what went wrong in a word the form turns into the shopper's words. */
async function requestAlert(request: Request, env: Env, shop: string) {
  const body = await fields(request)
  try {
    if ("test" in body || "stage" in body || body.email === "signup-test@example.invalid") {
      return Response.json(await testSignup(env, shop, body, new URL(request.url).searchParams.get("path_prefix")))
    }
    await addRestockRequest(env, shop, {
      productId: body.product_id,
      variantId: body.variant_id ?? body.variantId,
      email: body.email,
      country: body.country,
      host: body.host,
      root: body.root,
      locale: body.locale,
      proxy: new URL(request.url).searchParams.get("path_prefix")
    })
    return Response.json({ ok: true })
  } catch (error) {
    if (error instanceof RequestError) {
      return Response.json({ error: error.problem }, { status: error.problem === "too-many" ? 429 : 400 })
    }
    if (error instanceof NotConnectedError) {
      return Response.json({ error: "unavailable" }, { status: 503 })
    }
    throw error
  }
}

/**
 * Unsubscribing from a link in an alert. Opening the link asks first, so a mail scanner that follows links doesn't
 * unsubscribe anyone; the button posts back. A mail app's one-click unsubscribe posts straight away.
 */
async function unsubscribeRequest(request: Request, env: Env, shop: string, url: URL) {
  const id = Number(url.searchParams.get("request"))
  const token = url.searchParams.get("token") ?? ""
  const identity = await emailIdentity(env, shop).catch(() => ({}))
  try {
    const valid = await unsubscribe(env, shop, id, token, request.method === "POST")
    return unsubscribePage(
      (() => {
        if (valid) {
          if (request.method === "GET") {
            return "confirm"
          }
          return "done"
        }
        return "broken"
      })(),
      identity
    )
  } catch {
    return unsubscribePage("retry", identity)
  }
}

/**
 * The collections of each product in the shopper's cart, as JSON keyed by product ID, for a Rewards bar that counts
 * only some collections toward gifts and has a product it didn't know when the page was drawn. Shopify renders the
 * Liquid with the shopper's own cart, so the answer is the same template for every shop.
 */
const cartCollections = () =>
  new Response(
    `{% layout none %}{ {%- for item in cart.items -%}{%- unless forloop.first -%},{%- endunless -%}"{{ item.product_id }}": {{ item.product.collections | map: 'id' | json }}{%- endfor -%} }`,
    { headers: { "content-type": "application/liquid" } }
  )

export async function handleAppProxy(request: Request, env: Env, path: string) {
  const url = new URL(request.url)
  const shop = await proxyShop(url, env.SHOPIFY_CLIENT_SECRET)
  if (!shop) {
    return new Response(null, { status: 401 })
  }
  if (path === "/restock" && request.method === "POST") {
    return requestAlert(request, env, shop)
  }
  if (path === "/unsubscribe" && (request.method === "GET" || request.method === "POST")) {
    return unsubscribeRequest(request, env, shop, url)
  }
  if (path === "/rewards-cart" && request.method === "GET") {
    return cartCollections()
  }
  return new Response(null, { status: 404 })
}
