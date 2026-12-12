import type { Api } from "@shopify/ui-extensions/admin.app.home.render"
import { useEffect, useRef, useState } from "preact/hooks"
import { type BundleDiscount, fetchBundleDiscounts, fetchTitles, numericId } from "../../../shared/adminApi"
import type { Pack } from "../../../shared/offer"
import { type Money, PackPriceTable, type Translate } from "../../../shared/PackPriceTable"
import { syncStorefrontOffers } from "../../../shared/storefrontOffers"
import {
  type CheckedProduct,
  deleteOffer,
  fetchActiveAutomaticCount,
  fetchFunctionId,
  fetchProductCollections,
  searchProducts,
  setOfferActive
} from "./homeApi"
import {
  automaticDiscountWarning,
  filterRows,
  maxActiveAutomaticDiscounts,
  type OfferRow,
  type OfferStatus,
  offerRows,
  offersForProduct,
  overlaps,
  packSummary,
  type StatusFilter,
  statusFilters
} from "./offerIndex"

const pageSize = 20
const deleteModalId = "delete-offer"
const searchDelayMs = 250

type Loaded = {
  discounts: BundleDiscount[]
  activeAutomatic: number | undefined
  functionId: string | undefined
  titles: Map<string, string>
}

const statusTones: Record<OfferStatus, "success" | "info" | "neutral" | "warning"> = {
  active: "success",
  scheduled: "info",
  expired: "neutral",
  incomplete: "warning"
}

/** Lists every Bundle and save offer, with what product pages show, and starts, ends and deletes them. */
export function OffersHome({ api }: { api: Api }) {
  const t: Translate = (key, options) => api.i18n.translate(key, options)
  const money = ({ amount, currencyCode }: Money) => api.i18n.formatCurrency(amount, { currency: currencyCode })
  const date = (iso: string) => api.i18n.formatDate(new Date(iso), { dateStyle: "medium" })

  const [loaded, setLoaded] = useState<Loaded>()
  const [loadFailed, setLoadFailed] = useState(false)
  const [syncFailed, setSyncFailed] = useState(false)
  const [reloads, setReloads] = useState(0)
  const [search, setSearch] = useState("")
  const [filter, setFilter] = useState<StatusFilter>("all")
  const [page, setPage] = useState(0)
  const [busyId, setBusyId] = useState<string>()
  const [pendingDelete, setPendingDelete] = useState<BundleDiscount>()
  const deleteModalRef = useRef<HTMLElementTagNameMap["s-modal"]>(null)

  useEffect(() => {
    let current = true
    api.loading(true)
    void (async () => {
      try {
        const [discounts, activeAutomatic, functionId] = await Promise.all([
          fetchBundleDiscounts(api.query),
          fetchActiveAutomaticCount(api.query).catch(() => undefined),
          fetchFunctionId(api.query).catch(() => undefined)
        ])
        const ids = offerRows(discounts).flatMap(({ offer }) =>
          offer ? [...offer.includeCollectionIds, ...offer.includeProductIds] : []
        )
        const titles = await fetchTitles(api.query, ids).catch(() => new Map<string, string>())
        if (!current) {
          return
        }
        setLoaded({
          discounts,
          activeAutomatic,
          functionId: functionId ?? discounts[0]?.functionId,
          titles
        })
        setLoadFailed(false)
        await syncStorefrontOffers(api.query, discounts)
          .then(() => setSyncFailed(false))
          .catch(() => setSyncFailed(true))
      } catch {
        if (current) {
          setLoadFailed(true)
        }
      } finally {
        api.loading(false)
      }
    })()
    return () => {
      current = false
    }
  }, [api, reloads])

  const reload = () => setReloads((count) => count + 1)

  /** Opens Shopify's discount page for a new or existing offer, then reloads the list once it's saved. */
  async function openDiscount(intent: string, options: { value?: string }) {
    const invoke = api.intents.invoke
    if (!invoke || !loaded?.functionId) {
      return
    }
    const activity = await invoke(intent, { ...options, data: { functionId: loaded.functionId } })
    const response = await activity.complete
    if (response?.code === "ok") {
      reload()
    }
  }

  const createOffer = () => void openDiscount("create:shopify/Discount", {})
  const discountUrl = (discount: BundleDiscount) => `shopify://admin/discounts/${numericId(discount.id)}`

  async function changeActive(discount: BundleDiscount, active: boolean) {
    setBusyId(discount.id)
    try {
      await setOfferActive(api.query, discount.id, active)
      api.toast.show(t(active ? "toast.activated" : "toast.deactivated", { title: discount.title }))
      reload()
    } catch (error) {
      api.toast.show(error instanceof Error ? error.message : t("toast.failed"), { isError: true })
    } finally {
      setBusyId(undefined)
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) {
      return
    }
    setBusyId(pendingDelete.id)
    try {
      await deleteOffer(api.query, pendingDelete.id)
      deleteModalRef.current?.hideOverlay()
      // The dialog keeps the offer's title while it animates closed; opening it again replaces the title.
      api.toast.show(t("toast.deleted", { title: pendingDelete.title }))
      reload()
    } catch (error) {
      api.toast.show(error instanceof Error ? error.message : t("toast.failed"), { isError: true })
    } finally {
      setBusyId(undefined)
    }
  }

  const createButton = (slot?: Lowercase<string>) => (
    <s-button
      slot={slot}
      variant="primary"
      onClick={api.intents.invoke && loaded?.functionId ? createOffer : undefined}
      href={api.intents.invoke && loaded?.functionId ? undefined : "shopify://admin/discounts/new"}
      disabled={!loaded}
    >
      {t("create")}
    </s-button>
  )

  if (loadFailed && !loaded) {
    return (
      <s-page heading={t("heading")}>
        <s-banner tone="critical" heading={t("loadFailed.heading")}>
          {t("loadFailed.body")}
          <s-button slot="secondary-actions" onClick={reload}>
            {t("tryAgain")}
          </s-button>
        </s-banner>
      </s-page>
    )
  }

  const rows = loaded ? offerRows(loaded.discounts) : []
  const shown = filterRows(rows, search, filter)
  const pageCount = Math.max(1, Math.ceil(shown.length / pageSize))
  const pageIndex = Math.min(page, pageCount - 1)
  const pageRows = shown.slice(pageIndex * pageSize, (pageIndex + 1) * pageSize)
  const titleOf = (id: string) => loaded?.titles.get(id)
  const describePacks = (packs: readonly Pack[]) =>
    packSummary(packs, (pack) => t("packSummary", { percent: pack.percent, quantity: pack.quantity }))

  const appliesTo = ({ offer }: OfferRow) => {
    const names = offer
      ? [...offer.includeCollectionIds, ...offer.includeProductIds].flatMap((id) => titleOf(id) ?? [])
      : []
    if (names.length === 0) {
      return t("appliesTo.none")
    }
    return names.length === 1 ? names[0] : t("appliesTo.more", { first: names[0], count: names.length - 1 })
  }

  const runs = ({ discount }: OfferRow) =>
    discount.endsAt
      ? t("runs.range", { start: date(discount.startsAt), end: date(discount.endsAt) })
      : t("runs.from", { start: date(discount.startsAt) })

  const count = (status: BundleDiscount["status"]) =>
    rows.filter(({ discount, offer }) => offer && discount.status === status).length
  const orders = rows.reduce((total, { discount }) => total + discount.usageCount, 0)

  return (
    <s-page heading={t("heading")}>
      {/* The empty state carries the only Create offer button until there's an offer. */}
      {rows.length > 0 ? createButton("primary-action") : null}
      <s-button slot="secondary-actions" href="shopify://admin/discounts">
        {t("allDiscounts")}
      </s-button>

      {loaded ? <PageBanner t={t} loaded={loaded} syncFailed={syncFailed} onRetry={reload} /> : null}

      {loaded && rows.length === 0 ? (
        <s-section accessibilityLabel={t("empty.heading")}>
          <s-empty-state heading={t("empty.heading")}>
            <s-icon slot="graphic" type="discount" />
            <s-text slot="subheading">{t("empty.body")}</s-text>
            {createButton("primary-action")}
          </s-empty-state>
        </s-section>
      ) : (
        <s-stack gap="base">
          <s-section padding="base" accessibilityLabel={t("metrics.label")}>
            {/* Two pairs of figures: side by side on wide screens, stacked into a 2 by 2 grid on narrow ones. */}
            <s-query-container>
              <s-grid gridTemplateColumns="@container (inline-size <= 500px) 1fr, 1fr auto 1fr" gap="small">
                <s-grid gridTemplateColumns="1fr auto 1fr" gap="small">
                  <Metric
                    label={t("metrics.active")}
                    value={api.i18n.formatNumber(count("ACTIVE"))}
                    onClick={() => {
                      setFilter("active")
                      setPage(0)
                    }}
                  />
                  <s-divider direction="block" />
                  <Metric
                    label={t("metrics.scheduled")}
                    value={api.i18n.formatNumber(count("SCHEDULED"))}
                    onClick={() => {
                      setFilter("scheduled")
                      setPage(0)
                    }}
                  />
                </s-grid>
                <s-divider direction="block" />
                <s-grid gridTemplateColumns="1fr auto 1fr" gap="small">
                  <Metric label={t("metrics.orders")} value={api.i18n.formatNumber(orders)} />
                  <s-divider direction="block" />
                  <Metric
                    label={t("metrics.automatic")}
                    value={
                      loaded?.activeAutomatic === undefined
                        ? "–"
                        : t("metrics.automaticValue", {
                            count: loaded.activeAutomatic,
                            max: maxActiveAutomaticDiscounts
                          })
                    }
                  />
                </s-grid>
              </s-grid>
            </s-query-container>
          </s-section>

          <s-section padding="none" accessibilityLabel={t("table.label")}>
            <s-table
              loading={!loaded}
              paginate={pageCount > 1}
              hasPreviousPage={pageIndex > 0}
              hasNextPage={pageIndex < pageCount - 1}
              onPreviousPage={() => setPage(pageIndex - 1)}
              onNextPage={() => setPage(pageIndex + 1)}
            >
              <s-grid slot="filters" gridTemplateColumns="1fr auto" gap="small-200" alignItems="center">
                <s-search-field
                  label={t("table.search")}
                  labelAccessibilityVisibility="exclusive"
                  placeholder={t("table.search")}
                  value={search}
                  onInput={(event) => {
                    setSearch(event.currentTarget.value)
                    setPage(0)
                  }}
                />
                <s-select
                  label={t("table.status")}
                  labelAccessibilityVisibility="exclusive"
                  value={filter}
                  onChange={(event) => {
                    const value = statusFilters.find((status) => status === event.currentTarget.value)
                    setFilter(value ?? "all")
                    setPage(0)
                  }}
                >
                  {statusFilters.map((status) => (
                    <s-option key={status} value={status}>
                      {t(`filters.${status}`)}
                    </s-option>
                  ))}
                </s-select>
              </s-grid>
              <s-table-header-row>
                <s-table-header listSlot="primary">{t("table.offer")}</s-table-header>
                <s-table-header listSlot="inline">{t("table.status")}</s-table-header>
                <s-table-header listSlot="secondary">{t("table.packs")}</s-table-header>
                <s-table-header listSlot="labeled">{t("table.appliesTo")}</s-table-header>
                <s-table-header listSlot="labeled">{t("table.runs")}</s-table-header>
                <s-table-header listSlot="labeled" format="numeric">
                  {t("table.orders")}
                </s-table-header>
                <s-table-header listSlot="inline">
                  <s-text accessibilityVisibility="exclusive">{t("table.actions")}</s-text>
                </s-table-header>
              </s-table-header-row>
              <s-table-body>
                {pageRows.map((row) => {
                  const { discount, offer, status } = row
                  const id = numericId(discount.id)
                  return (
                    <s-table-row key={discount.id} clickDelegate={`offer-${id}`}>
                      <s-table-cell>
                        <s-link
                          id={`offer-${id}`}
                          href={api.intents.invoke && loaded?.functionId ? undefined : discountUrl(discount)}
                          onClick={() => void openDiscount("edit:shopify/Discount", { value: discount.id })}
                        >
                          {discount.title}
                        </s-link>
                      </s-table-cell>
                      <s-table-cell>
                        <s-badge tone={statusTones[status]}>{t(`status.${status}`)}</s-badge>
                      </s-table-cell>
                      <s-table-cell>{offer ? describePacks(offer.packs) : t("packsMissing")}</s-table-cell>
                      <s-table-cell>{appliesTo(row)}</s-table-cell>
                      <s-table-cell>{runs(row)}</s-table-cell>
                      <s-table-cell>{api.i18n.formatNumber(discount.usageCount)}</s-table-cell>
                      <s-table-cell>
                        <s-button
                          variant="tertiary"
                          icon="menu-horizontal"
                          commandFor={`actions-${id}`}
                          loading={busyId === discount.id}
                          accessibilityLabel={t("actions.label", { title: discount.title })}
                        />
                        <s-menu id={`actions-${id}`} accessibilityLabel={t("actions.label", { title: discount.title })}>
                          {discount.status === "ACTIVE" ? (
                            <s-button icon="disabled" onClick={() => void changeActive(discount, false)}>
                              {t("actions.deactivate")}
                            </s-button>
                          ) : (
                            <s-button icon="enabled" onClick={() => void changeActive(discount, true)}>
                              {t("actions.activate")}
                            </s-button>
                          )}
                          <s-button
                            icon="delete"
                            tone="critical"
                            commandFor={deleteModalId}
                            command="--show"
                            onClick={() => setPendingDelete(discount)}
                          >
                            {t("actions.delete")}
                          </s-button>
                        </s-menu>
                      </s-table-cell>
                    </s-table-row>
                  )
                })}
                {loaded && shown.length === 0 ? (
                  <s-empty-state heading={t("table.noMatches")}>
                    <s-icon slot="graphic" type="search" />
                    <s-text slot="subheading">{t("table.noMatchesBody")}</s-text>
                  </s-empty-state>
                ) : null}
              </s-table-body>
            </s-table>
          </s-section>

          {loaded ? <ProductCheck api={api} t={t} money={money} date={date} discounts={loaded.discounts} /> : null}
        </s-stack>
      )}

      <s-modal
        id={deleteModalId}
        ref={deleteModalRef}
        heading={t("delete.heading", { title: pendingDelete?.title ?? "" })}
      >
        <s-paragraph>{t("delete.body")}</s-paragraph>
        <s-button
          slot="primary-action"
          variant="primary"
          tone="critical"
          loading={Boolean(pendingDelete && busyId === pendingDelete.id)}
          onClick={() => void confirmDelete()}
        >
          {t("delete.confirm")}
        </s-button>
        <s-button slot="secondary-actions" commandFor={deleteModalId} command="--hide">
          {t("delete.cancel")}
        </s-button>
      </s-modal>
    </s-page>
  )
}

type MetricProps = { label: string; value: string; onClick?: () => void }

/** One figure in the metrics row. Figures that filter the table are buttons. */
function Metric({ label, value, onClick }: MetricProps) {
  const content = (
    <s-grid gap="small-300">
      <s-text color="subdued">{label}</s-text>
      <s-text type="strong">{value}</s-text>
    </s-grid>
  )
  return onClick ? (
    <s-clickable onClick={onClick} paddingBlock="small-400" paddingInline="small-100" borderRadius="base">
      {content}
    </s-clickable>
  ) : (
    <s-box paddingBlock="small-400" paddingInline="small-100">
      {content}
    </s-box>
  )
}

type PageBannerProps = { t: Translate; loaded: Loaded; syncFailed: boolean; onRetry: () => void }

/** The one thing most worth fixing, if anything: a failed storefront sync, the discount limit, then overlaps. */
function PageBanner({ t, loaded, syncFailed, onRetry }: PageBannerProps) {
  if (syncFailed) {
    return (
      <s-banner tone="critical" heading={t("sync.heading")}>
        {t("sync.body")}
        <s-button slot="secondary-actions" onClick={onRetry}>
          {t("tryAgain")}
        </s-button>
      </s-banner>
    )
  }
  const active = loaded.activeAutomatic ?? 0
  if (active >= maxActiveAutomaticDiscounts) {
    return (
      <s-banner tone="critical" heading={t("limit.reachedHeading", { max: maxActiveAutomaticDiscounts })}>
        {t("limit.reachedBody")}
      </s-banner>
    )
  }
  if (active >= automaticDiscountWarning) {
    return (
      <s-banner tone="warning" heading={t("limit.nearHeading", { count: active, max: maxActiveAutomaticDiscounts })}>
        {t("limit.nearBody", { max: maxActiveAutomaticDiscounts })}
      </s-banner>
    )
  }
  const found = overlaps(loaded.discounts)
  if (found.length === 0) {
    return null
  }
  return (
    <s-banner tone="warning" heading={t("overlap.heading")}>
      <s-stack gap="small">
        {found.map(({ newer, older, shared }) => (
          <s-paragraph key={`${newer.discount.id}-${older.discount.id}`}>
            {t("overlap.pair", {
              newer: newer.discount.title,
              older: older.discount.title,
              targets: shared.map((id) => loaded.titles.get(id) ?? "").join(", ")
            })}
          </s-paragraph>
        ))}
        <s-paragraph>{t("overlap.body")}</s-paragraph>
      </s-stack>
    </s-banner>
  )
}

type ProductCheckProps = {
  api: Api
  t: Translate
  money: (money: Money) => string
  date: (iso: string) => string
  discounts: BundleDiscount[]
}

type Coverage = { product: CheckedProduct; collections: Set<string> }

/** Finds a product and shows the offer its page shows, with each pack's price, and any other offer that covers it. */
function ProductCheck({ api, t, money, date, discounts }: ProductCheckProps) {
  const [text, setText] = useState("")
  const [results, setResults] = useState<CheckedProduct[]>()
  const [coverage, setCoverage] = useState<Coverage | "loading">()

  useEffect(() => {
    const query = text.trim()
    if (!query || (coverage !== "loading" && coverage?.product.title === text)) {
      setResults(undefined)
      return
    }
    let current = true
    const timer = setTimeout(() => {
      void searchProducts(api.query, query)
        .catch(() => [])
        .then((found) => {
          if (current) {
            setResults(found)
          }
        })
    }, searchDelayMs)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [api, text, coverage])

  async function choose(product: CheckedProduct) {
    setText(product.title)
    setResults(undefined)
    setCoverage("loading")
    const collections = await fetchProductCollections(api.query, product.id).catch(() => new Set<string>())
    setCoverage({ product, collections })
  }

  return (
    <s-section heading={t("check.heading")}>
      <s-stack gap="base">
        <s-paragraph color="subdued">{t("check.intro")}</s-paragraph>
        <s-search-field
          label={t("check.search")}
          labelAccessibilityVisibility="exclusive"
          placeholder={t("check.search")}
          value={text}
          onInput={(event) => {
            setText(event.currentTarget.value)
            setCoverage(undefined)
          }}
        />
        {results?.length === 0 ? <s-paragraph color="subdued">{t("check.noResults")}</s-paragraph> : null}
        {results && results.length > 0 ? (
          <s-stack gap="small-300">
            {results.map((product) => (
              <s-clickable
                key={product.id}
                onClick={() => void choose(product)}
                padding="small-200"
                borderRadius="base"
                accessibilityLabel={t("check.choose", { title: product.title })}
              >
                <s-stack direction="inline" gap="small" alignItems="center">
                  <s-thumbnail src={product.imageUrl} alt="" size="small-200" />
                  <s-text>{product.title}</s-text>
                </s-stack>
              </s-clickable>
            ))}
          </s-stack>
        ) : null}
        {coverage === "loading" ? <s-spinner accessibilityLabel={t("check.loading")} /> : null}
        {coverage && coverage !== "loading" ? (
          <CoverageResult t={t} money={money} date={date} discounts={discounts} coverage={coverage} />
        ) : null}
      </s-stack>
    </s-section>
  )
}

type CoverageResultProps = {
  t: Translate
  money: (money: Money) => string
  date: (iso: string) => string
  discounts: BundleDiscount[]
  coverage: Coverage
}

function CoverageResult({ t, money, date, discounts, coverage }: CoverageResultProps) {
  const { product, collections } = coverage
  const covering = offersForProduct(discounts, product.id, collections)
  const running = covering.filter(({ discount }) => discount.status === "ACTIVE")
  const scheduled = covering.filter(({ discount }) => discount.status === "SCHEDULED")
  const [shown, ...others] = running
  return (
    <s-stack gap="base">
      {shown ? (
        <>
          <s-paragraph>
            {t("check.shows", {
              product: product.title,
              offer: shown.discount.title,
              price: money(product.price)
            })}
          </s-paragraph>
          <PackPriceTable
            t={t}
            money={money}
            packs={shown.offer.packs}
            unitPrice={product.price}
            defaultQuantity={shown.offer.defaultQuantity}
          />
        </>
      ) : (
        <s-paragraph>{t("check.none", { product: product.title })}</s-paragraph>
      )}
      {others.length > 0 ? (
        <s-banner tone="warning">
          {t("check.others", {
            count: others.length,
            offers: others.map(({ discount }) => discount.title).join(", ")
          })}
        </s-banner>
      ) : null}
      {scheduled.map(({ discount }) => (
        <s-paragraph key={discount.id} color="subdued">
          {t("check.scheduled", { offer: discount.title, start: date(discount.startsAt) })}
        </s-paragraph>
      ))}
    </s-stack>
  )
}
