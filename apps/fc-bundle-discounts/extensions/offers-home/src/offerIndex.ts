import type { BundleDiscount } from "../../../shared/adminApi"
import { type OfferConfig, offerCovers, type Pack, parseOfferConfig, sharedTargets } from "../../../shared/offer"
import { type LiveOffer, liveOffers } from "../../../shared/storefrontOffers"

/** Shopify runs at most this many active automatic discounts in a store, from every app and Shopify itself. */
export const maxActiveAutomaticDiscounts = 25

/** From this many active automatic discounts the page warns that the limit is near. */
export const automaticDiscountWarning = 20

/** Offers whose config the function can't read take nothing off at checkout, whatever their status. */
export type OfferStatus = "active" | "scheduled" | "expired" | "incomplete"

export const statusFilters = ["all", "active", "scheduled", "expired"] as const
export type StatusFilter = (typeof statusFilters)[number]

export type OfferRow = { discount: BundleDiscount; offer: OfferConfig | undefined; status: OfferStatus }

const discountStatuses = {
  ACTIVE: "active",
  SCHEDULED: "scheduled",
  EXPIRED: "expired"
} as const satisfies Record<BundleDiscount["status"], StatusFilter>

const statusOf = (discount: BundleDiscount, offer: OfferConfig | undefined): OfferStatus =>
  offer ? discountStatuses[discount.status] : "incomplete"

/** Every offer, newest first: the order in which product pages pick one. */
export function offerRows(discounts: readonly BundleDiscount[]): OfferRow[] {
  return [...discounts]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((discount) => {
      const offer = parseOfferConfig(discount.config)
      return { discount, offer, status: statusOf(discount, offer) }
    })
}

/** The rows a title search and status filter keep. An incomplete offer shows under its discount's own status too. */
export function filterRows(rows: readonly OfferRow[], search: string, filter: StatusFilter): OfferRow[] {
  const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean)
  return rows.filter(
    ({ discount }) =>
      (filter === "all" || discountStatuses[discount.status] === filter) &&
      words.every((word) => discount.title.toLowerCase().includes(word))
  )
}

/** Packs from smallest to biggest, as "10% off 3+": short enough for a table cell. */
export const packSummary = (packs: readonly Pack[], format: (pack: Pack) => string) =>
  [...packs]
    .sort((a, b) => a.quantity - b.quantity)
    .map(format)
    .join(", ")

/** Two live offers that both include some of the same collections or products. */
export type Overlap = { newer: LiveOffer; older: LiveOffer; shared: string[] }

export function overlaps(discounts: readonly BundleDiscount[]): Overlap[] {
  const live = liveOffers(discounts)
  return live.flatMap((newer, index) =>
    live.slice(index + 1).flatMap((older) => {
      const shared = sharedTargets(newer.offer, older.offer)
      return shared.length > 0 ? [{ newer, older, shared }] : []
    })
  )
}

/**
 * The live offers that cover a product, newest first. Product pages show the first one that runs now; checkout gives
 * the biggest discount of those that run now.
 */
export function offersForProduct(
  discounts: readonly BundleDiscount[],
  productId: string,
  collectionIds: ReadonlySet<string>
): LiveOffer[] {
  return liveOffers(discounts).filter(({ offer }) => offerCovers(offer, productId, collectionIds))
}
