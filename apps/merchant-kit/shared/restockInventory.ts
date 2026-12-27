import { type AdminQuery, request } from "./adminApi"
import type { Level } from "./restockSettings"

type Page = { nodes: Level[]; pageInfo?: { hasNextPage: boolean; endCursor: string | null } }
export type Inventory = { id?: string; tracked: boolean; inventoryLevels?: Page }

const levelsQuery = `#graphql
  query RestockLevels($id: ID!, $after: String!) {
    inventoryItem(id: $id) {
      inventoryLevels(first: 100, after: $after) {
        pageInfo { hasNextPage endCursor }
        nodes { location { id name fulfillsOnlineOrders } quantities(names:["available"]) { quantity } }
      }
    }
  }
`

/** Admin previews and the sender must see the same locations, even in a large shop. */
export async function inventoryLevels(query: AdminQuery, item: Inventory) {
  const levels = item.inventoryLevels?.nodes.slice() ?? []
  let page = item.inventoryLevels?.pageInfo
  const cursors = new Set<string>()
  while (page?.hasNextPage) {
    const after = page.endCursor
    if (!item.id || !after || cursors.has(after)) {
      throw new Error("Incomplete inventory levels")
    }
    cursors.add(after)
    const { inventoryItem } = await request<{ inventoryItem: { inventoryLevels: Page } | null }>(query, levelsQuery, {
      id: item.id,
      after
    })
    if (!inventoryItem) {
      throw new Error("Inventory item no longer exists")
    }
    levels.push(...inventoryItem.inventoryLevels.nodes)
    page = inventoryItem.inventoryLevels.pageInfo
  }
  return levels
}
