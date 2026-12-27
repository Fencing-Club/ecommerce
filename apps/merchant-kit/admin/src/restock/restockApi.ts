// The Back in stock page's calls: the Worker's requests, counts and settings, and Shopify's own word on each item.
// See docs/back-in-stock.md.
import { request } from "../../../shared/adminApi"
import { type Inventory, inventoryLevels } from "../../../shared/restockInventory"
import type { RestockSettings, Level } from "../../../shared/restockSettings"
import type { AdminApi } from "../adminApi"
import { callWorker, sendJson, workerJson } from "../workerApi"

export type RequestStatus = "waiting" | "sending" | "sent" | "failed" | "held"

export type Demand = {
  byCountry?: Record<string, number>
  recent?: number
  productId: string
  variantId: string
  waiting: number
  since: string
}

export type Overview = {
  settings: RestockSettings
  counts: Record<RequestStatus, number>
  /** The variants the most shoppers wait for. */
  variants: Demand[]
  stats?: {
    held?: { source: string | null; count: number }[]
    requests: number
    variants: number
    countries?: string[]
  }
}

export type RestockRequest = {
  id: number
  productId: string
  variantId: string
  email: string
  status: RequestStatus
  requestedAt: string
  sentAt: string | null
  country: string
  source: string | null
  reviewed: boolean
  attemptedAt: string | null
  failure: string | null
}

export type RequestFilter = {
  view?: string
  variants?: string[]
  status?: RequestStatus
  email?: string
  country?: string
  variantId?: string
}

export type SendResult = {
  sent: number
  failed: number
  held?: "uncertain" | "unknown" | "changed" | "disabled" | "not-connected"
}

/** A variant as Shopify has it now. */
export type Item = {
  id: string
  sku: string
  productId: string
  url: string | null
  levels: Level[]
  published: boolean
  productTitle: string
  variantTitle: string
  imageUrl: string | null
  /** Units for sale online, or null when its stock isn't tracked. */
  stock: number | null
  templateSuffix?: string | null
  continueSelling?: boolean
}

export const loadOverview = (api: AdminApi, query?: URLSearchParams) =>
  workerJson<Overview>(api, "/api/restock" + (query?.size ? "?" + query : ""))

export const saveRestockSettings = (api: AdminApi, settings: RestockSettings) =>
  workerJson<RestockSettings>(api, "/api/restock/settings", sendJson("PUT", settings))

export function action<T = unknown>(api: AdminApi, name: string, data: unknown) {
  return workerJson<T>(api, "/api/restock/" + name, sendJson("POST", data))
}

/** A page of requests, newest first, from before the request `before` when given. */
export function loadRequests(api: AdminApi, filter: RequestFilter, before?: number) {
  const query = new URLSearchParams()
  for (const id of filter.variants ?? []) {
    query.append("variant", id)
  }
  if (filter.view) {
    query.set("view", filter.view)
  }
  if (filter.variantId) {
    query.set("variantId", filter.variantId)
  }
  if (filter.country) {
    query.set("country", filter.country)
  }
  if (filter.status) {
    query.set("status", filter.status)
  }
  if (filter.email) {
    query.set("email", filter.email)
  }
  if (before) {
    query.set("before", String(before))
  }
  return workerJson<{ requests: RestockRequest[]; more: boolean }>(api, `/api/restock/requests?${query}`)
}

export async function deleteRequest(api: AdminApi, id: number) {
  await callWorker(api, `/api/restock/requests/${id}`, { method: "DELETE" })
}

/** Every request as a CSV file, with the name the Worker gives it. */
export async function exportRequests(api: AdminApi) {
  const response = await callWorker(api, "/api/restock/requests.csv")
  const name = /filename="([^"]+)"/.exec(response.headers.get("content-disposition") ?? "")?.[1] ?? "back-in-stock.csv"
  return { name, file: await response.blob() }
}

const itemsQuery = `#graphql
  query RestockItems($ids: [ID!]!, $locations: Boolean!) {
    nodes(ids: $ids) {
      ... on ProductVariant {
        id
        title
        sku
        sellableOnlineQuantity inventoryPolicy
        inventoryItem {
          id inventoryLevels(first:20) @include(if:$locations){pageInfo{hasNextPage endCursor} nodes{location{id name fulfillsOnlineOrders} quantities(names:["available"]){quantity}}}
          tracked
        }
        media(first: 1) {
          nodes {
            preview {
              image {
                url
              }
            }
          }
        }
        product {
          id status templateSuffix publishedAt onlineStoreUrl onlineStorePreviewUrl
          title
          featuredMedia {
            preview {
              image {
                url
              }
            }
          }
        }
      }
    }
  }
`

type ImageNode = { preview: { image: { url: string } | null } | null } | null

type VariantNode = {
  id: string
  title: string
  inventoryPolicy: string
  sellableOnlineQuantity: number
  sku: string | null
  inventoryItem: Inventory
  media: { nodes: ImageNode[] }
  product: {
    id: string
    templateSuffix: string | null
    status: string
    publishedAt: string | null
    onlineStoreUrl: string | null
    onlineStorePreviewUrl: string | null
    title: string
    featuredMedia: ImageNode
  }
}

/** How many variants one Admin API call asks for. */
const idsPerCall = 10

/** Each variant as Shopify has it now, by ID. A variant deleted since a shopper asked for it is left out. */
export async function fetchItems(api: AdminApi, ids: readonly string[], locations = false) {
  const items = new Map<string, Item>()
  const unique = [...new Set(ids)]
  for (let start = 0; start < unique.length; start += idsPerCall) {
    const { nodes } = await request<{ nodes: (VariantNode | Record<string, never> | null)[] }>(api.query, itemsQuery, {
      ids: unique.slice(start, start + idsPerCall),
      locations
    })
    for (const node of nodes) {
      if (node && "id" in node) {
        items.set(node.id, {
          id: node.id,
          templateSuffix: node.product.templateSuffix,
          continueSelling: node.inventoryPolicy !== "DENY",
          sku: node.sku ?? "",
          productId: node.product.id,
          url: node.product.onlineStoreUrl ?? node.product.onlineStorePreviewUrl,
          levels: await inventoryLevels(api.query, node.inventoryItem),
          published: node.product.status === "ACTIVE" && !!node.product.publishedAt,
          productTitle: node.product.title,
          variantTitle: node.title,
          imageUrl: node.media.nodes[0]?.preview?.image?.url ?? node.product.featuredMedia?.preview?.image?.url ?? null,
          stock: node.inventoryItem.tracked ? node.sellableOnlineQuantity : null
        })
      }
    }
  }
  return items
}
