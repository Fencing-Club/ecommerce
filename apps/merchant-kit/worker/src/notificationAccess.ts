import type { Env } from "./shopify"
import { exchangeStaffToken } from "./staffSession"

/** An offline shop token cannot establish the current staff member's permission to handle customer addresses. */
export async function notificationAccess(env: Env, caller: { shop: string; idToken: string }) {
  const session = await exchangeStaffToken(env, caller)
  if (session.status !== "ok" || !session.user || !session.scopes) {
    return null
  }
  const {
    scopes,
    user: { owner }
  } = session
  const products = scopes.has("read_products") || scopes.has("write_products")
  const inventory = scopes.has("read_inventory") || scopes.has("write_inventory")
  const orders = scopes.has("read_orders") || scopes.has("write_orders")
  return {
    owner,
    products,
    inventory,
    orders,
    locations: scopes.has("read_locations") || scopes.has("write_locations"),
    manage: owner || scopes.has("write_orders")
  }
}
