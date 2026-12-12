import { type AdminQuery, assertNoUserErrors, request } from "../../../shared/adminApi"
import {
  maxCollectionsPerList,
  type OfferConfig,
  offerConfigMetafield,
  offerFits,
  type OfferScope
} from "../../../shared/offer"
import type { Money } from "../../../shared/PackPriceTable"
import type { LiveOffer } from "../../../shared/storefrontOffers"

/** The discount function's handle in its `shopify.extension.toml`. */
const functionHandle = "bundle-discount"

type FunctionsData = { shopifyFunctions: { nodes: { id: string; handle: string }[] } }

const functionsQuery = `#graphql
  query BundleFunction {
    shopifyFunctions(first: 25, apiType: "discount") {
      nodes {
        id
        handle
      }
    }
  }
`

/** The ID of the app's discount function, which a new offer's discount runs. */
export async function fetchFunctionId(query: AdminQuery) {
  const { shopifyFunctions } = await request<FunctionsData>(query, functionsQuery)
  return shopifyFunctions.nodes.find(({ handle }) => handle === functionHandle)?.id
}

type ShopData = {
  shop: { currencyCode: string }
  discountNodesCount: { count: number }
  shippingDiscounts: { count: number }
}

const shopQuery = `#graphql
  query OffersShop {
    shop {
      currencyCode
    }
    discountNodesCount(query: "method:automatic AND status:active") {
      count
    }
    shippingDiscounts: discountNodesCount(query: "status:active AND discount_class:shipping") {
      count
    }
  }
`

/**
 * The store's currency, which amounts off are in; how many automatic discounts are active in the store, from every
 * app and Shopify itself; and how many shipping discounts are active, automatic or code.
 */
export async function fetchShop(query: AdminQuery) {
  const { shop, discountNodesCount, shippingDiscounts } = await request<ShopData>(query, shopQuery)
  return {
    currencyCode: shop.currencyCode,
    activeAutomatic: discountNodesCount.count,
    activeShipping: shippingDiscounts.count
  }
}

type UserErrors = { userErrors: { message: string }[] }

const activateMutation = `#graphql
  mutation ActivateOffer($id: ID!) {
    discountAutomaticActivate(id: $id) {
      userErrors {
        message
      }
    }
  }
`

const deactivateMutation = `#graphql
  mutation DeactivateOffer($id: ID!) {
    discountAutomaticDeactivate(id: $id) {
      userErrors {
        message
      }
    }
  }
`

/** Starts an offer now, or ends it now. `id` is the discount node's. */
export async function setOfferActive(query: AdminQuery, id: string, active: boolean) {
  if (active) {
    const data = await request<{ discountAutomaticActivate: UserErrors }>(query, activateMutation, { id })
    assertNoUserErrors(data.discountAutomaticActivate.userErrors)
  } else {
    const data = await request<{ discountAutomaticDeactivate: UserErrors }>(query, deactivateMutation, { id })
    assertNoUserErrors(data.discountAutomaticDeactivate.userErrors)
  }
}

const deleteMutation = `#graphql
  mutation DeleteOffer($id: ID!) {
    discountAutomaticDelete(id: $id) {
      userErrors {
        message
      }
    }
  }
`

export async function deleteOffer(query: AdminQuery, id: string) {
  const data = await request<{ discountAutomaticDelete: UserErrors }>(query, deleteMutation, { id })
  assertNoUserErrors(data.discountAutomaticDelete.userErrors)
}

type PriceRange = { priceRangeV2: { minVariantPrice: { amount: string; currencyCode: string } } }

/** A product to check, priced at its cheapest variant. */
export type CheckedProduct = { id: string; title: string; imageUrl: string | undefined; price: Money }

type SearchData = {
  products: {
    nodes: ({
      id: string
      title: string
      featuredMedia: { preview: { image: { url: string } | null } | null } | null
    } & PriceRange)[]
  }
}

const searchQuery = `#graphql
  query ProductSearch($query: String!) {
    products(first: 6, query: $query, sortKey: RELEVANCE) {
      nodes {
        id
        title
        featuredMedia {
          preview {
            image {
              url(transform: { maxWidth: 80, maxHeight: 80 })
            }
          }
        }
        priceRangeV2 {
          minVariantPrice {
            amount
            currencyCode
          }
        }
      }
    }
  }
`

const toMoney = ({ priceRangeV2 }: PriceRange): Money => ({
  amount: Number(priceRangeV2.minVariantPrice.amount),
  currencyCode: priceRangeV2.minVariantPrice.currencyCode
})

export async function searchProducts(query: AdminQuery, text: string): Promise<CheckedProduct[]> {
  const { products } = await request<SearchData>(query, searchQuery, { query: text })
  return products.nodes.map((product) => ({
    id: product.id,
    title: product.title,
    imageUrl: product.featuredMedia?.preview?.image?.url,
    price: toMoney(product)
  }))
}

type CollectionsData = { product: { collections: { nodes: { id: string }[] } } | null }

const collectionsQuery = `#graphql
  query ProductCollections($id: ID!) {
    product(id: $id) {
      collections(first: 250) {
        nodes {
          id
        }
      }
    }
  }
`

/** Every collection a product is in, which decides the offers that cover it. */
export async function fetchProductCollections(query: AdminQuery, id: string) {
  const { product } = await request<CollectionsData>(query, collectionsQuery, { id })
  return new Set(product?.collections.nodes.map((collection) => collection.id))
}

/**
 * Sets the offers' metafields and nothing else. `discountAutomaticAppUpdate` would also reset settings it isn't given,
 * such as whether the discount applies to subscriptions.
 */
const setConfigsMutation = `#graphql
  mutation SetOfferConfigs($metafields: [MetafieldsSetInput!]!) {
    metafieldsSet(metafields: $metafields) {
      userErrors {
        message
      }
    }
  }
`

/**
 * Saves new collections and products for offers, keeping their packs and every other setting. Shopify saves them all
 * or none. Throws, and saves nothing, when an offer grows too big for the function.
 */
export async function saveScopes(query: AdminQuery, changes: readonly { live: LiveOffer; scope: OfferScope }[]) {
  const metafields = changes.map(({ live, scope }) => {
    const config: OfferConfig = { ...live.offer, ...scope }
    if (
      !offerFits(config) ||
      config.includeCollectionIds.length > maxCollectionsPerList ||
      config.excludeCollectionIds.length > maxCollectionsPerList
    ) {
      throw new OfferTooLargeError(live.discount.title)
    }
    return { ownerId: live.discount.id, ...offerConfigMetafield, type: "json", value: JSON.stringify(config) }
  })
  const data = await request<{ metafieldsSet: UserErrors }>(query, setConfigsMutation, { metafields })
  assertNoUserErrors(data.metafieldsSet.userErrors)
}

/** An offer can't list more collections or products without growing past what the function receives. */
export class OfferTooLargeError extends Error {
  constructor(readonly title: string) {
    super(title)
  }
}
