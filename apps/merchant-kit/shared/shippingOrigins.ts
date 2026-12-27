import { type AdminQuery, request } from "./adminApi"
import { nextShippingPage } from "./rewardsShipping"
import { shipDatesHandle } from "./vacationState"

type Rules = {
  pageInfo: { hasNextPage: boolean }
  nodes: { enabled: boolean; functionId: string }[]
}
type Functions = { nodes: { id: string; handle: string }[] }

/** The vacation delivery function only renames methods. Other functions can hide them. */
export function keepsDeliveryOptions(rules?: Rules, functions?: Functions) {
  const rename = functions?.nodes.find((f) => f.handle === shipDatesHandle)?.id
  return (
    rules?.pageInfo.hasNextPage === false &&
    rules.nodes.every((rule) => rule.enabled === false || Boolean(rename && rename === rule.functionId))
  )
}

type Connection<T> = { nodes: T[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } }
type Location = {
  id: string
  isActive: boolean
  fulfillsOnlineOrders: boolean
  inventoryLevels: { nodes: { id: string }[] }
}
const locations = `#graphql
query StoreFactsOrigins($after:String,$checkRules:Boolean!){
 shopifyFunctions(first:50) @include(if:$checkRules){nodes{id handle}}
 deliveryCustomizations(first:100) @include(if:$checkRules){pageInfo{hasNextPage} nodes{functionId enabled}}
 locations(first:50,after:$after,includeLegacy:true){pageInfo{hasNextPage endCursor}
 nodes{id isActive fulfillsOnlineOrders inventoryLevels(first:1){nodes{id}}}}
}
`

/** Legacy fulfillment services count too. A location with no inventory levels cannot dispatch an item. */
export async function activeOrigins(query: AdminQuery, options?: { checkRules: boolean }) {
  const result = new Set<string>()
  const ids = new Set<string>()
  const seen = new Set<string>()
  let after: string | null = null
  do {
    const checkRules = options?.checkRules === true && after === null
    const page: { locations: Connection<Location>; shopifyFunctions?: Functions; deliveryCustomizations?: Rules } =
      await request(query, locations, { after, checkRules })
    if (checkRules && !keepsDeliveryOptions(page.deliveryCustomizations, page.shopifyFunctions)) {
      return result
    }
    for (const location of page.locations.nodes) {
      if (
        !(
          location.id &&
          !ids.has(location.id) &&
          typeof location.isActive === "boolean" &&
          typeof location.fulfillsOnlineOrders === "boolean" &&
          Array.isArray(location.inventoryLevels.nodes)
        )
      ) {
        throw new Error("Incomplete Shopify location")
      }
      ids.add(location.id)
      if (location.isActive && location.fulfillsOnlineOrders && location.inventoryLevels.nodes.length) {
        result.add(location.id)
      }
    }
    after = nextShippingPage(page.locations.pageInfo, seen)
  } while (after)
  return result
}

export function coversOrigins(origins: ReadonlySet<string>, covered?: Connection<{ id: string }>) {
  if (!origins.size || covered?.pageInfo.hasNextPage !== false) {
    return false
  }
  const ids = new Set(covered.nodes.map((n) => n.id))
  return ids.size === covered.nodes.length && !ids.has("") && [...origins].every((id) => ids.has(id))
}
