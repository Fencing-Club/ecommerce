import { type AdminQuery, assertNoUserErrors, request, type BundleDiscount } from "../../../shared/adminApi"
import type { Money } from "../../../shared/bundleMoney"
import {
  maxCollectionsPerList,
  type OfferConfig,
  offerConfigMetafield,
  offerFits,
  type OfferScope
} from "../../../shared/offer"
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
  shop: { currencyCode: string; ianaTimezone: string; features?: { storefront: boolean } }
  discountNodesCount: { count: number }
  shippingDiscounts: { count: number }
}

const shopQuery = `#graphql
  query OffersShop {
    shop {
      currencyCode
      ianaTimezone
      features { storefront }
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
    timeZone: shop.ianaTimezone,
    storefront: shop.features?.storefront,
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
export type CheckedProduct = {
  id: string
  title: string
  imageUrl: string | undefined
  price: Money
  template?: string
  variant?: string
  stock?: number
  url?: string | null
}

type SearchData = {
  products: {
    nodes: ({
      id: string
      title: string
      templateSuffix?: string | null
      onlineStoreUrl: string | null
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
        onlineStoreUrl templateSuffix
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
    url: product.onlineStoreUrl,
    template: product.templateSuffix ? "product." + product.templateSuffix : "product",
    imageUrl: product.featuredMedia?.preview?.image?.url,
    price: toMoney(product)
  }))
}

type CollectionsData = {
  product: {
    collections: { nodes: { id: string }[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } }
  } | null
}

const collectionsQuery = `#graphql
  query ProductCollections($id: ID!, $after: String) {
    product(id: $id) {
      collections(first: 250, after: $after) {
        pageInfo { hasNextPage endCursor }
        nodes {
          id
        }
      }
    }
  }
`

/** Every collection a product is in, which decides the offers that cover it. */
export async function fetchProductCollections(query: AdminQuery, id: string) {
  const ids = new Set<string>()
  const seen = new Set<string>()
  let after: string | null = null
  do {
    const page: CollectionsData = await request<CollectionsData>(query, collectionsQuery, { id, after })
    const product = page.product
    if (!product) {
      throw new Error("Missing product")
    }
    for (const collection of product.collections.nodes) {
      ids.add(collection.id)
    }
    const pageInfo: { hasNextPage: boolean; endCursor: string | null } = product.collections.pageInfo
    if (pageInfo.hasNextPage && (!pageInfo.endCursor || seen.has(pageInfo.endCursor))) {
      throw new Error("Missing cursor")
    }
    after = pageInfo.hasNextPage ? pageInfo.endCursor : null
    if (after) {
      seen.add(after)
    }
  } while (after)
  return ids
}

/**
 * Sets the offers' metafields and nothing else. `discountAutomaticAppUpdate` would also reset settings it isn't given,
 * such as whether the discount applies to subscriptions.
 */
const setConfigsMutation = `#graphql
  mutation SetOfferConfigs($metafields: [MetafieldsSetInput!]!) {
    metafieldsSet(metafields: $metafields) {
      metafields { compareDigest }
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
export async function saveScopes(
  query: AdminQuery,
  changes: readonly { live: LiveOffer; scope: OfferScope; digest?: string }[],
  keepers: readonly BundleDiscount[] = []
) {
  if (changes.length === 0 || changes.length > 25) {
    throw new StaleOfferError()
  }
  const updates = changes.map(({ live, scope }) => {
    const config: OfferConfig = { ...live.offer, ...scope }
    if (
      !offerFits(config) ||
      config.includeCollectionIds.length > maxCollectionsPerList ||
      config.excludeCollectionIds.length > maxCollectionsPerList
    ) {
      throw new OfferTooLargeError(live.discount.title)
    }
    if (!(scope.includeProductIds.length || scope.includeCollectionIds.length)) {
      throw new StaleOfferError()
    }
    return {
      ownerId: live.discount.id,
      ...offerConfigMetafield,
      type: "json",
      value: JSON.stringify(config)
    }
  })
  const expected = new Map(changes.map(({ live }) => [live.discount.id, live.discount]))
  for (const keeper of keepers) {
    expected.set(keeper.id, keeper)
  }
  if (expected.size > 250) {
    throw new StaleOfferError()
  }
  const versions = changes.every(({ digest }) => digest)
    ? changes.map(({ digest }) => digest)
    : await readVersions(query, [...expected.values()])
  const metafields = updates.map((update, index) => ({ ...update, compareDigest: versions[index] }))
  const data = await request<{ metafieldsSet: UserErrors & { metafields: { compareDigest: string }[] | null } }>(
    query,
    setConfigsMutation,
    { metafields }
  )
  const saved = data.metafieldsSet.metafields
  if (data.metafieldsSet.userErrors.length || saved?.length !== changes.length) {
    throw new StaleOfferError()
  }
  return changes.map(({ live, scope }, index) => ({
    live: {
      offer: { ...live.offer, ...scope },
      discount: { ...live.discount, config: { ...live.offer, ...scope } }
    },
    digest: saved[index]?.compareDigest,
    scope: live.offer
  }))
}

/** An offer can't list more collections or products without growing past what the function receives. */
export class OfferTooLargeError extends Error {
  constructor(readonly title: string) {
    super(title)
  }
}

export class StaleOfferError extends Error {}

/** Read current nodes in one request, outside the eventually consistent list. Compare with the rendered
 * configuration before using any digest. Undo uses the digest returned by the original atomic save. */
async function readVersions(query: AdminQuery, expected: readonly BundleDiscount[]) {
  const { nodes } = await request<{
    nodes: ({
      id: string
      configuration: { compareDigest: string; jsonValue: unknown } | null
      automaticDiscount: { updatedAt?: string; status?: string }
    } | null)[]
  }>(
    query,
    `#graphql
    query CurrentOffers($ids:[ID!]!){
      nodes(ids:$ids){
        ... on DiscountAutomaticNode {
          id
          configuration:metafield(namespace:"$app",key:"function-configuration"){compareDigest jsonValue}
          automaticDiscount{...on DiscountAutomaticApp{updatedAt status}}
        }
      }
    }`,
    { ids: expected.map(({ id }) => id) }
  )
  return expected.map((known, index) => {
    const current = nodes[index]
    if (
      !current?.configuration?.compareDigest ||
      current.id !== known.id ||
      current.automaticDiscount.updatedAt !== known.updatedAt ||
      current.automaticDiscount.status !== known.status ||
      JSON.stringify(current.configuration.jsonValue) !== JSON.stringify(known.config)
    ) {
      throw new StaleOfferError()
    }
    return current.configuration.compareDigest
  })
}

export async function assertCurrent(query: AdminQuery, known: BundleDiscount) {
  await readVersions(query, [known])
}

type VariantDetails = {
  title: string
  price: string
  sellableOnlineQuantity: number
  inventoryPolicy: "CONTINUE" | "DENY"
  inventoryItem: { tracked: boolean }
  availableForSale: boolean
  image: { url: string } | null
  product: {
    id: string
    title: string
    templateSuffix?: string | null
    onlineStoreUrl: string | null
    featuredImage: { url: string } | null
  }
}

const checkVariantQuery = `#graphql
  query CheckVariant($id: ID!) {
    shop { currencyCode }
    productVariant(id:$id) {
      title price availableForSale sellableOnlineQuantity inventoryPolicy
      inventoryItem { tracked }
      image { url(transform:{maxWidth:128}) }
      product { id title onlineStoreUrl templateSuffix featuredImage { url(transform:{maxWidth:128}) } }
    }
  }
`

export async function fetchVariant(query: AdminQuery, id: string) {
  const { shop, productVariant: variant } = await request<{
    shop: { currencyCode: string }
    productVariant: VariantDetails | null
  }>(query, checkVariantQuery, { id })
  if (!variant || !Number.isFinite(Number(variant.price))) {
    throw new Error("Missing variant")
  }
  const link = variant.product.onlineStoreUrl ? new URL(variant.product.onlineStoreUrl) : null
  if (link) {
    link.searchParams.set("variant", id.slice(id.lastIndexOf("/") + 1))
  }
  const limited = variant.inventoryPolicy === "DENY" && variant.inventoryItem.tracked
  const stock = limited ? Math.max(0, variant.sellableOnlineQuantity) : undefined
  return {
    id: variant.product.id,
    title: variant.product.title,
    variant: variant.title,
    url: link?.href ?? null,
    template: variant.product.templateSuffix ? "product." + variant.product.templateSuffix : "product",
    imageUrl: variant.image?.url ?? variant.product.featuredImage?.url,
    price: { amount: Number(variant.price), currencyCode: shop.currencyCode },
    stock: variant.availableForSale ? stock : 0
  }
}

const rewardsQuery = `#graphql
  query ActiveRewards($after: String) {
    discountNodes(first:100, after:$after, query:"method:automatic AND status:active AND type:app") {
      pageInfo {hasNextPage endCursor}
      nodes {
        id
        rewards:metafield(namespace:"$app", key:"rewards-configuration"){id}
        discount { ... on DiscountAutomaticApp { combinesWith { productDiscounts } } }
      }
    }
  }
`

type RewardsPage = {
  discountNodes: {
    nodes: { id: string; rewards: { id: string } | null; discount: { combinesWith?: { productDiscounts: boolean } } }[]
    pageInfo: { hasNextPage: boolean; endCursor: string | null }
  }
}

export async function fetchCombinations(query: AdminQuery) {
  let rewards = false
  let blockedByRewards = false
  const products = new Map<string, boolean>()
  let after: string | null = null
  do {
    const { discountNodes }: RewardsPage = await request<RewardsPage>(query, rewardsQuery, { after })
    for (const node of discountNodes.nodes) {
      if (node.rewards) {
        rewards = true
        if (node.discount.combinesWith?.productDiscounts === false) {
          blockedByRewards = true
        }
      }
      if (node.discount.combinesWith) {
        products.set(node.id, node.discount.combinesWith.productDiscounts)
      }
    }
    if (
      discountNodes.pageInfo.hasNextPage &&
      (!discountNodes.pageInfo.endCursor || after === discountNodes.pageInfo.endCursor)
    ) {
      throw new Error("Missing cursor")
    }
    after = discountNodes.pageInfo.hasNextPage ? discountNodes.pageInfo.endCursor : null
  } while (after)
  return { rewards, products, blockedByRewards }
}
