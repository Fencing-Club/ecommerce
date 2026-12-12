import { type AdminQuery, assertNoUserErrors, request } from "../../../shared/adminApi"
import type { Money } from "../../../shared/PackPriceTable"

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

type CountData = { discountNodesCount: { count: number } }

const activeAutomaticQuery = `#graphql
  query ActiveAutomaticDiscounts {
    discountNodesCount(query: "method:automatic AND status:active") {
      count
    }
  }
`

/** How many automatic discounts are active in the store, from every app and Shopify itself. */
export async function fetchActiveAutomaticCount(query: AdminQuery) {
  const { discountNodesCount } = await request<CountData>(query, activeAutomaticQuery)
  return discountNodesCount.count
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
