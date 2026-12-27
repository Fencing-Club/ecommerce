import type { BundleDiscount } from "../../../shared/adminApi"
import { type Conflict, type Member, resolveConflict } from "../../../shared/coverage"
import { type OfferConfig, offerCovers, type OfferScope, type Pack, parseOfferConfig } from "../../../shared/offer"
import { type LiveOffer, liveOffers } from "../../../shared/storefrontOffers"

/** Shopify runs at most this many active automatic discounts in a store, from every app and Shopify itself. */
export const maxActiveAutomaticDiscounts = 25

/** From this many active automatic discounts the page warns that the limit is near. */
export const automaticDiscountWarning = 20

/** Offers whose config the function can't read take nothing off at checkout, whatever their status. */
export type OfferStatus = "active" | "scheduled" | "expired" | "incomplete"

export const statusFilters = ["all", "active", "scheduled", "expired", "incomplete"] as const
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
    ({ discount, status }) =>
      (filter === "all" || status === filter || discountStatuses[discount.status] === filter) &&
      words.every((word) => discount.title.toLowerCase().includes(word))
  )
}

/** Packs from smallest to biggest, as "10% off 3+": short enough for a table cell. */
export const packSummary = (packs: readonly Pack[], format: (pack: Pack) => string) =>
  [...packs]
    .sort((a, b) => a.quantity - b.quantity)
    .map(format)
    .join(", ")

/** Products that the same offers all cover, newest offer first: product pages show the first. */
export type ConflictGroup = { offers: LiveOffer[]; products: Member[] }

/** Groups products that more than one offer covers by which offers cover them. */
export function groupConflicts(found: readonly Conflict[]): ConflictGroup[] {
  const groups = new Map<string, ConflictGroup>()
  for (const { product, offers } of found) {
    const key = offers.map(({ discount }) => discount.id).join()
    const group = groups.get(key) ?? { offers, products: [] }
    group.products.push(product)
    groups.set(key, group)
  }
  return [...groups.values()]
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

/** Identifies a group of offers that share products, by the offers in it. */
export const groupKey = (group: ConflictGroup) => group.offers.map(({ discount }) => discount.id).join()

/**
 * The new collections and products of every offer that loses products when each group's products stay in the offer
 * chosen for it alone. A later group starts from the scopes earlier groups left.
 */
export function keepPlan(choices: readonly { group: ConflictGroup; keep: LiveOffer }[], members: readonly Member[]) {
  const plan = new Map<string, { live: LiveOffer; scope: OfferScope }>()
  const scopeOf = (live: LiveOffer) => plan.get(live.discount.id)?.scope ?? live.offer
  for (const { group, keep } of choices) {
    for (const live of group.offers) {
      if (live.discount.id !== keep.discount.id) {
        plan.set(live.discount.id, {
          live,
          scope: resolveConflict(scopeOf(keep), scopeOf(live), group.products, members)
        })
      }
    }
  }
  return [...plan.values()]
}

/** What a change to an offer's scope does: the collections and products it newly excludes, and the picks it drops. */
export function scopeChange(before: OfferScope, after: OfferScope) {
  const added = (from: readonly string[], to: readonly string[]) => to.filter((id) => !from.includes(id))
  return {
    excludedCollectionIds: added(before.excludeCollectionIds, after.excludeCollectionIds),
    excludedProducts: added(before.excludeProductIds, after.excludeProductIds).length,
    droppedProducts: before.includeProductIds.filter((id) => !after.includeProductIds.includes(id)).length
  }
}

/** Active offers a shipping discount, such as free shipping, can't apply alongside. */
export const shippingBlockers = (rows: readonly OfferRow[]) =>
  rows.filter(({ discount, status }) => status === "active" && !discount.combinesWithShipping)
