import type { Api } from "@shopify/ui-extensions/admin.app.home.render"
import { useEffect, useRef, useState } from "preact/hooks"
import {
  type BundleDiscount,
  fetchBundleDiscounts,
  fetchTitles,
  numericId,
  waitForDiscounts
} from "../../../shared/adminApi"
import { conflicts, fetchMembers, maxMembers, type Member, scopeCollections } from "../../../shared/coverage"
import { isAmountPack, offerCovers, type OfferConfig, type OfferScope, type Pack } from "../../../shared/offer"
import { type Money, PackPriceTable, type Translate } from "../../../shared/PackPriceTable"
import { type LiveOffer, liveOffers, syncStorefrontOffers } from "../../../shared/storefrontOffers"
import { connectSyncWorker } from "../../../shared/syncWorker"
import {
  type CheckedProduct,
  deleteOffer,
  fetchShop,
  fetchFunctionId,
  fetchProductCollections,
  OfferTooLargeError,
  saveScopes,
  searchProducts,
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
  type OfferStatus,
  offerRows,
  offersForProduct,
  packSummary,
  scopeChange,
  shippingBlockers,
  type StatusFilter,
  statusFilters
} from "./offerIndex"

const pageSize = 20
const deleteModalId = "delete-offer"
const overlapModalId = "shared-products"
const searchDelayMs = 250
/** The overlap dialog names this many of a group's products, then says how many more. */
const namedProducts = 3

type Loaded = {
  discounts: BundleDiscount[]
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
  /** Whether the sync Worker couldn't be reached, so offers changed elsewhere won't reach product pages on their own. */
  const [connectFailed, setConnectFailed] = useState(false)
  /**
   * Products in more than one offer, and every product the offers cover. Read after the offers, as it can take a few
   * requests.
   */
  const [coverage, setCoverage] = useState<{ groups: ConflictGroup[]; members: Member[] }>()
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

  useEffect(() => {
    let current = true
    api.loading(true)
    // Coverage from before a change would show overlaps it fixed, and plans would start from the old settings.
    setCoverage(undefined)
    void (async () => {
      try {
        const [discounts, shop, functionId] = await Promise.all([
          fetchBundleDiscounts(api.query),
          fetchShop(api.query).catch(() => undefined),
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
          activeAutomatic: shop?.activeAutomatic,
          activeShipping: shop?.activeShipping,
          currencyCode: shop?.currencyCode,
          functionId: functionId ?? discounts[0]?.functionId,
          titles
        })
        setLoadFailed(false)
        const live = liveOffers(discounts)
        const scopes = live.map(({ offer }) => offer)
        void (live.length > 0 ? fetchMembers(api.query, scopes, scopeCollections(scopes)) : Promise.resolve([]))
          .then((members) => ({ groups: groupConflicts(conflicts(live, members)), members }))
          .catch(() => undefined)
          .then((found) => {
            if (current) {
              setCoverage(found)
            }
          })
        await Promise.all([
          syncStorefrontOffers(api.query, discounts)
            .then(() => setSyncFailed(false))
            .catch(() => setSyncFailed(true)),
          connectSyncWorker(api.auth.idToken)
            .then(() => setConnectFailed(false))
            .catch(() => setConnectFailed(true))
        ])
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

  /**
   * Opens Shopify's discount page for a new or existing offer. After a save, it waits until Shopify lists the change,
   * which takes a few seconds, then reloads the list.
   */
  async function openDiscount(intent: string, options: { value?: string }) {
    const invoke = api.intents.invoke
    if (!invoke || !loaded?.functionId) {
      return
    }
    const activity = await invoke(intent, { ...options, data: { functionId: loaded.functionId } })
    const response = await activity.complete
    if (response?.code === "ok") {
      api.loading(true)
      const before = versions(loaded.discounts)
      await waitForDiscounts(api.query, (listed) => versions(listed) !== before).catch(() => undefined)
    }
    reload()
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
    setSavingKeeps(true)
    try {
      await saveScopes(api.query, plan)
      overlapModalRef.current?.hideOverlay()
      api.toast.show(t("overlap.saved", { count: plan.length }), {
        action: t("overlap.undo"),
        onAction: () => void undoKeeps(plan.map(({ live }) => ({ live, scope: live.offer })))
      })
      setKeepChoices(new Map())
      reload()
    } catch (error) {
      if (error instanceof OfferTooLargeError) {
        api.toast.show(t("overlap.tooLarge", { offer: error.title }), { isError: true })
      } else {
        api.toast.show(error instanceof Error ? error.message : t("toast.failed"), { isError: true })
      }
    } finally {
      setSavingKeeps(false)
    }
  }

  async function undoKeeps(previous: { live: LiveOffer; scope: OfferConfig }[]) {
    api.loading(true)
    try {
      await saveScopes(api.query, previous)
      api.toast.show(t("overlap.undone"))
    } catch (error) {
      api.toast.show(error instanceof Error ? error.message : t("toast.failed"), { isError: true })
    } finally {
      api.loading(false)
      reload()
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
  /** An amount off in the store's currency, or as a plain number when the currency didn't load. */
  const storeMoney = (amount: number) =>
    loaded?.currencyCode
      ? money({ amount, currencyCode: loaded.currencyCode })
      : api.i18n.formatNumber(amount, { minimumFractionDigits: 2 })
  const describePacks = (packs: readonly Pack[]) =>
    packSummary(packs, (pack) =>
      isAmountPack(pack)
        ? t("packSummary.amount", { amount: storeMoney(pack.amount), quantity: pack.quantity })
        : t("packSummary.percentage", { percent: pack.percent, quantity: pack.quantity })
    )

  const list = new Intl.ListFormat(undefined, { type: "conjunction" })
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
      return t("appliesTo.none")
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

  return (
    <s-page heading={t("heading")}>
      {/* The empty state carries the only Create offer button until there's an offer. */}
      {rows.length > 0 ? createButton("primary-action") : null}
      <s-button slot="secondary-actions" href="shopify://admin/discounts">
        {t("allDiscounts")}
      </s-button>

      {loaded ? (
        <PageBanner t={t} loaded={loaded} syncFailed={syncFailed} connectFailed={connectFailed} onRetry={reload} />
      ) : null}
      {groups.length > 0 ? (
        <s-banner
          tone="warning"
          heading={t("overlap.heading", { count: groups.reduce((total, { products }) => total + products.length, 0) })}
        >
          {t("overlap.body")}
          <s-button slot="secondary-actions" commandFor={overlapModalId} command="--show">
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
                  <s-link
                    key={blocker.discount.id}
                    onClick={() => void openDiscount("edit:shopify/Discount", { value: blocker.discount.id })}
                  >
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
                  const covered = coveredCount(row)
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
                      <s-table-cell>
                        {offer ? (
                          <s-stack gap="small-500">
                            <s-text>{describePacks(offer.packs)}</s-text>
                            <s-text color="subdued">{t(`counting.${offer.count}`)}</s-text>
                          </s-stack>
                        ) : (
                          t("packsMissing")
                        )}
                      </s-table-cell>
                      <s-table-cell>
                        <s-stack gap="small-500">
                          <s-text>{appliesTo(row)}</s-text>
                          {covered === 0 ? (
                            <s-stack direction="inline">
                              <s-badge tone="warning">{t("appliesTo.noProducts")}</s-badge>
                            </s-stack>
                          ) : null}
                          {covered ? (
                            <s-text color="subdued">{t("appliesTo.products", { count: covered })}</s-text>
                          ) : null}
                        </s-stack>
                      </s-table-cell>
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
        <s-button slot="primary-action" variant="primary" loading={savingKeeps} onClick={() => void saveKeeps()}>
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
            popularQuantity={shown.offer.popularQuantity}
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
