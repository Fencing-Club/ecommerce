import type { Api } from "@shopify/ui-extensions/admin.discount-details.function-settings.render"
import { useEffect, useRef, useState } from "preact/hooks"
import { type BundleDiscount, fetchBundleDiscounts, fetchTitles, numericId, request } from "../../../shared/adminApi"
import {
  isPackCount,
  isValidPackPercent,
  isValidPackQuantity,
  maxPackLabelLength,
  offerConfigMetafield,
  type Pack,
  packCounts,
  parseOfferConfig,
  sharedTargets
} from "../../../shared/offer"
import { type Money, PackPriceTable, type Translate } from "../../../shared/PackPriceTable"
import { liveOffers, syncStorefrontOffers } from "../../../shared/storefrontOffers"
import {
  addPackRow,
  checkDraft,
  configResourceIds,
  type DraftError,
  draftFromConfig,
  emptyDraft,
  type OfferDraft,
  type PackRow,
  removePackRow,
  type Resource,
  type ResourceList
} from "./offerDraft"

/** How often, and how many times, the storefront sync checks whether a save has landed: half a minute in all. */
const savePollMs = 2000
const savePollAttempts = 15

async function loadDraft(api: Api): Promise<OfferDraft> {
  const stored = api.data.metafields.find(({ key }) => key === offerConfigMetafield.key)
  if (!stored) {
    return emptyDraft()
  }
  let value: unknown
  try {
    value = JSON.parse(stored.value)
  } catch {
    return emptyDraft()
  }
  const config = parseOfferConfig(value)
  if (!config) {
    return emptyDraft()
  }
  return draftFromConfig(config, await fetchTitles(api.query, configResourceIds(config)))
}

/** The fields the admin compares to tell whether the panel has unsaved changes. */
const draftValue = (draft: OfferDraft) =>
  JSON.stringify({
    ...draft,
    packs: draft.packs.map(({ quantity, percent, label }) => [quantity, percent, label])
  })

const isThisDiscount = (discountId: string, discount: BundleDiscount) =>
  numericId(discountId) === numericId(discount.id) || numericId(discountId) === numericId(discount.discountId)

/**
 * The admin saves the discount only after the panel's submit resolves. This waits for the submitted offer to land, on
 * this discount or on the one the save creates, and gives the discounts it read then. After half a minute it gives
 * whatever Shopify has.
 */
async function waitForSave(api: Api, before: readonly BundleDiscount[], submitted: string) {
  const previous = before.find((discount) => isThisDiscount(api.data.id, discount))
  const hasSubmitted = (discount: BundleDiscount) => JSON.stringify(discount.config) === submitted
  const landed = (discount: BundleDiscount) =>
    api.data.id
      ? isThisDiscount(api.data.id, discount) &&
        hasSubmitted(discount) &&
        (!previous || !hasSubmitted(previous) || discount.updatedAt !== previous.updatedAt)
      : hasSubmitted(discount) && !before.some(({ id }) => id === discount.id)
  for (let attempt = 0; attempt < savePollAttempts; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, savePollMs))
    const listed = await fetchBundleDiscounts(api.query).catch(() => undefined)
    if (listed?.some(landed)) {
      return listed
    }
  }
  return fetchBundleDiscounts(api.query)
}

/** The packs a draft's rows already describe, so the preview can show them before the offer is complete. */
function previewPacks(draft: OfferDraft): Pack[] {
  const packs: Pack[] = []
  for (const row of draft.packs) {
    const quantity = Number(row.quantity)
    const percent = Number(row.percent)
    if (isValidPackQuantity(quantity) && isValidPackPercent(percent) && !packs.some((p) => p.quantity === quantity)) {
      packs.push({ quantity, percent, label: row.label.trim() })
    }
  }
  return packs
}

type SampleProduct = { title: string; price: Money }
type PriceRange = { priceRangeV2: { minVariantPrice: { amount: string; currencyCode: string } } }
type ProductPrice = { title: string } & PriceRange
type SampleData = {
  product?: ProductPrice | null
  collection?: { products: { nodes: ProductPrice[] } } | null
}

const priceFields = `
  title
  priceRangeV2 {
    minVariantPrice {
      amount
      currencyCode
    }
  }
`

const productSampleQuery = `#graphql
  query PreviewProduct($id: ID!) {
    product(id: $id) {
      ${priceFields}
    }
  }
`

const collectionSampleQuery = `#graphql
  query PreviewCollectionProduct($id: ID!) {
    collection(id: $id) {
      products(first: 1) {
        nodes {
          ${priceFields}
        }
      }
    }
  }
`

/** The product the preview prices: the offer's first product, or else the first product in its first collection. */
async function fetchSampleProduct(api: Api, productId?: string, collectionId?: string) {
  const id = productId ?? collectionId
  if (!id) {
    return undefined
  }
  const data = await request<SampleData>(api.query, productId ? productSampleQuery : collectionSampleQuery, { id })
  const product = data.product ?? data.collection?.products.nodes[0]
  if (!product) {
    return undefined
  }
  const { amount, currencyCode } = product.priceRangeV2.minVariantPrice
  return { title: product.title, price: { amount: Number(amount), currencyCode } }
}

/** Edits one Bundle and save offer: its packs, how items count toward them, and the products it covers. */
export function BundleOfferSettings({ api }: { api: Api }) {
  const t: Translate = (key, options) => api.i18n.translate(key, options)
  const money = ({ amount, currencyCode }: Money) => api.i18n.formatCurrency(amount, { currency: currencyCode })
  const [saved, setSaved] = useState<OfferDraft>()
  const [draft, setDraft] = useState<OfferDraft>()
  /** Set by a save that failed its checks: the pack rows it checked. Rows added since show no errors until the next save. */
  const [checkedRows, setCheckedRows] = useState<ReadonlySet<number>>()
  /** A storefront sync to run: on opening, then after each save with the offer submitted. */
  const [syncRequest, setSyncRequest] = useState<{ submitted?: string }>({})
  const [syncFailed, setSyncFailed] = useState(false)
  const [discounts, setDiscounts] = useState<BundleDiscount[]>([])
  const discountsRef = useRef<BundleDiscount[]>([])
  const [sample, setSample] = useState<SampleProduct | "loading">()
  const [method, setMethod] = useState(api.discounts.discountMethod.value)

  // Merchants switch between a code and an automatic discount above the panel while it's open.
  useEffect(() => api.discounts.discountMethod.subscribe(setMethod), [api])

  useEffect(() => {
    void loadDraft(api).then((loaded) => {
      setSaved(loaded)
      setDraft(loaded)
    })
    const classes = api.discounts.discountClasses.value
    if (classes.length !== 1 || classes[0] !== "product") {
      api.discounts.updateDiscountClasses(["product"])
    }
  }, [api])

  useEffect(() => {
    const { submitted } = syncRequest
    const listing =
      submitted === undefined ? fetchBundleDiscounts(api.query) : waitForSave(api, discountsRef.current, submitted)
    void listing
      .then(async (listed) => {
        discountsRef.current = listed
        setDiscounts(listed)
        await syncStorefrontOffers(api.query, listed)
        setSyncFailed(false)
      })
      .catch(() => setSyncFailed(true))
  }, [api, syncRequest])

  // The first product and collection decide the sample, so only they refetch it.
  const sampleProductId = draft?.includeProducts[0]?.id
  const sampleCollectionId = draft?.includeCollections[0]?.id
  useEffect(() => {
    let current = true
    setSample("loading")
    void fetchSampleProduct(api, sampleProductId, sampleCollectionId)
      .catch(() => undefined)
      .then((product) => {
        if (current) {
          setSample(product)
        }
      })
    return () => {
      current = false
    }
  }, [api, sampleProductId, sampleCollectionId])

  if (!saved || !draft) {
    return <s-text>{t("loading")}</s-text>
  }

  const check = checkDraft(draft)
  const problems = checkedRows && !check.ok ? check.problems : undefined
  const problemText = (error: DraftError | undefined) => (error ? t(`errors.${error}`) : undefined)
  const update = (changes: Partial<OfferDraft>) => setDraft({ ...draft, ...changes })
  const setList = (list: ResourceList, resources: Resource[]) => setDraft({ ...draft, [list]: resources })
  const updatePack = (key: number, changes: Partial<PackRow>) =>
    update({ packs: draft.packs.map((row) => (row.key === key ? { ...row, ...changes } : row)) })

  const targets = {
    includeCollectionIds: draft.includeCollections.map(({ id }) => id),
    includeProductIds: draft.includeProducts.map(({ id }) => id)
  }
  const titles = new Map([...draft.includeCollections, ...draft.includeProducts].map(({ id, title }) => [id, title]))
  const overlaps = liveOffers(discounts)
    .filter(({ discount }) => !isThisDiscount(api.data.id, discount))
    .map(({ discount, offer }) => ({
      id: discount.id,
      title: discount.title,
      shared: sharedTargets(targets, offer)
    }))
    .filter(({ shared }) => shared.length > 0)

  async function choose(list: ResourceList) {
    if (!draft) {
      return
    }
    const selection = await api.resourcePicker({
      type: list.endsWith("Collections") ? "collection" : "product",
      action: "select",
      multiple: true,
      filter: { variants: false },
      selectionIds: draft[list].map(({ id }) => ({ id }))
    })
    if (selection) {
      setList(
        list,
        selection.map(({ id, title }) => ({ id, title }))
      )
    }
  }

  async function save() {
    if (!draft) {
      return
    }
    const result = checkDraft(draft)
    if (!result.ok) {
      setCheckedRows(new Set(draft.packs.map(({ key }) => key)))
      throw new Error(t("errors.summary"))
    }
    const change = await api.applyMetafieldChange({
      type: "updateMetafield",
      ...offerConfigMetafield,
      value: JSON.stringify(result.config),
      valueType: "json"
    })
    if (change.type === "error") {
      throw new Error(change.message)
    }
    setSaved(draft)
    setCheckedRows(undefined)
    setSyncRequest({ submitted: JSON.stringify(result.config) })
  }

  const resourceList = (list: ResourceList) => (
    <ResourcePickerList
      t={t}
      kind={list.endsWith("Collections") ? "collections" : "products"}
      resources={draft[list]}
      error={problemText(problems?.lists[list])}
      onChoose={() => void choose(list)}
      onRemove={(id) =>
        setList(
          list,
          draft[list].filter((resource) => resource.id !== id)
        )
      }
    />
  )

  const packName = (row: PackRow, index: number) =>
    isValidPackQuantity(Number(row.quantity))
      ? t("packs.name", { quantity: Number(row.quantity) })
      : t("packs.unnamed", { number: index + 1 })

  return (
    <s-function-settings
      onSubmit={(event) => event.waitUntil?.(save())}
      onReset={() => {
        setDraft(saved)
        setCheckedRows(undefined)
      }}
    >
      <s-box display="none">
        <s-text-field
          label={t("name")}
          labelAccessibilityVisibility="exclusive"
          name="offer"
          value={draftValue(draft)}
          defaultValue={draftValue(saved)}
        />
      </s-box>
      <s-query-container>
        <s-stack gap="base">
          {method === "code" ? (
            <s-banner tone="warning" heading={t("method.heading")}>
              {t("method.body")}
            </s-banner>
          ) : null}
          {syncFailed ? (
            <s-banner tone="warning" heading={t("sync.heading")}>
              {t("sync.body")}
            </s-banner>
          ) : null}
          {problems?.offer.map((error) => (
            <s-banner key={error} tone="critical">
              {t(`errors.${error}`)}
            </s-banner>
          ))}
          {overlaps.length > 0 ? (
            <s-banner tone="warning" heading={t("overlap.heading")}>
              <s-stack gap="small">
                {overlaps.map(({ id, title, shared }) => (
                  <s-paragraph key={id}>
                    {t("overlap.offer", {
                      offer: title,
                      targets: shared.map((target) => titles.get(target) ?? "").join(", ")
                    })}
                  </s-paragraph>
                ))}
                <s-paragraph>{t("overlap.body")}</s-paragraph>
              </s-stack>
            </s-banner>
          ) : null}

          <s-section heading={t("packs.heading")}>
            <s-stack gap="large-100">
              {draft.packs.map((row, index) => {
                const savedRow = saved.packs.find(({ key }) => key === row.key)
                const errors = checkedRows?.has(row.key) ? problems?.packs.get(row.key) : undefined
                // Wide panels keep a pack on one line; narrow ones stack its fields so each label fits.
                return (
                  <s-grid key={row.key} gridTemplateColumns="1fr auto" gap="base" alignItems="start">
                    <s-grid gridTemplateColumns="@container (inline-size > 460px) 1fr 1fr 1.4fr, 1fr" gap="base">
                      <s-number-field
                        label={t("packs.quantity")}
                        value={row.quantity}
                        defaultValue={savedRow?.quantity ?? ""}
                        min={2}
                        step={1}
                        inputMode="numeric"
                        error={problemText(errors?.quantity)}
                        onInput={(event) => updatePack(row.key, { quantity: event.currentTarget.value })}
                      />
                      <s-number-field
                        label={t("packs.percent")}
                        value={row.percent}
                        defaultValue={savedRow?.percent ?? ""}
                        min={1}
                        max={99}
                        step={1}
                        inputMode="numeric"
                        suffix="%"
                        error={problemText(errors?.percent)}
                        onInput={(event) => updatePack(row.key, { percent: event.currentTarget.value })}
                      />
                      <s-text-field
                        label={t("packs.label")}
                        value={row.label}
                        defaultValue={savedRow?.label ?? ""}
                        maxLength={maxPackLabelLength}
                        error={problemText(errors?.label)}
                        onInput={(event) => updatePack(row.key, { label: event.currentTarget.value })}
                      />
                    </s-grid>
                    <s-box paddingBlockStart="large-100">
                      <s-button
                        variant="tertiary"
                        icon="delete"
                        accessibilityLabel={t("packs.remove", { pack: packName(row, index) })}
                        onClick={() => setDraft(removePackRow(draft, row.key))}
                      />
                    </s-box>
                  </s-grid>
                )
              })}
              <s-stack direction="inline">
                <s-button icon="plus" onClick={() => setDraft(addPackRow(draft))}>
                  {t("packs.add")}
                </s-button>
              </s-stack>
              <s-divider />
              <s-select
                label={t("preselect.label")}
                details={t("preselect.details")}
                value={draft.defaultKey === null ? "" : String(draft.defaultKey)}
                onChange={(event) => {
                  const { value } = event.currentTarget
                  update({ defaultKey: value === "" ? null : Number(value) })
                }}
              >
                <s-option value="">{t("preselect.none")}</s-option>
                {draft.packs.map((row, index) => (
                  <s-option key={row.key} value={String(row.key)}>
                    {packName(row, index)}
                  </s-option>
                ))}
              </s-select>
              <s-choice-list
                name="count"
                label={t("count.label")}
                values={[draft.count]}
                onChange={(event) => {
                  const [count] = event.currentTarget.values
                  if (isPackCount(count)) {
                    update({ count })
                  }
                }}
              >
                {packCounts.map((count) => (
                  <s-choice key={count} value={count} defaultSelected={saved.count === count}>
                    {t(`count.${count}.label`)}
                    <s-text slot="details">{t(`count.${count}.details`)}</s-text>
                  </s-choice>
                ))}
              </s-choice-list>
            </s-stack>
          </s-section>

          <s-section heading={t("include.heading")}>
            <s-stack gap="base">
              {resourceList("includeCollections")}
              {resourceList("includeProducts")}
            </s-stack>
          </s-section>
          <s-section heading={t("exclude.heading")}>
            <s-stack gap="base">
              {resourceList("excludeCollections")}
              {resourceList("excludeProducts")}
            </s-stack>
          </s-section>

          <s-section heading={t("preview.heading")}>
            <PackPreview
              t={t}
              money={money}
              sample={sample}
              packs={previewPacks(draft)}
              defaultQuantity={Number(draft.packs.find(({ key }) => key === draft.defaultKey)?.quantity ?? Number.NaN)}
            />
          </s-section>
        </s-stack>
      </s-query-container>
    </s-function-settings>
  )
}

type PackPreviewProps = {
  t: Translate
  money: (money: Money) => string
  sample: SampleProduct | "loading" | undefined
  packs: Pack[]
  /** NaN when no pack is preselected. */
  defaultQuantity: number
}

/** What each pack costs for one of the offer's products, as product pages will show it. */
function PackPreview({ t, money, sample, packs, defaultQuantity }: PackPreviewProps) {
  if (sample === "loading") {
    return <s-spinner accessibilityLabel={t("preview.loading")} />
  }
  if (!sample) {
    return <s-paragraph color="subdued">{t("preview.noProduct")}</s-paragraph>
  }
  if (packs.length === 0) {
    return <s-paragraph color="subdued">{t("preview.noPacks")}</s-paragraph>
  }
  return (
    <s-stack gap="base">
      <s-paragraph color="subdued">
        {t("preview.intro", { product: sample.title, price: money(sample.price) })}
      </s-paragraph>
      <PackPriceTable t={t} money={money} packs={packs} unitPrice={sample.price} defaultQuantity={defaultQuantity} />
    </s-stack>
  )
}

type ResourcePickerListProps = {
  t: Translate
  kind: "collections" | "products"
  resources: Resource[]
  error: string | undefined
  onChoose: () => void
  onRemove: (id: string) => void
}

/** A list of collections or products, each linked to its admin page, with a picker to change it. */
function ResourcePickerList({ t, kind, resources, error, onChoose, onRemove }: ResourcePickerListProps) {
  return (
    <s-stack gap="small">
      <s-stack direction="inline" justifyContent="space-between" alignItems="center" gap="base">
        <s-text type="strong">{t(`${kind}.label`)}</s-text>
        <s-button onClick={onChoose}>{t(`${kind}.choose`)}</s-button>
      </s-stack>
      {resources.map((resource) => (
        <s-stack key={resource.id} direction="inline" justifyContent="space-between" alignItems="center" gap="base">
          <s-link href={`shopify://admin/${kind}/${numericId(resource.id)}`} target="_blank">
            {resource.title}
          </s-link>
          <s-button
            variant="tertiary"
            icon="x"
            accessibilityLabel={t("remove", { title: resource.title })}
            onClick={() => onRemove(resource.id)}
          />
        </s-stack>
      ))}
      {error ? <s-text tone="critical">{error}</s-text> : null}
    </s-stack>
  )
}
