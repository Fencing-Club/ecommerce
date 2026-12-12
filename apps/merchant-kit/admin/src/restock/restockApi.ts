// The Back in stock page's calls: the Worker's requests, counts and settings, and Shopify's own word on each item.
// See docs/back-in-stock.md.
import { request } from "../../../shared/adminApi"
import type { RestockSettings } from "../../../shared/restockSettings"
import type { AdminApi } from "../adminApi"
import { callWorker, sendJson, workerJson } from "../workerApi"

export type RequestStatus = "waiting" | "sending" | "sent" | "failed"

export type Demand = { productId: string; variantId: string; waiting: number; since: string }

export type Overview = {
  settings: RestockSettings
  /** The shop's sending domain, or null without one. */
  sender: { domain: string; verified: boolean } | null
  counts: Record<RequestStatus, number>
  /** The variants the most shoppers wait for. */
  variants: Demand[]
}

export type RestockRequest = {
  id: number
  productId: string
  variantId: string
  email: string
  status: RequestStatus
  requestedAt: string
  sentAt: string | null
  failure: string | null
}

export type RequestFilter = { status?: RequestStatus; email?: string }

export type SendResult = {
  sent: number
  failed: number
  held?: "disabled" | "no-domain" | "unverified" | "not-connected"
}

/** A variant as Shopify has it now. */
export type Item = {
  id: string
  productTitle: string
  variantTitle: string
  imageUrl: string | null
  /** Units for sale online, or null when its stock isn't tracked. */
  stock: number | null
}

export const loadOverview = (api: AdminApi) => workerJson<Overview>(api, "/api/restock")

export const saveRestockSettings = (api: AdminApi, settings: RestockSettings) =>
  workerJson<RestockSettings>(api, "/api/restock/settings", sendJson("PUT", settings))

export const sendNow = (api: AdminApi, variantId: string) =>
  workerJson<SendResult>(api, "/api/restock/send", sendJson("POST", { variantId }))

/** A page of requests, newest first, from before the request `before` when given. */
export function loadRequests(api: AdminApi, filter: RequestFilter, before?: number) {
  const query = new URLSearchParams()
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
  query RestockItems($ids: [ID!]!) {
    nodes(ids: $ids) {
      ... on ProductVariant {
        id
        title
        sellableOnlineQuantity
        inventoryItem {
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
  sellableOnlineQuantity: number
  inventoryItem: { tracked: boolean }
  media: { nodes: ImageNode[] }
  product: { title: string; featuredMedia: ImageNode }
}

/** How many variants one Admin API call asks for. */
const idsPerCall = 100

/** Each variant as Shopify has it now, by ID. A variant deleted since a shopper asked for it is left out. */
export async function fetchItems(api: AdminApi, ids: readonly string[]) {
  const items = new Map<string, Item>()
  const unique = [...new Set(ids)]
  for (let start = 0; start < unique.length; start += idsPerCall) {
    const { nodes } = await request<{ nodes: (VariantNode | Record<string, never> | null)[] }>(api.query, itemsQuery, {
      ids: unique.slice(start, start + idsPerCall)
    })
    for (const node of nodes) {
      if (node && "id" in node) {
        items.set(node.id, {
          id: node.id,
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
