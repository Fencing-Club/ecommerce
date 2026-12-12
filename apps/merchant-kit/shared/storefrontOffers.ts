import {
  type AdminQuery,
  assertNoUserErrors,
  type BundleDiscount,
  fetchBundleDiscounts,
  numericId,
  request
} from "./adminApi"
import { type OfferConfig, type Pack, type PackCount, parseOfferConfig } from "./offer"

/**
 * One offer in the storefront copy: the shop metafield `custom.bundle_offers`, which the theme reads to show Bundle
 * and save on product pages. The theme checks the dates and the targeting itself, and the first offer that covers a
 * product wins, so the copy lists the newest offer first. Collection and product IDs are numeric, as Liquid has them.
 * An offer that doesn't combine with order discounts gives way to a bigger one in the cart, such as a code, so product
 * pages hide it then.
 */
export type StorefrontOffer = {
  id: string
  title: string
  startsAt: string
  endsAt: string | null
  packs: Pack[]
  count: PackCount
  defaultQuantity: number | null
  popularQuantity: number | null
  combinesWithOrderDiscounts: boolean
  include: { collections: string[]; products: string[] }
  exclude: { collections: string[]; products: string[] }
}

export const storefrontOffersMetafield = { namespace: "custom", key: "bundle_offers" } as const

/** The storefront only needs offers that run now or later. */
const listedStatuses = new Set<BundleDiscount["status"]>(["ACTIVE", "SCHEDULED"])

const toStorefrontOffer = (discount: BundleDiscount, offer: OfferConfig): StorefrontOffer => ({
  id: discount.id,
  title: discount.title,
  startsAt: discount.startsAt,
  endsAt: discount.endsAt,
  packs: offer.packs,
  count: offer.count,
  defaultQuantity: offer.defaultQuantity,
  popularQuantity: offer.popularQuantity,
  combinesWithOrderDiscounts: discount.combinesWithOrderDiscounts,
  include: {
    collections: offer.includeCollectionIds.map(numericId),
    products: offer.includeProductIds.map(numericId)
  },
  exclude: {
    collections: offer.excludeCollectionIds.map(numericId),
    products: offer.excludeProductIds.map(numericId)
  }
})

/** Newest first: the order in which product pages pick the offer they show. */
const newestFirst = (a: BundleDiscount, b: BundleDiscount) => b.createdAt.localeCompare(a.createdAt)

/** An offer that runs now or later, with its parsed config. */
export type LiveOffer = { discount: BundleDiscount; offer: OfferConfig }

/**
 * Every active or scheduled offer, newest first: the order in which product pages pick one. Offers with an invalid
 * config take nothing off, so they're left out.
 */
export function liveOffers(discounts: readonly BundleDiscount[]): LiveOffer[] {
  return discounts
    .filter((discount) => listedStatuses.has(discount.status))
    .sort(newestFirst)
    .flatMap((discount) => {
      const offer = parseOfferConfig(discount.config)
      return offer ? [{ discount, offer }] : []
    })
}

/** The storefront copy of every live offer, newest first. */
export const toStorefrontOffers = (discounts: readonly BundleDiscount[]): StorefrontOffer[] =>
  liveOffers(discounts).map(({ discount, offer }) => toStorefrontOffer(discount, offer))

type ShopOffers = { shop: { id: string; bundleOffers: { jsonValue: unknown } | null } }

const shopOffersQuery = `#graphql
  query ShopBundleOffers {
    shop {
      id
      bundleOffers: metafield(namespace: "custom", key: "bundle_offers") {
        jsonValue
      }
    }
  }
`

type SetOffers = { metafieldsSet: { userErrors: { message: string }[] } }

const setOffersMutation = `#graphql
  mutation SetBundleOffers($metafields: [MetafieldsSetInput!]!) {
    metafieldsSet(metafields: $metafields) {
      userErrors {
        message
      }
    }
  }
`

/**
 * Rebuilds the storefront copy from every offer's discount and writes it when it changed. The app home runs this when
 * it opens and after each change it makes, and the settings panel when it opens and after a save. So an offer deleted
 * or rescheduled from Shopify's Discounts list reaches product pages the next time either one opens.
 */
export async function syncStorefrontOffers(query: AdminQuery, discounts?: readonly BundleDiscount[]) {
  const offers = toStorefrontOffers(discounts ?? (await fetchBundleDiscounts(query)))
  const { shop } = await request<ShopOffers>(query, shopOffersQuery)
  if (JSON.stringify(shop.bundleOffers?.jsonValue) === JSON.stringify(offers)) {
    return
  }
  const { metafieldsSet } = await request<SetOffers>(query, setOffersMutation, {
    metafields: [{ ownerId: shop.id, ...storefrontOffersMetafield, type: "json", value: JSON.stringify(offers) }]
  })
  assertNoUserErrors(metafieldsSet.userErrors)
}
