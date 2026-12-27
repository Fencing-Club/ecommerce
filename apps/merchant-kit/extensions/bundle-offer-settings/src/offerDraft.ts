import { currencyPrecision } from "../../../shared/bundleMoney"
import {
  type DiscountType,
  discountTypeOf,
  isAmountPack,
  isPackLabel,
  isValidPackAmount,
  isValidPackPercent,
  isValidPackQuantity,
  maxCollectionsPerList,
  type OfferConfig,
  offerFits,
  type Pack,
  type PackCount
} from "../../../shared/offer"

/** A collection or product the offer names, with the title the panel shows for it. */
export type Resource = { id: string; title: string }

/**
 * A pack row as staff type it. `value` is the percentage or the amount off, as the offer's discount type says. `key`
 * keeps a row's fields in place while rows are added and removed.
 */
export type PackRow = { key: number; quantity: string; value: string; label?: string }

export const resourceLists = ["includeCollections", "includeProducts", "excludeCollections", "excludeProducts"] as const
export type ResourceList = (typeof resourceLists)[number]

/** Keep preselection attached to its row even when the merchant changes the quantity. */
export type OfferDraft = {
  discountType: DiscountType
  packs: PackRow[]
  count: PackCount
  defaultKey: number | null
  singleLabel?: string
} & Record<ResourceList, Resource[]>

/** Each problem names its message in the panel's locale file, under `errors`. */
export type DraftError =
  | "packQuantity"
  | "packPercent"
  | "packAmount"
  | "wholeAmount"
  | "packLabel"
  | "packRepeated"
  | "noPacks"
  | "noTargets"
  | "tooManyCollections"
  | "tooLarge"

export type PackErrors = { quantity?: DraftError; value?: DraftError; label?: DraftError }

export type DraftProblems = {
  /** By pack row key. */
  packs: Map<number, PackErrors>
  /** Problems with the offer as a whole, in the order the panel shows them. */
  offer: DraftError[]
  lists: Partial<Record<ResourceList, DraftError>>
}

export type DraftCheck = { ok: true; config: OfferConfig } | { ok: false; problems: DraftProblems }

const emptyRow = (key: number): PackRow => ({ key, quantity: "", value: "" })

/** A new offer starts with one empty percentage pack row and counts a product's variants together. */
export const emptyDraft = (): OfferDraft => ({
  discountType: "percentage",
  packs: [emptyRow(0)],
  count: "product",
  defaultKey: null,
  includeCollections: [],
  includeProducts: [],
  excludeCollections: [],
  excludeProducts: []
})

/** Builds the draft for a saved offer. `titles` holds what the Admin API returned for its IDs; IDs it lacks were deleted. */
export function draftFromConfig(
  config: OfferConfig,
  titles: ReadonlyMap<string, string>,
  popularLabel: string
): OfferDraft {
  const resources = (ids: readonly string[]) =>
    ids.flatMap((id) => {
      const title = titles.get(id)
      return title === undefined ? [] : [{ id, title }]
    })
  const keyOf = (quantity: number | null) => {
    const index = config.packs.findIndex((pack) => pack.quantity === quantity)
    return index === -1 ? null : index
  }
  return {
    discountType: discountTypeOf(config.packs),
    packs: config.packs.map((pack, key) => ({
      key,
      label: pack.label ?? (config.popularQuantity === pack.quantity ? popularLabel : undefined),
      quantity: String(pack.quantity),
      value: isAmountPack(pack) ? pack.amount.toFixed(2) : String(pack.percent)
    })),
    count: config.count,
    defaultKey: keyOf(config.defaultQuantity),
    singleLabel: config.singleLabel,
    includeCollections: resources(config.includeCollectionIds),
    includeProducts: resources(config.includeProductIds),
    excludeCollections: resources(config.excludeCollectionIds),
    excludeProducts: resources(config.excludeProductIds)
  }
}

/** Every collection and product ID an offer names, to look up their titles. */
export const configResourceIds = (config: OfferConfig) => [
  ...config.includeCollectionIds,
  ...config.includeProductIds,
  ...config.excludeCollectionIds,
  ...config.excludeProductIds
]

/** A row added after the others, preselecting nothing. */
export const addPackRow = (draft: OfferDraft): OfferDraft => ({
  ...draft,
  packs: [...draft.packs, emptyRow(Math.max(-1, ...draft.packs.map((row) => row.key)) + 1)]
})

/** Removing a row also removes its own label. */
export const removePackRow = (draft: OfferDraft, key: number): OfferDraft => ({
  ...draft,
  packs: draft.packs.filter((row) => row.key !== key),
  defaultKey: draft.defaultKey === key ? null : draft.defaultKey
})

const wholeNumber = (value: string) => (/^\d+$/.test(value.trim()) ? Number(value) : Number.NaN)

/** An amount as staff type it, such as 2, 2.5 or 2.50. A third decimal place isn't a valid amount. */
const money = (value: string) => (/^\d+(\.\d{1,2})?$/.test(value.trim()) ? Number(value) : Number.NaN)

/** The pack a row describes, valid or not: checkDraft reports what's wrong with it. */
function rowPack(row: PackRow, discountType: DiscountType): Pack {
  const label = row.label?.trim()
  const details = { quantity: wholeNumber(row.quantity), ...(label ? { label } : {}) }
  return discountType === "amount"
    ? { ...details, amount: money(row.value) }
    : { ...details, percent: wholeNumber(row.value) }
}

const isValidPackValue = (pack: Pack, currency: string) =>
  isAmountPack(pack)
    ? isValidPackAmount(pack.amount) && (currencyPrecision(currency) !== 0 || Number.isInteger(pack.amount))
    : isValidPackPercent(pack.percent)

/** The packs a draft's rows already describe, so the preview can show them before the offer is complete. */
export function previewPacks(draft: OfferDraft, currency = ""): Pack[] {
  const packs: Pack[] = []
  for (const row of draft.packs) {
    const pack = rowPack(row, draft.discountType)
    if (
      isValidPackQuantity(pack.quantity) &&
      isValidPackValue(pack, currency) &&
      !packs.some((p) => p.quantity === pack.quantity)
    ) {
      packs.push(pack)
    }
  }
  return packs
}

/** Checks a draft and, when it's a complete offer, gives the config to save, with packs from smallest to biggest. */
export function checkDraft(draft: OfferDraft, currency = ""): DraftCheck {
  const problems: DraftProblems = { packs: new Map(), offer: [], lists: {} }

  const packs = draft.packs.map((row) => rowPack(row, draft.discountType))
  draft.packs.forEach((row, index) => {
    const pack = packs[index]
    const { quantity } = pack
    const errors: PackErrors = {}
    if (!isValidPackQuantity(quantity)) {
      errors.quantity = "packQuantity"
    } else if (packs.findIndex((pack) => pack.quantity === quantity) !== index) {
      errors.quantity = "packRepeated"
    }
    if (!isValidPackValue(pack, currency)) {
      const amountError = currencyPrecision(currency) === 0 ? "wholeAmount" : "packAmount"
      errors.value = draft.discountType === "amount" ? amountError : "packPercent"
    }
    if (pack.label && !isPackLabel(pack.label)) {
      errors.label = "packLabel"
    }
    if (errors.quantity || errors.value || errors.label) {
      problems.packs.set(row.key, errors)
    }
  })
  if (draft.packs.length === 0) {
    problems.offer.push("noPacks")
  }
  if (draft.includeCollections.length === 0 && draft.includeProducts.length === 0) {
    problems.offer.push("noTargets")
  }
  for (const list of ["includeCollections", "excludeCollections"] as const) {
    if (draft[list].length > maxCollectionsPerList) {
      problems.lists[list] = "tooManyCollections"
    }
  }

  const quantityOf = (key: number | null) => {
    const index = draft.packs.findIndex((row) => row.key === key)
    return index === -1 ? null : packs[index].quantity
  }
  const singleLabel = draft.singleLabel?.trim()
  if (singleLabel && !isPackLabel(singleLabel)) {
    problems.offer.push("packLabel")
  }
  const config: OfferConfig = {
    packs: [...packs].sort((a, b) => a.quantity - b.quantity),
    count: draft.count,
    defaultQuantity: quantityOf(draft.defaultKey),
    popularQuantity: null,
    ...(singleLabel ? { singleLabel } : {}),
    includeCollectionIds: draft.includeCollections.map(({ id }) => id),
    includeProductIds: draft.includeProducts.map(({ id }) => id),
    excludeCollectionIds: draft.excludeCollections.map(({ id }) => id),
    excludeProductIds: draft.excludeProducts.map(({ id }) => id)
  }
  if (!offerFits(config)) {
    problems.offer.push("tooLarge")
  }

  const ok = problems.packs.size === 0 && problems.offer.length === 0 && Object.keys(problems.lists).length === 0
  return ok ? { ok, config } : { ok, problems }
}
