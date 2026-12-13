// What shoppers reach through the app proxy, at /apps/merchant-kit on each shop's storefront: asking for a
// back-in-stock alert, unsubscribing from them, and the collections of the products in the cart, which the Rewards bar
// counts gifts with. Shopify signs each request, which names the shop. See docs/back-in-stock.md and
// docs/rewards-storefront.md.
import { addRestockRequest, NotConnectedError, RequestError, unsubscribe } from "./restock"
import { type Env, proxyShop } from "./shopify"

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
    await addRestockRequest(env, shop, { variantId: body.variant_id ?? body.variantId, email: body.email })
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
 * A page in the shop's own theme: Shopify renders a Liquid answer from the app proxy inside the theme's layout. The
 * content is the app's, so it's plain markup that takes the theme's styles.
 */
const themePage = (title: string, body: string, status = 200) =>
  new Response(
    `<div style="max-width: 36rem; margin: 4rem auto; padding: 0 1.5rem; text-align: center;">
  <h1>${title}</h1>
  ${body}
</div>`,
    { status, headers: { "content-type": "application/liquid" } }
  )

const unsubscribePages = {
  confirm: () =>
    themePage(
      "Unsubscribe from back-in-stock emails?",
      `<p>You won’t hear from {{ shop.name }} when items you asked about are back.</p>
  <form method="post"><button type="submit" class="button">Unsubscribe</button></form>`
    ),
  done: () =>
    themePage("You’re unsubscribed", "<p>You won’t get any more back-in-stock emails from {{ shop.name }}.</p>"),
  broken: () =>
    themePage(
      "This link doesn’t work",
      "<p>Use the unsubscribe link in your latest email from {{ shop.name }}.</p>",
      404
    )
}

/**
 * Unsubscribing from a link in an alert. Opening the link asks first, so a mail scanner that follows links doesn't
 * unsubscribe anyone; the button posts back. A mail app's one-click unsubscribe posts straight away.
 */
async function unsubscribeRequest(request: Request, env: Env, shop: string, url: URL) {
  const id = Number(url.searchParams.get("request"))
  const token = url.searchParams.get("token") ?? ""
  if (request.method === "GET") {
    return unsubscribePages.confirm()
  }
  const done = await unsubscribe(env, shop, id, token)
  return done ? unsubscribePages.done() : unsubscribePages.broken()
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
