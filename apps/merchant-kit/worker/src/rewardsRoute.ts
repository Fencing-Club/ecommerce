import { isResultPeriod } from "../../shared/rewardsResults"
import { parseStockChanges, readGiftStock, replaceGiftStock } from "./giftStock"
import { rewardResults } from "./rewardResults"
import { adminQuery, type Env } from "./shopify"
import { exchangeStaffToken } from "./staffSession"

type Caller = { shop: string; idToken: string }
const problem = (error: string, status: number) => Response.json({ error }, { status })

/** The shop comes from the verified session. The online token gives the current staff member's scopes. */
async function staffAccess(env: Env, { shop, idToken }: Caller) {
  const session = await exchangeStaffToken(env, { shop, idToken })
  if (session.status === "unavailable") {
    throw new Error("Rewards access check failed")
  }
  if (session.status !== "ok" || !session.scopes) {
    return null
  }
  return { query: adminQuery(shop, session.token), scopes: session.scopes }
}

export async function rewardsRoute(request: Request, env: Env, caller: Caller, section: string) {
  const { shop } = caller
  const results = section === "results"
  const write = section === "stock" && request.method === "PUT"
  if ((!results && section !== "stock") || (!write && request.method !== "GET")) {
    return new Response(null, { status: 404 })
  }
  const days = Number(new URL(request.url).searchParams.get("days") ?? 30)
  if (!isResultPeriod(days)) {
    return problem("invalid-period", 400)
  }
  const access = await staffAccess(env, caller)
  if (!access) {
    return problem("denied", 403)
  }
  const { scopes, query } = access
  if (results) {
    if (!scopes.has("read_orders") && !scopes.has("write_orders")) {
      return problem("denied", 403)
    }
    return Response.json(await rewardResults(env, shop, days, scopes.has("read_reports") ? query : null))
  }
  if (!scopes.has("write_discounts") && (write || !scopes.has("read_discounts"))) {
    return problem("denied", 403)
  }
  if (!write) {
    return Response.json({ stock: Object.fromEntries(await readGiftStock(env, shop)) })
  }
  if (Number(request.headers.get("content-length")) > 65536) {
    return problem("invalid-stock", 413)
  }
  const input: unknown = await request.json().catch(() => null)
  if (!input || typeof input !== "object" || !("stock" in input) || !("expected" in input)) {
    return problem("invalid-stock", 400)
  }
  const changes = parseStockChanges(input.stock)
  const expected = parseStockChanges(input.expected)
  if (!changes || !expected) {
    return problem("invalid-stock", 400)
  }
  if (!(await replaceGiftStock(env, shop, changes, expected))) {
    return problem("stock-changed", 409)
  }
  return new Response(null, { status: 204 })
}
