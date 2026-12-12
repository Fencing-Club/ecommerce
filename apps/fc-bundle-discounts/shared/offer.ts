/**
 * A pack: buying this many takes this percentage off each of those cart lines. `label` is an optional badge product
 * pages show on the pack, such as "Most popular"; it's empty when the pack has none.
 */
export type Pack = { quantity: number; percent: number; label: string }

/**
 * What adds up toward a pack:
 * - `variant`: each variant on its own, so 3 of one size reaches a 3-pack.
 * - `product`: a product's variants together, such as different sizes.
 * - `offer`: everything the offer covers together, in any mix of products.
 */
export const packCounts = ["variant", "product", "offer"] as const
export type PackCount = (typeof packCounts)[number]

/**
 * One Bundle and save offer: the config its settings panel stores as JSON on the discount, in the metafield below.
 * The ID lists hold Admin GraphQL global IDs. The function also reads the two collection lists as input query
 * variables, so their keys must match the variable names in `cart_lines_discounts_generate_run.graphql`.
 */
export type OfferConfig = {
  packs: Pack[]
  count: PackCount
  /** The pack product pages select at first, by its quantity, or null to select none. */
  defaultQuantity: number | null
  includeCollectionIds: string[]
  includeProductIds: string[]
  excludeCollectionIds: string[]
  excludeProductIds: string[]
}

export const offerConfigMetafield = { namespace: "$app", key: "function-configuration" } as const

/** A pack starts at 2: a single item is the product's own price. */
export const minPackQuantity = 2
export const minPackPercent = 1
export const maxPackPercent = 99

/** A badge fits on one line beside the pack on a phone. */
export const maxPackLabelLength = 20

/** Shopify passes at most 100 IDs in a list input variable, so each collection list holds 100 at most. */
export const maxCollectionsPerList = 100

/** Shopify Functions don't receive a metafield value over 10,000 bytes, so a bigger offer would take nothing off. */
export const maxOfferBytes = 10_000

const isWholeNumberBetween = (value: unknown, min: number, max: number): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= min && value <= max

export const isValidPackQuantity = (value: unknown): value is number =>
  isWholeNumberBetween(value, minPackQuantity, Number.MAX_SAFE_INTEGER)

export const isValidPackPercent = (value: unknown): value is number =>
  isWholeNumberBetween(value, minPackPercent, maxPackPercent)

export const isValidPackLabel = (value: unknown): value is string =>
  typeof value === "string" && value.trim() === value && value.length <= maxPackLabelLength

export const isPackCount = (value: unknown): value is PackCount => packCounts.some((count) => count === value)

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const isIdList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((id) => typeof id === "string")

const isPack = (value: unknown): value is Pack =>
  isRecord(value) &&
  isValidPackQuantity(value.quantity) &&
  isValidPackPercent(value.percent) &&
  isValidPackLabel(value.label)

/** Each pack is a different size, so a count reaches exactly one highest pack. */
const hasDistinctQuantities = (packs: readonly Pack[]) =>
  new Set(packs.map((pack) => pack.quantity)).size === packs.length

/** Reads a stored offer. Anything that isn't a complete, valid offer gives undefined: the offer then takes nothing off. */
export function parseOfferConfig(value: unknown): OfferConfig | undefined {
  if (!isRecord(value)) {
    return undefined
  }
  const {
    packs,
    count,
    defaultQuantity,
    includeCollectionIds,
    includeProductIds,
    excludeCollectionIds,
    excludeProductIds
  } = value
  if (!Array.isArray(packs) || packs.length === 0 || !packs.every(isPack) || !hasDistinctQuantities(packs)) {
    return undefined
  }
  if (!isPackCount(count)) {
    return undefined
  }
  const isPackQuantity = (value: unknown): value is number => packs.some((pack) => pack.quantity === value)
  if (defaultQuantity !== null && !isPackQuantity(defaultQuantity)) {
    return undefined
  }
  if (
    !isIdList(includeCollectionIds) ||
    !isIdList(includeProductIds) ||
    !isIdList(excludeCollectionIds) ||
    !isIdList(excludeProductIds)
  ) {
    return undefined
  }
  return {
    packs,
    count,
    defaultQuantity,
    includeCollectionIds,
    includeProductIds,
    excludeCollectionIds,
    excludeProductIds
  }
}

/** The biggest pack a count of items reaches, or undefined below the smallest pack. */
export function packFor(packs: readonly Pack[], count: number): Pack | undefined {
  let reached: Pack | undefined
  for (const pack of packs) {
    if (pack.quantity <= count && (!reached || pack.quantity > reached.quantity)) {
      reached = pack
    }
  }
  return reached
}

/**
 * Whether an offer covers a product, by the same rule as the discount function: the product is in an included
 * collection or is an included product, and is in no excluded collection and isn't an excluded product.
 * `collectionIds` holds every collection the product is in.
 */
export function offerCovers(offer: OfferConfig, productId: string, collectionIds: ReadonlySet<string>): boolean {
  const inAny = (ids: readonly string[]) => ids.some((id) => collectionIds.has(id))
  const included = inAny(offer.includeCollectionIds) || offer.includeProductIds.includes(productId)
  const excluded = inAny(offer.excludeCollectionIds) || offer.excludeProductIds.includes(productId)
  return included && !excluded
}

/** What an offer includes: the collections and products it names. */
export type OfferTargets = Pick<OfferConfig, "includeCollectionIds" | "includeProductIds">

/** The collections and products two offers both include. Either offer may still exclude some of their products. */
export function sharedTargets(a: OfferTargets, b: OfferTargets): string[] {
  const included = new Set([...b.includeCollectionIds, ...b.includeProductIds])
  return [...a.includeCollectionIds, ...a.includeProductIds].filter((id) => included.has(id))
}
