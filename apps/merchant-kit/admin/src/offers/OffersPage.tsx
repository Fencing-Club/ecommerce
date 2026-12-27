import { useEffect, useRef, useState } from "preact/hooks"
import {
  type BundleDiscount,
  fetchBundleDiscounts,
  fetchTitles,
  numericId,
  waitForDiscounts
} from "../../../shared/adminApi"
import { publishedBundleCollections } from "../../../shared/bundleCollections"
import { conflicts, fetchMembers, maxMembers, type Member, scopeCollections } from "../../../shared/coverage"
import { isAmountPack, offerCovers, type OfferConfig, type OfferScope, type Pack } from "../../../shared/offer"
import { type LiveOffer, liveOffers, syncStorefrontOffers } from "../../../shared/storefrontOffers"
import { connectSyncWorker } from "../../../shared/syncWorker"
import type { Translate } from "../../../shared/translate"
import type { AdminApi } from "../adminApi"
import { SectionSwitcher } from "../SectionSwitcher"
import {
  fetchCombinations,
  assertCurrent,
  deleteOffer,
  fetchShop,
  fetchFunctionId,
  OfferTooLargeError,
  saveScopes,
  setOfferActive
} from "./homeApi"
import {
  automaticDiscountWarning,
  type ConflictGroup,
  filterRows,
  groupConflicts,
  groupKey,
  keepPlan,
  maxActiveAutomaticDiscounts,
  type OfferRow,
  offerRows,
  packSummary,
  scopeChange,
  shippingBlockers,
  type StatusFilter,
  statusFilters
} from "./offerIndex"
import { ProductCheck } from "./ProductCheck"
import { type BundleTheme, fetchBundleTheme, bundleEditorUrl, placementIssues } from "./themeBundles"
import "./offers.css"
const pageSize = 20
const conflictPreviewSize = 3
const statusBadges = {
  active: { icon: "check-circle", tone: "success" },
  scheduled: { icon: "calendar", tone: "info" },
  expired: { icon: "clock", tone: "neutral" },
  incomplete: { icon: "alert-triangle", tone: "warning" }
} as const
const deleteModalId = "delete-offer"
const overlapModalId = "shared-products"
/** The overlap dialog names this many of a group's products, then says how many more. */
const namedProducts = 3

type Loaded = {
  storefront?: boolean
  discounts: BundleDiscount[]
  timeZone: string | undefined
  activeAutomatic: number | undefined
  activeShipping: number | undefined
  /** The store's currency, which amounts off are in. */
  currencyCode: string | undefined
  functionId: string | undefined
  titles: Map<string, string>
}

/** Changes whenever an offer is added, deleted or saved. */
const versions = (discounts: readonly BundleDiscount[]) =>
  discounts
    .map(({ id, updatedAt }) => `${id} ${updatedAt}`)
    .sort()
    .join()

/** Lists every Bundle and save offer, with what product pages show, and starts, ends and deletes them. */
export function OffersPage({ api }: { api: AdminApi }) {
  const t: Translate = (key, options) => api.i18n.translate(key, options)

  const [loaded, setLoaded] = useState<Loaded>()
  const [loadFailed, setLoadFailed] = useState(false)
  const [syncFailed, setSyncFailed] = useState(false)
  /** Whether the sync Worker couldn't be reached, so offers changed elsewhere won't reach product pages on their own. */
  const [connectFailed, setConnectFailed] = useState(false)
  /**
   * Products in more than one offer, and every product the offers cover. Read after the offers, as it can take a few
   * requests.
   */
  const [coverage, setCoverage] = useState<{
    groups: ConflictGroup[]
    members: Member[]
    eligible: Member[]
    hiddenCollections: boolean
  }>()
  const [reloads, setReloads] = useState(0)
  const [search, setSearch] = useState("")
  const [filter, setFilter] = useState<StatusFilter>("all")
  const [page, setPage] = useState(0)
  const [busyId, setBusyId] = useState<string>()
  const [pendingDelete, setPendingDelete] = useState<BundleDiscount>()
  const deleteModalRef = useRef<HTMLElementTagNameMap["s-modal"]>(null)
  /** The offer chosen to keep each group's shared products, by group key. A group without one keeps the shown offer. */
  const [keepChoices, setKeepChoices] = useState<Map<string, string>>(new Map())
  const [savingKeeps, setSavingKeeps] = useState(false)
  const overlapModalRef = useRef<HTMLElementTagNameMap["s-modal"]>(null)

  const [checking, setChecking] = useState(false)
  const [slow, setSlow] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [coverageError, setCoverageError] = useState(false)
  const [permission, setPermission] = useState(false)
  const [stale, setStale] = useState(false)
  const [theme, setTheme] = useState<BundleTheme>()
  const [themeError, setThemeError] = useState(false)
  const [combinations, setCombinations] = useState<Awaited<ReturnType<typeof fetchCombinations>>>()
  const [rewardsError, setRewardsError] = useState(false)
  const [showAllConflicts, setShowAllConflicts] = useState(false)
  const [opening, setOpening] = useState(false)
  const reloadRef = useRef<HTMLElementTagNameMap["s-button"]>(null)
  const searchRef = useRef<HTMLElementTagNameMap["s-search-field"]>(null)
  useEffect(() => {
    if ((stale || loadFailed) && !refreshing) {
      setChecking(false)
      reloadRef.current?.focus()
    }
  }, [stale, loadFailed, refreshing])
  useEffect(() => {
    let current = true
    const timer = setTimeout(() => {
      if (current) {
        setSlow(true)
      }
    }, 4000)
    api.loading(true)
    setRefreshing(true)
    setCoverage(undefined)
    setCoverageError(false)
    setTheme(undefined)
    setThemeError(false)
    setCombinations(undefined)
    setRewardsError(false)
    setShowAllConflicts(false)
    setKeepChoices(new Map())
    void (async () => {
      try {
        const [discounts, shop, functionId] = await Promise.all([
          fetchBundleDiscounts(api.query),
          fetchShop(api.query).catch(() => undefined),
          fetchFunctionId(api.query).catch(() => undefined)
        ])
        if (!current) {
          return
        }
        const ids = offerRows(discounts).flatMap(({ offer }) =>
          offer ? [...offer.includeProductIds, ...offer.includeCollectionIds] : []
        )
        const titles = await fetchTitles(api.query, ids).catch(() => new Map<string, string>())
        if (!current) {
          return
        }
        if (discounts.length === 0) {
          setChecking(false)
        }
        setLoaded({
          discounts,
          activeAutomatic: shop?.activeAutomatic,
          activeShipping: shop?.activeShipping,
          currencyCode: shop?.currencyCode,
          timeZone: shop?.timeZone,
          storefront: shop?.storefront,
          functionId: functionId ?? discounts[0]?.functionId,
          titles
        })
        setLoadFailed(false)
        setStale(false)
        const live = liveOffers(discounts)
        const scopes = live.map((item) => item.offer)
        if (live.length) {
          if (shop?.storefront !== false) {
            void fetchBundleTheme(api.query)
              .then((found) => {
                if (current) {
                  setTheme(found)
                }
              })
              .catch(() => {
                if (current) {
                  setThemeError(true)
                }
              })
          }
          void fetchCombinations(api.query)
            .then((active) => {
              if (current) {
                setCombinations(active)
              }
            })
            .catch(() => {
              if (current) {
                setRewardsError(true)
              }
            })
        }
        const collectionIds = scopeCollections(scopes)
        void Promise.all([
          fetchMembers(api.query, scopes, collectionIds),
          publishedBundleCollections(api.query, collectionIds)
        ])
          .then(([members, visible]) => {
            const hiddenCollections = visible.size !== collectionIds.length
            if (current) {
              setCoverage({
                groups:
                  members.length >= maxMembers || hiddenCollections ? [] : groupConflicts(conflicts(live, members)),
                hiddenCollections,
                eligible: members.filter((product) =>
                  scopes.some((scope) => offerCovers(scope, product.id, product.collectionIds))
                ),
                members
              })
            }
          })
          .catch(() => {
            if (current) {
              setCoverageError(true)
            }
          })
        void syncStorefrontOffers(api.query, discounts)
          .then(() => {
            if (current) {
              setSyncFailed(false)
            }
          })
          .catch(() => {
            if (current) {
              setSyncFailed(true)
            }
          })
        void connectSyncWorker(api.idToken, "")
          .then(() => {
            if (current) {
              setConnectFailed(false)
            }
          })
          .catch(() => {
            if (current) {
              setConnectFailed(true)
            }
          })
      } catch (error) {
        if (current) {
          setLoadFailed(true)
          setPermission(error instanceof Error && /access denied|permission|forbidden|401|403/i.test(error.message))
        }
      } finally {
        clearTimeout(timer)
        if (current) {
          setRefreshing(false)
          setSlow(false)
          api.loading(false)
        }
      }
    })()
    return () => {
      current = false
      clearTimeout(timer)
      api.loading(false)
    }
  }, [api, reloads])

  const reload = () => setReloads((value) => value + 1)
  const blocked = Boolean(refreshing || busyId || savingKeeps || opening || loadFailed || stale)
  const discountUrl = (discount: BundleDiscount) => `shopify://admin/discounts/${numericId(discount.id)}`
  async function openDiscount(intent: string, options: { value?: string }) {
    const invoke = api.intents.invoke
    if (blocked || !invoke || !loaded?.functionId) {
      return
    }
    setOpening(true)
    try {
      const activity = await invoke(intent, { ...options, data: { functionId: loaded.functionId } })
      const response = await activity.complete
      if (response?.code === "ok") {
        api.loading(true)
        const before = versions(loaded.discounts)
        const after = await waitForDiscounts(api.query, (listed) => versions(listed) !== before)
        if (versions(after) === before) {
          api.toast.show(t("bundles.stale"), { isError: true })
        }
      }
      reload()
    } catch {
      api.toast.show(t("bundles.openFailed"), { isError: true })
    } finally {
      api.loading(false)
      setOpening(false)
    }
  }
  const edit = (discount: BundleDiscount) => {
    if (blocked) {
      return
    }
    if (api.intents.invoke && loaded?.functionId) {
      void openDiscount("edit:shopify/Discount", { value: discount.id })
    } else {
      window.open(discountUrl(discount), "_top")
    }
  }

  async function change(discount: BundleDiscount, action: "delete" | "activate" | "deactivate") {
    if (blocked) {
      return
    }
    setBusyId(discount.id)
    try {
      await assertCurrent(api.query, discount)
      if (action === "delete") {
        await deleteOffer(api.query, discount.id)
      } else {
        await setOfferActive(api.query, discount.id, action === "activate")
      }
      api.toast.show(
        t({ delete: "toast.deleted", activate: "toast.activated", deactivate: "toast.deactivated" }[action], {
          title: discount.title
        })
      )
      reload()
    } catch {
      setStale(true)
    } finally {
      deleteModalRef.current?.hideOverlay()
      setBusyId(undefined)
    }
  }
  /** Each group with the offer chosen to keep its products. */
  const groups = coverage?.groups ?? []
  const choices = groups.flatMap((group) => {
    // Unless staff chose, the products stay in the offer product pages show today: the newest active one.
    const keep =
      group.offers.find(({ discount }) => discount.id === keepChoices.get(groupKey(group))) ??
      group.offers.find(({ discount }) => discount.status === "ACTIVE") ??
      group.offers[0]
    return keep ? [{ group, keep }] : []
  })
  const plan = keepPlan(choices, coverage?.members ?? [])

  /** Saves the plan, then offers to put every changed offer back as it was. */
  async function saveKeeps() {
    if (blocked || !canUseScope) {
      return
    }
    setSavingKeeps(true)
    try {
      const undo = await saveScopes(
        api.query,
        plan,
        choices.map(({ keep }) => keep.discount)
      )
      overlapModalRef.current?.hideOverlay()
      api.toast.show(t("overlap.saved", { count: plan.length }), {
        action: t("overlap.undo"),
        onAction: () => void undoKeeps(undo)
      })
      setKeepChoices(new Map())
      reload()
    } catch (error) {
      if (error instanceof OfferTooLargeError) {
        api.toast.show(t("overlap.tooLarge", { offer: error.title }), { isError: true })
      } else {
        overlapModalRef.current?.hideOverlay()
        setStale(true)
      }
    } finally {
      setSavingKeeps(false)
    }
  }

  async function undoKeeps(previous: { live: LiveOffer; scope: OfferConfig; digest?: string }[]) {
    api.loading(true)
    try {
      await saveScopes(api.query, previous)
      api.toast.show(t("overlap.undone"))
      reload()
    } catch {
      setStale(true)
    } finally {
      api.loading(false)
    }
  }

  const createOffer = () => void openDiscount("create:shopify/Discount", {})
  const createButton = () => (
    <s-button
      variant="primary"
      onClick={api.intents.invoke && loaded?.functionId ? createOffer : undefined}
      href={api.intents.invoke && loaded?.functionId ? undefined : "shopify://admin/discounts/new"}
      disabled={blocked}
    >
      {t("create")}
    </s-button>
  )

  const date = (iso: string) =>
    api.i18n.formatDate(new Date(iso), { dateStyle: "medium", timeZone: loaded?.timeZone ?? "UTC" })
  const rows = loaded ? offerRows(loaded.discounts) : []
  const shown = filterRows(rows, search, filter)
  const pageCount = Math.max(1, Math.ceil(shown.length / pageSize))
  const pageIndex = Math.min(page, pageCount - 1)
  const pageRows = shown.slice(pageIndex * pageSize, (pageIndex + 1) * pageSize)
  const titleOf = (id: string) => loaded?.titles.get(id)
  /** An amount off in the store's currency, or as a plain number when the currency didn't load. */
  const storeMoney = (amount: number) =>
    loaded?.currencyCode
      ? api.i18n.formatCurrency(amount, { currency: loaded.currencyCode })
      : api.i18n.formatNumber(amount, { minimumFractionDigits: 2 })
  const describePacks = (packs: readonly Pack[]) =>
    packSummary(packs, (pack) =>
      isAmountPack(pack)
        ? t("packSummary.amount", { amount: storeMoney(pack.amount), quantity: pack.quantity })
        : t("packSummary.percentage", { percent: pack.percent, quantity: pack.quantity })
    )

  const list = new Intl.ListFormat(api.i18n.locale, { type: "conjunction" })
  const blockers = shippingBlockers(rows)

  /** How many products a live offer covers, once the store's products are read and if there aren't too many. */
  const coveredCount = ({ offer, status }: OfferRow) =>
    offer && coverage && coverage.members.length < maxMembers && (status === "active" || status === "scheduled")
      ? coverage.members.filter(({ id, collectionIds }) => offerCovers(offer, id, collectionIds)).length
      : undefined

  const productNames = (products: readonly Member[]) => {
    const titles = products.slice(0, namedProducts).map(({ title }) => title)
    const more = products.length - titles.length
    return more > 0 ? t("overlap.productsMore", { titles: titles.join(", "), count: more }) : list.format(titles)
  }

  const coversNothing = (live: LiveOffer, scope: OfferScope) =>
    !coverage?.members.some(({ id, collectionIds }) => offerCovers({ ...live.offer, ...scope }, id, collectionIds))

  /** What saving the plan does to one offer, in a sentence or two. */
  const describeChange = (live: LiveOffer, scope: OfferScope) => {
    const { excludedCollectionIds, excludedProducts, droppedProducts } = scopeChange(live.offer, scope)
    const offer = live.discount.title
    const parts = [
      ...(excludedCollectionIds.length > 0
        ? [
            t("overlap.collections", {
              count: excludedCollectionIds.length,
              titles: list.format(excludedCollectionIds.map((id) => titleOf(id) ?? t("overlap.unnamed")))
            })
          ]
        : []),
      ...(excludedProducts > 0 ? [t("overlap.products", { count: excludedProducts })] : [])
    ]
    return [
      ...(parts.length > 0 ? [t("overlap.excludes", { offer, things: list.format(parts) })] : []),
      ...(droppedProducts > 0 ? [t("overlap.drops", { offer, count: droppedProducts })] : [])
    ].join(" ")
  }

  const appliesTo = ({ offer }: OfferRow) => {
    const names = offer
      ? [...offer.includeCollectionIds, ...offer.includeProductIds].flatMap((id) => titleOf(id) ?? [])
      : []
    if (names.length === 0) {
      return t(offer ? "bundles.unlisted" : "appliesTo.none")
    }
    return names.length === 1 ? names[0] : t("appliesTo.more", { first: names[0], count: names.length - 1 })
  }

  const runs = ({ discount }: Pick<OfferRow, "discount">) =>
    discount.endsAt
      ? t("runs.range", { start: date(discount.startsAt), end: date(discount.endsAt) })
      : t("runs.from", { start: date(discount.startsAt) })

  const count = (status: BundleDiscount["status"]) =>
    rows.filter(({ discount, offer }) => offer && discount.status === status).length
  const orders = rows.reduce((total, { discount }) => total + discount.usageCount, 0)

  const statusLabel = (status: StatusFilter) => {
    if (status === "all") {
      return t("bundles.allStatus")
    }
    return t(status === "incomplete" ? "status.incomplete" : "filters." + status)
  }
  const heading = (key: string) => {
    if (key === "actions") {
      return <span className="bundle-sr">{t("table.actions")}</span>
    }
    return key === "runs" ? t("bundles.date", { zone: api.i18n.formatTimeZone(zone, "short") }) : t("table." + key)
  }
  const coverageLabel = (count?: number) => {
    if (count === 0) {
      return <s-badge tone="warning">{t("appliesTo.noProducts")}</s-badge>
    }
    return count ? t("appliesTo.products", { count }) : "—"
  }
  const rewardConflicts = combinations?.rewards
    ? rows.filter(
        (row) =>
          row.status === "active" &&
          (combinations.blockedByRewards || combinations.products.get(row.discount.id) === false)
      )
    : []
  const placements = loaded?.storefront !== false && theme && coverage ? placementIssues(theme, coverage.eligible) : []
  const issues = [
    placements.length > 0,
    Boolean(coverage?.hiddenCollections),
    loaded?.storefront === false || Boolean(coverage?.eligible.length && !coverage.eligible.some((p) => p.url)),
    themeError,
    rewardsError,
    rewardConflicts.length > 0,
    coverageError,
    !loaded?.timeZone,
    Boolean(coverage && coverage.members.length >= maxMembers)
  ].filter(Boolean).length
  const canUseScope =
    plan.length > 0 &&
    plan.length <= 25 &&
    plan.every(({ scope }) => scope.includeCollectionIds.length + scope.includeProductIds.length > 0)
  const zone = loaded?.timeZone ?? "UTC"
  const header = (
    <>
      <header>
        <h1>{t("heading")}</h1>
        {rows.length > 0 && createButton()}
      </header>
      {rows.length > 0 && (
        <SectionSwitcher
          label={t("heading")}
          options={[
            { id: "offers", label: t("table.label") },
            { id: "check", label: t("check.heading") }
          ]}
          selected={checking ? "check" : "offers"}
          selectedLabel={(section) => t("bundles.selected", { section })}
          onSelect={(section) => setChecking(section === "check")}
          disabled={blocked}
        />
      )}
      {opening && <output>{t("bundles.pending")}</output>}
    </>
  )
  if (checking && loaded && !loadFailed && !stale) {
    return (
      <main className="bundles">
        {header}
        <ProductCheck
          api={api}
          productCombinations={combinations?.products}
          discounts={loaded.discounts}
          theme={loaded?.storefront === false ? undefined : theme}
          onEdit={edit}
          date={date}
          describePacks={describePacks}
        />
      </main>
    )
  }
  return (
    <main className="bundles">
      {header}
      {(loadFailed || stale) && (
        <s-banner
          tone={loadFailed ? "critical" : "warning"}
          heading={t(loadFailed ? "loadFailed.heading" : "bundles.recheck")}
        >
          {loadFailed && t(permission ? "bundles.permission" : "loadFailed.body")}
          <s-button slot="secondary-actions" ref={reloadRef} icon="refresh" loading={refreshing} onClick={reload}>
            {t("bundles.reload")}
          </s-button>
        </s-banner>
      )}
      {loaded && (
        <PageBanner t={t} loaded={loaded} syncFailed={syncFailed} connectFailed={connectFailed} onRetry={reload} />
      )}
      {!loaded && !loadFailed && (
        <section aria-live="polite" className="bundle-card">
          <h2>{t(slow ? "bundles.slow" : "bundles.loading")}</h2>
          <div className="bundle-skeleton" />
          <div className="bundle-skeleton" />
        </section>
      )}
      {loaded && rows.length === 0 ? (
        <section className="bundle-card bundle-empty">
          <s-icon type="layer" tone="neutral" />
          <h2>{t("empty.heading")}</h2>
          <p>{t("empty.body")}</p>
          {loaded.storefront === false && <p>{t("bundles.noStore")}</p>}
          {createButton()}
        </section>
      ) : null}
      {loaded && rows.length > 0 && (
        <>
          <section className="bundle-metrics" aria-label={t("metrics.label")}>
            {(["active", "scheduled"] as const).map((status) => (
              <s-clickable
                key={status}
                background={filter === status ? "subdued" : "base"}
                aria-pressed={filter === status}
                onClick={() => {
                  setFilter(filter === status ? "all" : status)
                  setPage(0)
                }}
              >
                <div>
                  {t("metrics." + status)}
                  <strong>{api.i18n.formatNumber(count(status === "active" ? "ACTIVE" : "SCHEDULED"))}</strong>
                </div>
              </s-clickable>
            ))}
            <div>
              {t("metrics.orders")}
              <strong>{api.i18n.formatNumber(orders)}</strong>
            </div>
            <div>
              {t("metrics.automatic")}
              <strong>
                {loaded.activeAutomatic === undefined
                  ? "—"
                  : t("metrics.automaticValue", { count: loaded.activeAutomatic, max: maxActiveAutomaticDiscounts })}
              </strong>
            </div>
          </section>
          {issues > 0 && (
            <details className="bundle-card bundle-checks">
              <summary>
                <s-icon type="alert-triangle" tone="warning" />
                <strong>{t("bundles.storeChecks", { count: issues })}</strong>
                <span className="bundle-review">
                  {t("bundles.review")}
                  <s-icon type="chevron-down" tone="neutral" />
                </span>
                <span className="bundle-hide">
                  {t("bundles.hide")}
                  <s-icon type="chevron-up" tone="neutral" />
                </span>
              </summary>
              {rewardConflicts.length > 0 && (
                <div>
                  <h2>{t("bundles.rewards", { count: rewardConflicts.length })}</h2>
                  <p>{t("bundles.rewardsBody")}</p>
                  <strong>{t("bundles.affectedOffers")}</strong>
                  <ul className="bundle-affected">
                    {rewardConflicts
                      .slice(0, showAllConflicts ? undefined : conflictPreviewSize)
                      .map(({ discount }) => (
                        <li key={discount.id}>
                          {blocked ? discount.title : <s-link onClick={() => edit(discount)}>{discount.title}</s-link>}
                        </li>
                      ))}
                  </ul>
                  {rewardConflicts.length > conflictPreviewSize && (
                    <s-button
                      variant="tertiary"
                      aria-expanded={showAllConflicts}
                      onClick={() => setShowAllConflicts(!showAllConflicts)}
                    >
                      {showAllConflicts
                        ? t("bundles.showFewer")
                        : t("bundles.showMore", { count: rewardConflicts.length - conflictPreviewSize })}
                    </s-button>
                  )}
                  <s-link href="/rewards">{t("bundles.reviewRewards")}</s-link>
                </div>
              )}
              {theme &&
                placements.map(({ template, state, product }) => (
                  <div key={template}>
                    <h2>{t("bundles.theme")}</h2>
                    <p>{t("bundles.placement." + state, { theme: theme.name, template })}</p>
                    <s-link href={bundleEditorUrl(theme, template, api.appId, product.url)}>
                      {t("bundles.themeLink")}
                    </s-link>
                    {product.url && (
                      <s-link href={product.url} target="_blank">
                        {t("bundles.viewProduct")}
                      </s-link>
                    )}
                  </div>
                ))}
              {coverage?.hiddenCollections && <p>{t("bundles.hiddenCollections")}</p>}
              {loaded.storefront === false && <p>{t("bundles.noStore")}</p>}
              {loaded.storefront !== false &&
                Boolean(coverage?.eligible.length) &&
                !coverage?.eligible.some((p) => p.url) && <p>{t("bundles.noPreview")}</p>}
              {coverage && coverage.members.length >= maxMembers && <p>{t("bundles.partial")}</p>}
              {themeError && <p>{t("bundles.themeError")}</p>}
              {rewardsError && <p>{t("bundles.rewardsError")}</p>}
              {coverageError && <p>{t("bundles.coverageFailed")}</p>}
              {!loaded.timeZone && <p>{t("bundles.shopError")}</p>}
              <s-box padding="none base base">
                <s-button variant="secondary" icon="refresh" loading={refreshing} onClick={reload}>
                  {t("bundles.refresh")}
                </s-button>
              </s-box>
            </details>
          )}
          {groups.length > 0 ? (
            <s-banner
              tone="warning"
              heading={t("overlap.heading", {
                count: groups.reduce((total, { products }) => total + products.length, 0)
              })}
            >
              {t("overlap.body")}
              <s-button slot="secondary-actions" disabled={blocked} commandFor={overlapModalId} command="--show">
                {t("overlap.choose")}
              </s-button>
            </s-banner>
          ) : null}
          {blockers.length > 0 && (loaded?.activeShipping ?? 0) > 0 ? (
            <s-banner tone="warning" heading={t("shipping.heading", { count: blockers.length })}>
              <s-stack gap="small-300">
                <s-paragraph>{t("shipping.body", { count: blockers.length })}</s-paragraph>
                <s-paragraph>
                  {t("shipping.fix")}{" "}
                  {list.formatToParts(blockers.map(({ discount }) => discount.title)).map((part, index, parts) => {
                    // Offers can share a title, so each link finds its offer by its place in the list.
                    const blocker = blockers[parts.slice(0, index).filter(({ type }) => type === "element").length]
                    return part.type === "element" && blocker ? (
                      <s-link key={blocker.discount.id} onClick={() => edit(blocker.discount)}>
                        {part.value}
                      </s-link>
                    ) : (
                      part.value
                    )
                  })}
                  .
                </s-paragraph>
              </s-stack>
            </s-banner>
          ) : null}

          <section className="bundle-list" aria-label={t("table.label")} aria-busy={refreshing}>
            <div className="bundle-tools">
              <div className="bundle-search">
                <s-search-field
                  ref={searchRef}
                  label={t("table.search")}
                  labelAccessibilityVisibility="exclusive"
                  placeholder={t("table.search")}
                  value={search}
                  onInput={(event) => {
                    setSearch(event.currentTarget.value)
                    setPage(0)
                  }}
                />
              </div>
              <div className="bundle-status">
                <s-select
                  label={t("table.status")}
                  labelAccessibilityVisibility="exclusive"
                  value={filter}
                  onChange={(event) => {
                    setFilter(statusFilters.find((status) => status === event.currentTarget.value) ?? "all")
                    setPage(0)
                  }}
                >
                  {statusFilters.map((status) => (
                    <s-option key={status} value={status}>
                      {statusLabel(status)}
                    </s-option>
                  ))}
                </s-select>
              </div>
            </div>
            {!coverage && !coverageError && <output>{t("bundles.checkLoading")}</output>}
            <table>
              <thead>
                <tr>
                  {["offer", "status", "packs", "appliesTo", "runs", "orders", "actions"].map((key) => (
                    <th key={key} scope="col">
                      {heading(key)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {pageRows.map((row) => {
                  const { offer, discount, status } = row
                  const covered = coveredCount(row)
                  const id = numericId(discount.id)
                  const hasExclusions =
                    offer && (offer.excludeProductIds.length > 0 || offer.excludeCollectionIds.length > 0)
                  return (
                    <tr key={discount.id}>
                      <th scope="row">
                        <s-clickable borderRadius="small" disabled={blocked} onClick={() => edit(discount)}>
                          <s-text type="strong" color={blocked ? "subdued" : "base"}>
                            {discount.title}
                          </s-text>
                        </s-clickable>
                        <small>{hasExclusions ? t("bundles.scope", { scope: appliesTo(row) }) : appliesTo(row)}</small>
                      </th>
                      <td>
                        <s-badge {...statusBadges[status]}>{t("status." + status)}</s-badge>
                      </td>
                      <td>
                        {offer ? (
                          <>
                            {describePacks(offer.packs)}
                            <small>{t("counting." + offer.count)}</small>
                          </>
                        ) : (
                          t("packsMissing")
                        )}
                      </td>
                      <td>{coverageLabel(covered)}</td>
                      <td>{runs(row)}</td>
                      <td>
                        <span className="bundle-mobile">{t("table.orders")} </span>
                        {api.i18n.formatNumber(discount.usageCount)}
                      </td>
                      <td>
                        <s-button
                          variant="tertiary"
                          icon="menu-horizontal"
                          commandFor={`actions-${id}`}
                          disabled={blocked}
                          loading={busyId === discount.id}
                          accessibilityLabel={t("actions.label", { title: discount.title })}
                        />
                        <s-menu id={`actions-${id}`} accessibilityLabel={t("actions.label", { title: discount.title })}>
                          {discount.status === "ACTIVE" ? (
                            <s-button onClick={() => void change(discount, "deactivate")}>
                              {t("actions.deactivate")}
                            </s-button>
                          ) : (
                            <s-button disabled={!offer} onClick={() => void change(discount, "activate")}>
                              {t("actions.activate")}
                            </s-button>
                          )}
                          <s-button
                            tone="critical"
                            commandFor={deleteModalId}
                            command="--show"
                            onClick={() => setPendingDelete(discount)}
                          >
                            {t("actions.delete")}
                          </s-button>
                        </s-menu>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            {shown.length === 0 && (
              <div className="bundle-empty">
                <h2>{t("table.noMatches")}</h2>
                <p>{t("table.noMatchesBody")}</p>
                <s-button
                  variant="secondary"
                  onClick={() => {
                    searchRef.current?.focus()
                    setSearch("")
                    setFilter("all")
                    setPage(0)
                  }}
                >
                  {t("bundles.clear")}
                </s-button>
              </div>
            )}
            <footer className={pageCount > 1 ? undefined : "bundle-sr"}>
              <output>
                {pageCount > 1
                  ? t("bundles.range", {
                      first: pageIndex * pageSize + 1,
                      last: pageIndex * pageSize + pageRows.length,
                      total: shown.length
                    })
                  : t("bundles.results", { count: shown.length })}
              </output>
              {pageCount > 1 && (
                <s-button-group gap="none" accessibilityLabel={t("table.label")}>
                  <s-button
                    slot="secondary-actions"
                    icon="chevron-left"
                    accessibilityLabel={t("bundles.prev")}
                    disabled={pageIndex === 0}
                    onClick={() => setPage(pageIndex - 1)}
                  />
                  <s-button
                    slot="secondary-actions"
                    icon="chevron-right"
                    accessibilityLabel={t("bundles.nextPage")}
                    disabled={pageIndex + 1 >= pageCount}
                    onClick={() => setPage(pageIndex + 1)}
                  />
                </s-button-group>
              )}
            </footer>
          </section>
        </>
      )}
      <s-link href="shopify://admin/discounts">{t("allDiscounts")}</s-link>
      <s-modal id={overlapModalId} ref={overlapModalRef} heading={t("overlap.dialogHeading")}>
        <s-stack gap="base">
          <s-paragraph>{t("overlap.dialogBody")}</s-paragraph>
          {choices.map(({ group, keep }) => (
            <s-choice-list
              key={groupKey(group)}
              name={groupKey(group)}
              label={t("overlap.question", { count: group.products.length })}
              details={t("overlap.shared", { products: productNames(group.products) })}
              values={[keep.discount.id]}
              onChange={(event) => {
                const [value] = event.currentTarget.values
                if (value) {
                  setKeepChoices((current) => new Map(current).set(groupKey(group), value))
                }
              }}
            >
              {group.offers.map(({ discount, offer }) => (
                <s-choice key={discount.id} value={discount.id}>
                  {discount.title}
                  <s-text slot="details">
                    {t("overlap.details", {
                      status: t(`status.${discount.status === "ACTIVE" ? "active" : "scheduled"}`),
                      dates: runs({ discount }),
                      packs: describePacks(offer.packs)
                    })}
                  </s-text>
                </s-choice>
              ))}
            </s-choice-list>
          ))}
          {!canUseScope && (
            <s-banner tone="critical">{t(plan.length > 25 ? "bundles.planLimit" : "bundles.wouldEmpty")}</s-banner>
          )}
          {plan.length > 0 ? (
            <s-box padding="base" background="subdued" borderRadius="base">
              <s-stack gap="small-300">
                <s-text type="strong">{t("overlap.changes")}</s-text>
                <s-unordered-list>
                  {plan.map(({ live, scope }) => (
                    <s-list-item key={live.discount.id}>
                      {describeChange(live, scope)}{" "}
                      {coversNothing(live, scope) ? <s-badge tone="warning">{t("overlap.empty")}</s-badge> : null}
                    </s-list-item>
                  ))}
                </s-unordered-list>
              </s-stack>
            </s-box>
          ) : null}
        </s-stack>
        <s-button
          slot="primary-action"
          variant="primary"
          disabled={blocked || !canUseScope}
          loading={savingKeeps}
          onClick={() => void saveKeeps()}
        >
          {t("overlap.save", { count: plan.length })}
        </s-button>
        <s-button slot="secondary-actions" commandFor={overlapModalId} command="--hide">
          {t("overlap.cancel")}
        </s-button>
      </s-modal>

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
          disabled={blocked}
          onClick={() => pendingDelete && void change(pendingDelete, "delete")}
        >
          {t("delete.confirm")}
        </s-button>
        <s-button slot="secondary-actions" commandFor={deleteModalId} command="--hide">
          {t("delete.cancel")}
        </s-button>
      </s-modal>
    </main>
  )
}

type PageBannerProps = {
  t: Translate
  loaded: Loaded
  syncFailed: boolean
  connectFailed: boolean
  onRetry: () => void
}

/**
 * The one problem most worth fixing first, if any: a failed storefront sync, then an unreachable sync Worker, then the
 * discount limit.
 */
function PageBanner({ t, loaded, syncFailed, connectFailed, onRetry }: PageBannerProps) {
  if (syncFailed || connectFailed) {
    const key = syncFailed ? "sync" : "connect"
    return (
      <s-banner tone={syncFailed ? "critical" : "warning"} heading={t(`${key}.heading`)}>
        {t(`${key}.body`)}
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
  return null
}
