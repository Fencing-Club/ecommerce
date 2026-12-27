import { type AdminQuery, request } from "./adminApi"
import type { GiftSettings, StorefrontCollection } from "./rewards"

/** Products a product gift can show and check: its photo, stock, cost and whether the Online Store sells it. */
export type GiftProduct = {
  variantId: string
  productId: string
  handle: string
  productTitle: string
  variantTitle: string
  image: string | null
  price: number
  cost: number | null
  availableForSale: boolean
  /** Units in stock, or null when Shopify doesn't track the variant's stock. */
  inventory: number | null
  onlineStore: boolean
}

const productsQuery = `#graphql
  query RewardsGiftProducts($ids: [ID!]!) {
    nodes(ids: $ids) {
      ... on ProductVariant {
        id
        title
        price
        availableForSale
        inventoryQuantity
        inventoryItem {
          tracked
          unitCost {
            amount
          }
        }
        product {
          id
          title
          handle
          onlineStoreUrl
          featuredMedia {
            preview {
              image {
                url(transform: { maxWidth: 160, maxHeight: 160 })
              }
            }
          }
        }
      }
    }
  }
`

type ProductsData = {
  nodes: ({
    id?: string
    title?: string
    price?: string
    availableForSale?: boolean
    inventoryQuantity?: number | null
    inventoryItem?: { tracked: boolean; unitCost: { amount: string } | null }
    product?: {
      id: string
      title: string
      handle: string
      onlineStoreUrl: string | null
      featuredMedia: { preview: { image: { url: string } | null } | null } | null
    }
  } | null)[]
}

/** Product gifts' variants by global ID. Deleted ones are missing. */
export async function fetchGiftProducts(query: AdminQuery, variantIds: readonly string[]) {
  const products = new Map<string, GiftProduct>()
  const unique = [...new Set(variantIds)]
  for (let start = 0; start < unique.length; start += 100) {
    const { nodes } = await request<ProductsData>(query, productsQuery, { ids: unique.slice(start, start + 100) })
    for (const node of nodes) {
      if (!node?.id || !node.product || !node.inventoryItem) {
        continue
      }
      products.set(node.id, {
        variantId: node.id,
        productId: node.product.id,
        handle: node.product.handle,
        productTitle: node.product.title,
        variantTitle: node.title ?? "",
        image: node.product.featuredMedia?.preview?.image?.url ?? null,
        price: Number(node.price ?? 0),
        cost: node.inventoryItem.unitCost ? Number(node.inventoryItem.unitCost.amount) : null,
        availableForSale: node.availableForSale ?? false,
        inventory: node.inventoryItem.tracked ? (node.inventoryQuantity ?? 0) : null,
        onlineStore: node.product.onlineStoreUrl !== null
      })
    }
  }
  return products
}

const collectionsQuery = `#graphql
  query RewardsCollections($ids: [ID!]!) {
    nodes(ids: $ids) {
      ... on Collection {
        id
        handle
        title
      }
    }
  }
`

type CollectionsData = {
  nodes: ({ id?: string; handle?: string; title?: string } | null)[]
}

/** Collections by global ID, with their handles and titles. Deleted ones are missing. */
export async function fetchCollections(query: AdminQuery, ids: readonly string[]) {
  const collections = new Map<string, StorefrontCollection>()
  for (let start = 0; start < ids.length; start += 100) {
    const { nodes } = await request<CollectionsData>(query, collectionsQuery, { ids: ids.slice(start, start + 100) })
    for (const node of nodes) {
      if (node?.id && node.handle !== undefined && node.title !== undefined) {
        collections.set(node.id, { id: node.id, handle: node.handle, title: node.title })
      }
    }
  }
  return collections
}

/** Every product gift's variant ID, across every tier. */
export const productGiftIds = (gifts: GiftSettings) =>
  gifts.tiers.flatMap((tier) => tier.gifts.flatMap((gift) => (gift.type === "product" ? [gift.variantId] : [])))
