import { request } from "../../shared/adminApi"
import { type Inventory, inventoryLevels } from "../../shared/restockInventory"
import { type Env, requireShopAdmin } from "./shopify"

const variantsQuery = `#graphql
  query RestockVariants($ids: [ID!]!, $locations: Boolean!) {
    shop {
      name
      email
      contactEmail
      currencyCode
      primaryDomain {
        url
      }
    }
    nodes(ids: $ids) {
      ... on ProductVariant {
        id
        title
        sku
        price
        sellableOnlineQuantity
        inventoryPolicy
        media(first: 1) {
          nodes {
            preview {
              image {
                url
              }
            }
          }
        }
        inventoryItem {
          id
          tracked
          inventoryLevels(first:20) @include(if:$locations){pageInfo{hasNextPage endCursor} nodes{location{id name fulfillsOnlineOrders} quantities(names:["available"]){quantity}}}
        }
        product {
          id
          title
          status
          templateSuffix
          publishedAt
          onlineStoreUrl
          onlineStorePreviewUrl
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

type MediaImage = { preview: { image: { url: string } | null } | null } | null

export type ShopInfo = {
  name: string
  email: string
  contactEmail: string
  currencyCode: string
  primaryDomain: { url: string }
}

export type VariantInfo = {
  id: string
  title: string
  price: string
  sellableOnlineQuantity: number
  inventoryPolicy: string
  media: { nodes: MediaImage[] }
  sku?: string
  inventoryItem: Inventory
  product: {
    id: string
    title: string
    status: "ACTIVE" | "ARCHIVED" | "DRAFT"
    templateSuffix: string | null
    /** When the product went on the online store, or null while it isn't on it. */
    publishedAt: string | null
    /** Null while the product isn't on the online store, and also while the store has a password. */
    onlineStoreUrl: string | null
    /** The product's page on the store's own address, which a store with a password still has. */
    onlineStorePreviewUrl: string | null
    featuredMedia: MediaImage
  }
}

type VariantsData = { shop: ShopInfo; nodes: (Partial<VariantInfo> | null)[] }

const isVariantInfo = (node: Partial<VariantInfo> | null): node is VariantInfo => Boolean(node?.id && node.product)

/** Keep the nested inventory level query within the Admin API cost budget. */
const nodesPerQuery = 10

/** The shop and each variant still on Shopify, a page of IDs at a time. */
export async function fetchVariants(env: Env, shop: string, ids: readonly string[], locations = false) {
  const admin = await requireShopAdmin(env, shop)
  const page = (start: number) =>
    request<VariantsData>(admin, variantsQuery, { ids: ids.slice(start, start + nodesPerQuery), locations })
  const first = await page(0)
  const variants = first.nodes.filter(isVariantInfo)
  for (let start = nodesPerQuery; start < ids.length; start += nodesPerQuery) {
    variants.push(...(await page(start)).nodes.filter(isVariantInfo))
  }
  for (const variant of variants) {
    const item = variant.inventoryItem
    item.inventoryLevels = { nodes: await inventoryLevels(admin, item) }
  }
  return { shop: first.shop, variants }
}
