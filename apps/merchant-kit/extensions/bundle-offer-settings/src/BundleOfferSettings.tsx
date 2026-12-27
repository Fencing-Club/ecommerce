import type { Api as ShopifyApi } from "@shopify/ui-extensions/admin.discount-details.function-settings.render"
import { useEffect, useRef, useState } from "preact/hooks"
import {
  type BundleDiscount,
  fetchBundleDiscounts,
  fetchTitles,
  numericId,
  request,
  waitForDiscounts
} from "../../../shared/adminApi"
import { publishedBundleCollections } from "../../../shared/bundleCollections"
import type { Money } from "../../../shared/bundleMoney"
import {
  fetchMembers,
  datesMeet,
  freePacks,
  maxMembers,
  type Member,
  resolveConflict,
  scopeCollections
} from "../../../shared/coverage"
import {
  discountTypes,
  isDiscountType,
  isPackCount,
  isValidPackQuantity,
  maxPackAmount,
  maxPackLabelLength,
  maxPackPercent,
  minPackPercent,
  offerConfigMetafield,
  type Pack,
  packCounts,
  offerCovers,
  type OfferScope,
  parseOfferConfig
} from "../../../shared/offer"
import { PackPriceTable } from "../../../shared/PackPriceTable"
import { hasLowerSaving } from "../../../shared/preview"
import { type LiveOffer, liveOffers, syncStorefrontOffers } from "../../../shared/storefrontOffers"
import { connectSyncWorker } from "../../../shared/syncWorker"
import type { Translate } from "../../../shared/translate"
import {
  addPackRow,
  checkDraft,
  configResourceIds,
  type DraftError,
  draftFromConfig,
  emptyDraft,
  type OfferDraft,
  type PackRow,
  previewPacks,
  removePackRow,
  type Resource,
  type ResourceList
} from "./offerDraft"

/** How long the coverage check waits after the last change to the offer's products before it reads them. */
const overlapDelayMs = 500

/** From this panel width, in pixels, a pack's fields sit on one line. */
const widePacks = 500

/** The fields this settings panel reads from Shopify’s discount editor. */
type Api = Pick<ShopifyApi, "query" | "applyMetafieldChange" | "resourcePicker"> & {
  data: { id: string; metafields: Pick<ShopifyApi["data"]["metafields"][number], "key" | "value">[] }
  auth: Pick<ShopifyApi["auth"], "idToken">
  i18n: Pick<ShopifyApi["i18n"], "formatCurrency"> & { translate: Translate }
  discounts: Pick<ShopifyApi["discounts"], "updateDiscountClasses"> & {
    discountMethod: Pick<ShopifyApi["discounts"]["discountMethod"], "value" | "subscribe">
    discountClasses: Pick<ShopifyApi["discounts"]["discountClasses"], "value">
  }
}

/** An overlap banner names this many products, then says how many more. */
const namedProducts = 3

/** Another live offer and the products it shares with this one. */
type SharedProducts = { offer: LiveOffer; products: Member[] }

/**
 * What the store has for this offer: every product it includes, with their collections (`members`), the ones it
 * covers once exclusions are taken out, and the other offers that cover some of those too.
 */
type Coverage = { hiddenCollections?: boolean; members: Member[]; covered: Member[]; shared: SharedProducts[] }

const noCoverage: Coverage = { members: [], covered: [], shared: [] }

const ids = (resources: readonly Resource[]) => resources.map(({ id }) => id)

/** The collections and products a draft includes and excludes. */
const draftScope = (draft: OfferDraft): OfferScope => ({
  includeCollectionIds: ids(draft.includeCollections),
  includeProductIds: ids(draft.includeProducts),
  excludeCollectionIds: ids(draft.excludeCollections),
  excludeProductIds: ids(draft.excludeProducts)
})

async function loadDraft(api: Api): Promise<OfferDraft> {
  const stored = api.data.metafields.find(({ key }) => key === offerConfigMetafield.key)
  if (!stored) {
    return emptyDraft()
  }
  let value: unknown
  try {
    value = JSON.parse(stored.value)
  } catch {
    throw new Error("Invalid offer JSON")
  }
  const config = parseOfferConfig(value)
  if (!config) {
    throw new Error("Invalid offer configuration")
  }
  return draftFromConfig(
    config,
    await fetchTitles(api.query, configResourceIds(config)),
    api.i18n.translate("prices.popular")
  )
}

/** The fields the admin compares to tell whether the panel has unsaved changes. */
const draftValue = (draft: OfferDraft) =>
  JSON.stringify({
    ...draft,
    packs: draft.packs.map(({ quantity, value, label }) => [quantity, value, label?.trim() || ""])
  })

const isThisDiscount = (discountId: string, discount: BundleDiscount) =>
  numericId(discountId) === numericId(discount.id) || numericId(discountId) === numericId(discount.discountId)

/**
 * The admin saves the discount only after the panel's submit resolves. This waits for the submitted offer to land, on
 * this discount or on the one the save creates, and gives the discounts it read then. After half a minute it gives
 * whatever Shopify has.
 */
function waitForSave(api: Api, before: readonly BundleDiscount[], submitted: string) {
  const previous = before.find((discount) => isThisDiscount(api.data.id, discount))
  const hasSubmitted = (discount: BundleDiscount) => JSON.stringify(discount.config) === submitted
  const landed = (discount: BundleDiscount) =>
    api.data.id
      ? isThisDiscount(api.data.id, discount) &&
        hasSubmitted(discount) &&
        (!previous || !hasSubmitted(previous) || discount.updatedAt !== previous.updatedAt)
      : hasSubmitted(discount) && !before.some(({ id }) => id === discount.id)
  return waitForDiscounts(api.query, (listed) => listed.some(landed))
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
export function BundleOfferSettings({ api, workerOrigin }: { api: Api; workerOrigin?: string }) {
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
  const [currency, setCurrency] = useState<string>()
  const [method, setMethod] = useState(api.discounts.discountMethod.value)
  /** How many shared products the last "Remove them" took out, until the offer is saved or reset. */
  const [removedCount, setRemovedCount] = useState<number>()
  /** Undefined while the panel reads what the offer covers, or when it couldn't. */
  const [coverage, setCoverage] = useState<Coverage>()
  const [loadFailed, setLoadFailed] = useState(false)
  const [retry, setRetry] = useState(0)
  const [coverageFailed, setCoverageFailed] = useState(false)
  const [pickerFailed, setPickerFailed] = useState(false)
  const [saveFailed, setSaveFailed] = useState(false)
  const [showExcludes, setShowExcludes] = useState(false)

  useEffect(() => {
    if (draft?.discountType !== "amount" || currency) {
      return
    }
    let current = true
    void request<{ shop: { currencyCode: string } }>(
      api.query,
      `#graphql
      query BundleCurrency { shop { currencyCode } }
    `
    )
      .then(({ shop }) => {
        if (current) {
          setCurrency(shop.currencyCode)
        }
      })
      .catch(() => undefined)
    return () => {
      current = false
    }
  }, [api, draft?.discountType, currency])

  // Merchants switch between a code and an automatic discount above the panel while it's open.
  useEffect(() => api.discounts.discountMethod.subscribe(setMethod), [api])

  // Keeps the shop connected to the sync Worker. The Offers page reports when it can't be reached.
  useEffect(() => {
    if (workerOrigin) {
      void connectSyncWorker(api.auth.idToken, workerOrigin).catch(() => undefined)
    }
  }, [api, workerOrigin])

  useEffect(() => {
    let current = true
    setLoadFailed(false)
    void loadDraft(api)
      .then((loaded) => {
        if (!current) {
          return
        }
        setSaved(loaded)
        setDraft(loaded)
      })
      .catch(() => {
        if (current) {
          setLoadFailed(true)
        }
      })
    const classes = api.discounts.discountClasses.value
    if (classes.length !== 1 || classes[0] !== "product") {
      api.discounts.updateDiscountClasses(["product"])
    }
    return () => {
      current = false
    }
  }, [api, retry])

  useEffect(() => {
    let current = true
    const { submitted } = syncRequest
    const listing =
      submitted === undefined ? fetchBundleDiscounts(api.query) : waitForSave(api, discountsRef.current, submitted)
    void listing
      .then(async (listed) => {
        if (!current) {
          return
        }
        discountsRef.current = listed
        setDiscounts(listed)
        await syncStorefrontOffers(api.query, listed)
        if (current) {
          setSyncFailed(false)
        }
      })
      .catch(() => {
        if (current) {
          setSyncFailed(true)
        }
      })
    return () => {
      current = false
    }
  }, [api, syncRequest])

  // The preview prices the first product that gets the discount. Until the panel knows which those are, it uses the
  // first product picked, or the first product in the first collection.
  const fallbackProductId = draft?.includeProducts[0]?.id
  const sampleProductId = coverage ? coverage.covered[0]?.id : fallbackProductId
  const sampleCollectionId = coverage || fallbackProductId ? undefined : draft?.includeCollections[0]?.id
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

  // Pack edits keep these lists as they are, so only a change to the products covered reads them again.
  const includeCollections = draft?.includeCollections
  const includeProducts = draft?.includeProducts
  const excludeCollections = draft?.excludeCollections
  const excludeProducts = draft?.excludeProducts
  useEffect(() => {
    if (!includeCollections || !includeProducts || !excludeCollections || !excludeProducts) {
      return
    }
    const scope: OfferScope = {
      includeCollectionIds: ids(includeCollections),
      includeProductIds: ids(includeProducts),
      excludeCollectionIds: ids(excludeCollections),
      excludeProductIds: ids(excludeProducts)
    }
    // Offers that never run alongside this one, by their dates, don't compete with it. A new offer has no dates yet.
    const self = discounts.find((discount) => isThisDiscount(api.data.id, discount))
    const others = liveOffers(discounts).filter(
      ({ discount }) => !isThisDiscount(api.data.id, discount) && (!self || datesMeet(self, discount))
    )
    setCoverageFailed(false)
    if (scope.includeCollectionIds.length + scope.includeProductIds.length === 0) {
      setCoverage(noCoverage)
      return
    }
    let current = true
    setCoverage(undefined)
    const timer = setTimeout(() => {
      const collectionIds = scopeCollections([scope, ...others.map(({ offer }) => offer)])
      const ownCollections = scopeCollections([scope])
      void Promise.all([
        fetchMembers(api.query, [scope], collectionIds),
        publishedBundleCollections(api.query, ownCollections)
      ])
        .then(([members, visible]) => {
          const covered = members.filter(({ id, collectionIds }) => offerCovers(scope, id, collectionIds))
          const shared = others.flatMap((offer) => {
            const products = covered.filter(({ id, collectionIds }) => offerCovers(offer.offer, id, collectionIds))
            return products.length > 0 ? [{ offer, products }] : []
          })
          return { members, covered, shared, hiddenCollections: visible.size !== ownCollections.length }
        })
        .catch(() => undefined)
        .then((found) => {
          if (current) {
            setCoverage(found)
            setCoverageFailed(!found)
          }
        })
    }, overlapDelayMs)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [api, discounts, includeCollections, includeProducts, excludeCollections, excludeProducts])

  if (!saved || !draft) {
    return (
      <s-function-settings onSubmit={(event) => event.waitUntil?.(Promise.reject(new Error(t("loadError"))))}>
        {loadFailed ? (
          <s-banner tone="critical" heading={t("loadError")}>
            {t("loadHelp")}
            <s-button slot="secondary-actions" onClick={() => setRetry((value) => value + 1)}>
              {t("retry")}
            </s-button>
          </s-banner>
        ) : (
          <s-text>{t("loading")}</s-text>
        )}
      </s-function-settings>
    )
  }

  const check = checkDraft(draft, currency)
  const problems = checkedRows && !check.ok ? check.problems : undefined
  const problemText = (error: DraftError | undefined) => (error ? t(`errors.${error}`) : undefined)
  const update = (changes: Partial<OfferDraft>) => setDraft({ ...draft, ...changes })
  const setList = (list: ResourceList, resources: Resource[]) => setDraft({ ...draft, [list]: resources })
  const updatePack = (key: number, changes: Partial<PackRow>) =>
    update({ packs: draft.packs.map((row) => (row.key === key ? { ...row, ...changes } : row)) })

  const incomplete = Boolean(coverage && coverage.members.length >= maxMembers)
  const shared = incomplete || coverage?.hiddenCollections || syncFailed ? [] : (coverage?.shared ?? [])
  const packs = previewPacks(draft, currency)
  const free = freePacks(packs, coverage?.covered ?? [])

  /**
   * Takes the products other offers also cover out of this one, by the rule the Offers page uses. The merchant saves
   * the change as usual.
   */
  async function excludeShared() {
    if (!draft || !coverage) {
      return
    }
    const scope = shared.reduce(
      (current, { offer, products }) => resolveConflict(offer.offer, current, products, coverage.members),
      draftScope(draft)
    )
    const known = new Map(
      [...coverage.members, ...draft.excludeCollections, ...draft.excludeProducts, ...draft.includeProducts].map(
        ({ id, title }) => [id, title]
      )
    )
    const titles = new Map([
      ...known,
      ...(await fetchTitles(
        api.query,
        scope.excludeCollectionIds.filter((id) => !known.has(id))
      ).catch(() => new Map<string, string>()))
    ])
    const resources = (list: readonly string[]) => list.map((id) => ({ id, title: titles.get(id) ?? id }))
    setRemovedCount(new Set(shared.flatMap(({ products }) => products.map(({ id }) => id))).size)
    // Staff may edit packs while the titles load, so this keeps those edits.
    setDraft(
      (current) =>
        current && {
          ...current,
          includeProducts: resources(scope.includeProductIds),
          excludeCollections: resources(scope.excludeCollectionIds),
          excludeProducts: resources(scope.excludeProductIds)
        }
    )
  }
  const productNames = (products: readonly Member[]) => {
    const titles = products.slice(0, namedProducts).map(({ title }) => title)
    const more = products.length - titles.length
    return more > 0
      ? t("overlap.productsMore", { titles: titles.join(", "), count: more })
      : new Intl.ListFormat(undefined, { type: "conjunction" }).format(titles)
  }

  async function choose(list: ResourceList) {
    if (!draft) {
      return
    }
    setPickerFailed(false)
    const selection = await api
      .resourcePicker({
        type: list.endsWith("Collections") ? "collection" : "product",
        action: "select",
        multiple: true,
        filter: { variants: false },
        selectionIds: draft[list].map(({ id }) => ({ id }))
      })
      .catch(() => {
        setPickerFailed(true)
        return undefined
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
    if (method === "code") {
      throw new Error(t("method.saveBlocked"))
    }
    if (draft.discountType === "amount" && !currency) {
      throw new Error(t("errors.currency"))
    }
    const result = checkDraft(draft, currency)
    if (!result.ok) {
      setCheckedRows(new Set(draft.packs.map(({ key }) => key)))
      throw new Error(t("errors.summary"))
    }
    setSaveFailed(false)
    const change = await api.applyMetafieldChange({
      type: "updateMetafield",
      ...offerConfigMetafield,
      value: JSON.stringify(result.config),
      valueType: "json"
    })
    if (change.type === "error") {
      setSaveFailed(true)
      throw new Error(change.message)
    }
    setSaved(draft)
    setRemovedCount(undefined)
    setCheckedRows(undefined)
    setSyncRequest({ submitted: JSON.stringify(result.config) })
  }

  const resourceList = (list: ResourceList) => (
    <ResourcePickerList
      t={t}
      kind={list.endsWith("Collections") ? "collections" : "products"}
      chooseLabel={t(`${list}.choose`)}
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

  const excludesShown = showExcludes || draft.excludeCollections.length > 0 || draft.excludeProducts.length > 0

  const packName = (row: PackRow, index: number) =>
    isValidPackQuantity(Number(row.quantity))
      ? t("packs.name", { quantity: Number(row.quantity) })
      : t("packs.unnamed", { number: index + 1 })

  return (
    <s-function-settings
      onSubmit={(event) => event.waitUntil?.(save())}
      onReset={() => {
        setRemovedCount(undefined)
        setDraft(saved)
        setSaveFailed(false)
        setPickerFailed(false)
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
            <s-banner tone="critical" heading={t("method.heading")}>
              {t("method.body")}
            </s-banner>
          ) : null}
          {syncFailed ? (
            <s-banner tone="warning" heading={t("sync.heading")}>
              {t("sync.body")}
              <s-button slot="secondary-actions" onClick={() => setSyncRequest({})}>
                {t("retry")}
              </s-button>
            </s-banner>
          ) : null}
          {pickerFailed && <s-banner tone="warning">{t("pickerError")}</s-banner>}
          {saveFailed && <s-banner tone="critical">{t("saveError")}</s-banner>}
          {coverageFailed && (
            <s-banner tone="warning">
              {t("coverageError")}
              <s-button slot="secondary-actions" onClick={() => setSyncRequest({})}>
                {t("retry")}
              </s-button>
            </s-banner>
          )}
          {coverage?.hiddenCollections && <s-banner tone="warning">{t("hiddenCollections")}</s-banner>}
          {incomplete && <s-banner tone="warning">{t("coverageLimit")}</s-banner>}
          {problems?.offer.map((error) => (
            <s-banner key={error} tone="critical">
              {t(`errors.${error}`)}
            </s-banner>
          ))}
          {shared.length > 0 ? (
            <s-banner tone="warning" heading={t("overlap.heading")}>
              <s-stack gap="small">
                {shared.map(({ offer, products }) => (
                  <s-paragraph key={offer.discount.id}>
                    {t("overlap.offer", { offer: offer.discount.title, products: productNames(products) })}
                  </s-paragraph>
                ))}
                <s-paragraph>{t("overlap.body")}</s-paragraph>
              </s-stack>
              <s-button slot="secondary-actions" onClick={() => void excludeShared()}>
                {t("overlap.exclude")}
              </s-button>
            </s-banner>
          ) : null}
          {shared.length === 0 && removedCount ? (
            <s-banner tone="info">{t("overlap.removed", { count: removedCount })}</s-banner>
          ) : null}

          <s-section heading={t("packs.heading")}>
            <s-stack gap="base">
              <s-paragraph color="subdued">{t("packs.explain")}</s-paragraph>
              <s-box maxInlineSize="280px">
                <s-select
                  label={t("discountType.label")}
                  value={draft.discountType}
                  onChange={(event) => {
                    const { value } = event.currentTarget
                    // A percentage means nothing as an amount, so each pack's value starts again.
                    if (isDiscountType(value) && value !== draft.discountType) {
                      update({ discountType: value, packs: draft.packs.map((row) => ({ ...row, value: "" })) })
                    }
                  }}
                >
                  {discountTypes.map((type) => (
                    <s-option key={type} value={type}>
                      {t(`discountType.${type}`)}
                    </s-option>
                  ))}
                </s-select>
              </s-box>
              {draft.packs.map((row, index) => {
                const savedRow = saved.packs.find(({ key }) => key === row.key)
                const errors = checkedRows?.has(row.key) ? problems?.packs.get(row.key) : undefined
                return (
                  <s-grid key={row.key} gridTemplateColumns="minmax(0, 1fr) auto" gap="small" alignItems="start">
                    <s-grid
                      gridTemplateColumns={`@container (inline-size > ${widePacks}px) 260px 1fr, 1fr`}
                      gap="small"
                    >
                      <s-grid gridTemplateColumns="1fr 1fr" gap="small">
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
                        {draft.discountType === "amount" ? (
                          <s-money-field
                            label={currency ? t("packs.amountCurrency", { currency }) : t("packs.amount")}
                            value={row.value}
                            defaultValue={savedRow?.value ?? ""}
                            min={0.01}
                            max={maxPackAmount}
                            error={problemText(errors?.value)}
                            onInput={(event) => updatePack(row.key, { value: event.currentTarget.value })}
                          />
                        ) : (
                          <s-number-field
                            label={t("packs.percent")}
                            value={row.value}
                            defaultValue={savedRow?.value ?? ""}
                            min={minPackPercent}
                            max={maxPackPercent}
                            step={1}
                            inputMode="numeric"
                            suffix="%"
                            error={problemText(errors?.value)}
                            onInput={(event) => updatePack(row.key, { value: event.currentTarget.value })}
                          />
                        )}
                      </s-grid>
                      <s-text-field
                        label={t("packs.label")}
                        value={row.label ?? ""}
                        defaultValue={savedRow?.label ?? ""}
                        maxLength={maxPackLabelLength}
                        error={problemText(errors?.label)}
                        onInput={(event) => updatePack(row.key, { label: event.currentTarget.value })}
                      />
                    </s-grid>
                    <s-box paddingBlockStart="large-200">
                      <s-button
                        icon="delete"
                        variant="tertiary"
                        accessibilityLabel={t("packs.remove", { pack: packName(row, index) })}
                        onClick={() => setDraft(removePackRow(draft, row.key))}
                      />
                    </s-box>
                  </s-grid>
                )
              })}
              {hasLowerSaving(packs) && <s-banner tone="warning">{t("packs.lower")}</s-banner>}
              {free.length > 0 ? (
                <s-banner tone="warning" heading={t("packs.freeHeading")}>
                  <s-stack gap="small-300">
                    {free.map(({ pack, products }) => (
                      <s-paragraph key={pack.quantity}>
                        {t("packs.free", {
                          quantity: pack.quantity,
                          count: products.length,
                          product: products[0].title
                        })}
                      </s-paragraph>
                    ))}
                  </s-stack>
                </s-banner>
              ) : null}
              <s-stack direction="inline">
                <s-button onClick={() => setDraft(addPackRow(draft))}>{t("packs.add")}</s-button>
              </s-stack>
              <s-divider />
              <s-grid gridTemplateColumns="@container (inline-size > 420px) 1fr 1fr, 1fr" gap="base">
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
                <s-text-field
                  label={t("packs.singleLabel")}
                  value={draft.singleLabel ?? ""}
                  defaultValue={saved.singleLabel ?? ""}
                  maxLength={maxPackLabelLength}
                  error={problems?.offer.includes("packLabel") ? t("errors.packLabel") : undefined}
                  onInput={(event) => update({ singleLabel: event.currentTarget.value })}
                />
              </s-grid>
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
              {coverage &&
              !incomplete &&
              coverage.covered.length === 0 &&
              draftScope(draft).includeCollectionIds.length + draftScope(draft).includeProductIds.length > 0 ? (
                <s-banner tone="warning">
                  {t(coverage.members.length === 0 ? "include.coversNoneEmpty" : "include.coversNone")}
                </s-banner>
              ) : null}
              {coverage && coverage.covered.length > 0 ? (
                <s-paragraph>
                  {incomplete
                    ? t("include.coversAtLeast", { count: coverage.covered.length })
                    : t("include.covers", { count: coverage.covered.length })}
                </s-paragraph>
              ) : null}
              <s-text color="subdued">{t("include.description")}</s-text>
              {resourceList("includeCollections")}
              {resourceList("includeProducts")}
              <s-divider />
              {excludesShown ? (
                <s-stack gap="base">
                  <s-stack gap="small-500">
                    <s-heading>{t("exclude.heading")}</s-heading>
                    <s-text color="subdued">{t("exclude.description")}</s-text>
                  </s-stack>
                  {resourceList("excludeCollections")}
                  {resourceList("excludeProducts")}
                </s-stack>
              ) : (
                <s-stack direction="inline">
                  <s-button variant="tertiary" icon="plus" onClick={() => setShowExcludes(true)}>
                    {t("exclude.add")}
                  </s-button>
                </s-stack>
              )}
            </s-stack>
          </s-section>
          <s-section heading={t("preview.heading")}>
            <PackPreview
              t={t}
              money={money}
              sample={sample}
              packs={packs}
              defaultQuantity={quantityOfRow(draft, draft.defaultKey)}
              singleLabel={draft.singleLabel?.trim()}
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
  singleLabel?: string
}

/** A row's quantity as typed, or NaN when there's no such row, so it matches no pack. */
const quantityOfRow = (draft: OfferDraft, key: number | null) =>
  Number(draft.packs.find((row) => row.key === key)?.quantity ?? Number.NaN)

/** What each pack costs for one of the offer's products, as product pages will show it. */
function PackPreview({ t, money, sample, packs, defaultQuantity, singleLabel }: PackPreviewProps) {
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
      <PackPriceTable
        t={t}
        money={money}
        packs={packs}
        unitPrice={sample.price}
        defaultQuantity={defaultQuantity}
        singleLabel={singleLabel}
      />
    </s-stack>
  )
}

type ResourcePickerListProps = {
  t: Translate
  kind: "collections" | "products"
  /** Says which list the picker changes, such as "Select excluded products", for screen readers. */
  chooseLabel: string
  resources: Resource[]
  error: string | undefined
  onChoose: () => void
  onRemove: (id: string) => void
}

/** A list of collections or products, each linked to its admin page, with a picker to change it. */
function ResourcePickerList({ t, kind, chooseLabel, resources, error, onChoose, onRemove }: ResourcePickerListProps) {
  const [expanded, setExpanded] = useState(false)
  return (
    <s-stack gap="small-400">
      <s-stack direction="inline" justifyContent="space-between" alignItems="center" gap="base">
        <s-text type="strong">{t(`${kind}.label`)}</s-text>
        <s-button onClick={onChoose} accessibilityLabel={chooseLabel}>
          {t(`${kind}.choose`)}
        </s-button>
      </s-stack>
      {(expanded ? resources : resources.slice(0, 5)).map((resource) => (
        <s-grid key={resource.id} gridTemplateColumns="minmax(0, 1fr) auto" alignItems="center" gap="small">
          <s-link href={`shopify://admin/${kind}/${numericId(resource.id)}`} target="_blank">
            {resource.title}
          </s-link>
          <s-button
            variant="tertiary"
            accessibilityLabel={t("remove", { title: resource.title })}
            icon="delete"
            onClick={() => onRemove(resource.id)}
          />
        </s-grid>
      ))}
      {resources.length > 5 && (
        <s-button variant="tertiary" onClick={() => setExpanded(!expanded)}>
          {expanded ? t("fewer") : t("more", { count: resources.length - 5 })}
        </s-button>
      )}
      {error ? <s-text tone="critical">{error}</s-text> : null}
    </s-stack>
  )
}
