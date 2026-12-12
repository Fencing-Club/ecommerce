import {
  isValidPackPercent,
  isValidPackQuantity,
  maxCollectionsPerList,
  maxOfferBytes,
  maxPackLabelLength,
  type OfferConfig,
  type PackCount
} from "../../../shared/offer"

/** A collection or product the offer names, with the title the panel shows for it. */
export type Resource = { id: string; title: string }

/** A pack row as staff type it. `key` keeps a row's fields in place while rows are added and removed. */
export type PackRow = { key: number; quantity: string; percent: string; label: string }

export const resourceLists = ["includeCollections", "includeProducts", "excludeCollections", "excludeProducts"] as const
export type ResourceList = (typeof resourceLists)[number]

/** The offer as the settings panel edits it. `defaultKey` is the row product pages preselect, or null for none. */
export type OfferDraft = { packs: PackRow[]; count: PackCount; defaultKey: number | null } & Record<
  ResourceList,
  Resource[]
>

/** Each problem names its message in the panel's locale file, under `errors`. */
export type DraftError =
  | "packQuantity"
  | "packPercent"
  | "packRepeated"
  | "packLabel"
  | "noPacks"
  | "noTargets"
  | "tooManyCollections"
  | "tooLarge"

export type PackErrors = { quantity?: DraftError; percent?: DraftError; label?: DraftError }

export type DraftProblems = {
  /** By pack row key. */
  packs: Map<number, PackErrors>
  /** Problems with the offer as a whole, in the order the panel shows them. */
  offer: DraftError[]
  lists: Partial<Record<ResourceList, DraftError>>
}

export type DraftCheck = { ok: true; config: OfferConfig } | { ok: false; problems: DraftProblems }

/** A new offer starts with one empty pack row and counts a product's variants together. */
export const emptyDraft = (): OfferDraft => ({
  packs: [{ key: 0, quantity: "", percent: "", label: "" }],
  count: "product",
  defaultKey: null,
  includeCollections: [],
  includeProducts: [],
  excludeCollections: [],
  excludeProducts: []
})

/** Builds the draft for a saved offer. `titles` holds what the Admin API returned for its IDs; IDs it lacks were deleted. */
export function draftFromConfig(config: OfferConfig, titles: ReadonlyMap<string, string>): OfferDraft {
  const resources = (ids: readonly string[]) =>
    ids.flatMap((id) => {
      const title = titles.get(id)
      return title === undefined ? [] : [{ id, title }]
    })
  const defaultIndex = config.packs.findIndex((pack) => pack.quantity === config.defaultQuantity)
  return {
    packs: config.packs.map((pack, key) => ({
      key,
      quantity: String(pack.quantity),
      percent: String(pack.percent),
      label: pack.label
    })),
    count: config.count,
    defaultKey: defaultIndex === -1 ? null : defaultIndex,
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
  packs: [
    ...draft.packs,
    { key: Math.max(-1, ...draft.packs.map((row) => row.key)) + 1, quantity: "", percent: "", label: "" }
  ]
})

/** Removing the preselected row leaves no pack preselected. */
export const removePackRow = (draft: OfferDraft, key: number): OfferDraft => ({
  ...draft,
  packs: draft.packs.filter((row) => row.key !== key),
  defaultKey: draft.defaultKey === key ? null : draft.defaultKey
})

const wholeNumber = (value: string) => (/^\d+$/.test(value.trim()) ? Number(value) : Number.NaN)

/** Checks a draft and, when it's a complete offer, gives the config to save, with packs from smallest to biggest. */
export function checkDraft(draft: OfferDraft): DraftCheck {
  const problems: DraftProblems = { packs: new Map(), offer: [], lists: {} }

  const packs = draft.packs.map((row) => ({
    quantity: wholeNumber(row.quantity),
    percent: wholeNumber(row.percent),
    label: row.label.trim()
  }))
  draft.packs.forEach((row, index) => {
    const { quantity, percent, label } = packs[index]
    const errors: PackErrors = {}
    if (!isValidPackQuantity(quantity)) {
      errors.quantity = "packQuantity"
    } else if (packs.findIndex((pack) => pack.quantity === quantity) !== index) {
      errors.quantity = "packRepeated"
    }
    if (!isValidPackPercent(percent)) {
      errors.percent = "packPercent"
    }
    if (label.length > maxPackLabelLength) {
      errors.label = "packLabel"
    }
    if (errors.quantity || errors.percent || errors.label) {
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

  const defaultIndex = draft.packs.findIndex((row) => row.key === draft.defaultKey)
  const config: OfferConfig = {
    packs: [...packs].sort((a, b) => a.quantity - b.quantity),
    count: draft.count,
    defaultQuantity: defaultIndex === -1 ? null : packs[defaultIndex].quantity,
    includeCollectionIds: draft.includeCollections.map(({ id }) => id),
    includeProductIds: draft.includeProducts.map(({ id }) => id),
    excludeCollectionIds: draft.excludeCollections.map(({ id }) => id),
    excludeProductIds: draft.excludeProducts.map(({ id }) => id)
  }
  if (new TextEncoder().encode(JSON.stringify(config)).length > maxOfferBytes) {
    problems.offer.push("tooLarge")
  }

  const ok = problems.packs.size === 0 && problems.offer.length === 0 && Object.keys(problems.lists).length === 0
  return ok ? { ok, config } : { ok, problems }
}
