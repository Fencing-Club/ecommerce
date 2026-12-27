import "./rewards.css"
import { useEffect, useRef, useState } from "preact/hooks"
import {
  assertCurrentRewards,
  StaleRewardsError,
  enableCheckoutRule,
  type RewardsState,
  savedRewardsOn,
  saveGifts,
  syncStorefrontRewards
} from "../../../shared/rewardsAdmin"
import { type GiftProduct } from "../../../shared/rewardsCatalog"
import { type ResultPeriod, type RewardResults } from "../../../shared/rewardsResults"
import { ratesFingerprint } from "../../../shared/rewardsShipping"
import type { AdminApi } from "../adminApi"
import { SaveBar } from "../SaveBar"
import { SectionSwitcher } from "../SectionSwitcher"
import { createFormat, type Format } from "./format"
import { shippingSettingsUrl } from "./FreeShippingSection"
import { GiftDialog, type GiftTarget } from "./GiftDialog"
import { GiftsSection, ids, tierName } from "./GiftsSection"
import { currencyFieldId, OtherCurrenciesSection } from "./OtherCurrenciesSection"
import { Overview, type View } from "./Overview"
import { DiscountList, dismiss, isDismissed } from "./parts"
import { ResultsSection } from "./ResultsSection"
import { fetchOtherDiscounts, loadResults, type OtherDiscounts } from "./rewardsApi"
import {
  checkForm,
  giftName,
  type Problem,
  type ProblemField,
  productGiftCount,
  type RewardsForm,
  type TakeOver,
  scheduleState,
  toForm
} from "./rewardsForm"
import { sameDraft, saveRewardsDraft, type SaveError, readRewards } from "./rewardsSave"
import { ShippingEditor } from "./ShippingEditor"
import { type Placement, loadThemeShowsRewards, rewardsEmbedHandle } from "./themeRewards"
import { TierRulesDialog } from "./TierRulesDialog"

const saveBarId = "rewards-save-bar"
const problemsId = "rewards-problems"
const saveErrorId = "rewards-save-error"
/** The banner of discounts that don't combine with Rewards, which stays dismissed until they change. */
const blockingBanner = "blocking-discounts"

type Loaded = {
  state: RewardsState
  others: OtherDiscounts
  /** The rates as the page read them, so a save stops when they changed in the shipping settings since. */
  fingerprint: string
}

const noOthers: OtherDiscounts = { blockingGifts: [], freeShipping: [] }

/** The element each problem's link moves focus to. */
function fieldId(field: ProblemField) {
  const tier = /^tier\.(.+)\.(minimum|gifts|rules)$/.exec(field)
  if (tier) {
    const [, tierId, part] = tier
    if (part === "minimum") {
      return ids.tierMinimum(tierId)
    }
    return part === "gifts" ? ids.addGift(tierId) : ids.tierRules(tierId)
  }
  const currency = /^currency\.([A-Z]+)\.(.+)$/.exec(field)
  if (currency) {
    return currencyFieldId(currency[1], currency[2])
  }
  const fixed: Record<string, string> = {
    "freeShipping.minimum": "free-shipping-minimum",
    "freeShipping.name": "free-shipping-name",
    "freeShipping.zones": "free-shipping-zones",
    "freeShipping.tags": "free-shipping-tags",
    "freeShipping.dates": "free-shipping-end-date",
    "gifts.tags": "gifts-tags",
    "gifts.exclusionTags": "gifts-exclusion-tags",
    "gifts.collections": "gifts-collections",
    "gifts.dates": "gifts-end-date",
    "gifts.tiers": ids.addTier
  }
  return fixed[field]
}

/** Moves focus once the page has drawn its latest change. */
function focusLater(id: string) {
  setTimeout(() => {
    const element = document.getElementById(id)
    element?.scrollIntoView({ block: "center" })
    element?.focus()
  })
}

/** A grey bar where text will be, while the page loads. */
const Bar = ({ size }: { size: "small" | "large" }) => (
  <s-box background="subdued" borderRadius="base" blockSize={size === "small" ? "12px" : "32px"} />
)

function Skeleton({ format }: { format: Format }) {
  const { t } = format
  const section = (heading: string) => (
    <s-section>
      <s-stack gap="base">
        <s-heading>{heading}</s-heading>
        <Bar size="small" />
        <Bar size="large" />
        <Bar size="large" />
      </s-stack>
    </s-section>
  )
  return (
    <main className="rw" aria-busy="true">
      <h1>{t("rewards.heading")}</h1>
      <output className="rw-sub">{t("rewards.skeleton")}</output>
      <div className="rw-layout">
        <div className="rw-column">
          {section(t("rewards.home.byAmount"))}
          {section(t("rewards.home.test"))}
        </div>
        {section(t("rewards.home.checks"))}
      </div>
    </main>
  )
}

/**
 * Rewards: free shipping and gifts at cart amounts. The page reads the rates, the Rewards discount and its checkout
 * rules, and saves them together through the admin's save bar. Opening it, and each save, rebuilds the storefront copy.
 */
export function RewardsPage({ api }: { api: AdminApi }) {
  const [view, setView] = useState<View>("overview")
  const [selected, select] = useState("")
  const [refresh, refreshResults] = useState(0)
  const [checking, setChecking] = useState(false)
  const [unchecked, setUnchecked] = useState(false)
  const [refreshFailed, setRefreshFailed] = useState(false)
  const themeRequest = useRef(0)
  const savedToast = useRef<string | undefined>(undefined)
  const [loaded, setLoaded] = useState<Loaded>()
  const [loadFailed, setLoadFailed] = useState(false)
  const [products, setProducts] = useState<Map<string, GiftProduct>>(new Map())
  const [form, setForm] = useState<RewardsForm>()
  const [saved, setSaved] = useState<RewardsForm>()
  const [takeOver, setTakeOver] = useState<TakeOver | null>(null)
  const [tried, setTried] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<SaveError | null>(null)
  const [copyFailed, setCopyFailed] = useState(false)
  const [fixing, setFixing] = useState(false)
  const [blockingDismissed, setBlockingDismissed] = useState(false)
  const [dialog, setDialog] = useState<GiftTarget | null>(null)
  /** The tier whose own dates and customers are being edited. */
  const [rulesTierId, setRulesTierId] = useState<string | null>(null)
  /** The button that opened a dialog, which gets focus back when it closes. */
  const [opener, setOpener] = useState<string | null>(null)
  const [period, setPeriod] = useState<ResultPeriod>(30)
  /** The period's results: undefined while they first load, null when they couldn't. */
  const [results, setResults] = useState<RewardResults | null>()
  const [resultsLoading, setResultsLoading] = useState(true)
  /** Whether the live theme shows Rewards, or undefined until the page has read it or when it couldn't. */
  const [themeShows, setThemeShows] = useState<Placement | null>()

  /** Reads the live theme again, once a reward is on, for the theme banner. */
  const checkTheme = (current: RewardsState) => {
    const id = ++themeRequest.current
    setThemeShows(undefined)
    if (savedRewardsOn(current)) {
      const complete = (result: Placement | null) => {
        if (id === themeRequest.current) {
          setThemeShows(result)
        }
      }
      loadThemeShowsRewards(api.query).then(complete, () => complete(null))
    }
  }

  useEffect(() => {
    if (view !== "results") {
      return
    }
    const controller = new AbortController()
    setResults(undefined)
    setResultsLoading(true)
    const read = async () => {
      const next = await loadResults(api, period, controller.signal).catch(() => null)
      if (!controller.signal.aborted) {
        setResults(next)
        setResultsLoading(false)
      }
    }
    void read()
    return () => controller.abort()
  }, [api, period, refresh, view])

  const sync = (state: RewardsState) => {
    setCopyFailed(false)
    syncStorefrontRewards(api.query, state).catch(() => setCopyFailed(true))
  }

  /** Shows the store as it is now, keeping edits to a section whose save failed. */
  const show = (state: RewardsState, keep: Partial<RewardsForm> = {}) => {
    const fresh = toForm(state.settings, state.zones, {
      timeZone: state.shop.timeZone,
      otherCurrencies: state.shop.otherCurrencies,
      collections: state.collections,
      stock: state.stock,
      model: state.model,
      shippingBlocked: state.shippingBlocked
    })
    setLoaded((current) => ({
      state,
      others: current?.others ?? noOthers,
      fingerprint: ratesFingerprint(state.zones, state.settings.freeShipping.rateIds)
    }))
    setProducts((current) => (keep.gifts ? new Map([...current, ...state.products]) : new Map(state.products)))
    setSaved(fresh)
    setForm({ ...fresh, ...keep })
  }

  const load = async () => {
    setLoadFailed(false)
    setRefreshFailed(false)
    setChecking(true)
    api.loading(true)
    try {
      const [state, others] = await Promise.all([readRewards(api), fetchOtherDiscounts(api.query).catch(() => null)])
      show(state)
      setUnchecked(!others)
      setLoaded((current) => current && { ...current, others: others ?? noOthers })
      setBlockingDismissed(isDismissed(blockingBanner, others?.blockingGifts ?? []))
      setTakeOver(null)
      setSaveError(null)
      setTried(false)
      refreshResults((value) => value + 1)
      sync(state)
      checkTheme(state)
    } catch {
      setLoadFailed(true)
      setRefreshFailed(true)
    } finally {
      setChecking(false)
      api.loading(false)
    }
  }

  useEffect(() => {
    void load()
    // Loads once when the page opens.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const dirty = Boolean(form && saved && (!sameDraft(form, saved) || takeOver !== null))

  useEffect(() => {
    if (dirty && savedToast.current) {
      api.toast.hide?.(savedToast.current)
      savedToast.current = undefined
    }
  }, [dirty, api])

  const timeZone = loaded?.state.shop.timeZone ?? "UTC"
  const format = createFormat(api.i18n, loaded?.state.shop.currency ?? "USD", timeZone)
  const { t } = format

  if (!loaded || !form || !saved) {
    return loadFailed ? (
      <s-page heading={t("rewards.heading")}>
        <s-banner tone="critical" heading={t("rewards.loadFailed.heading")}>
          {t("rewards.loadFailed.body")}
          <s-button slot="secondary-actions" onClick={() => void load()}>
            {t("rewards.tryAgain")}
          </s-button>
        </s-banner>
      </s-page>
    ) : (
      <Skeleton format={format} />
    )
  }

  const { state, others } = loaded
  const sources = { timeZone, otherCurrencies: state.shop.otherCurrencies }
  const problems: Problem[] = tried ? checkForm(form, saved, sources) : []
  /** A problem's message, naming the lower tier's amount when a currency's amount isn't more than it. */
  const problemMessage = ({ message, before }: Problem) =>
    before
      ? t(`rewards.checks.${message}`, {
          amount: format.moneyIn(before.amount, before.currency),
          tier: t("rewards.gifts.tier", { amount: format.money(before.minimum) })
        })
      : t(`rewards.checks.${message}`)
  const errors: Record<string, string | undefined> = Object.fromEntries(
    problems.map((problem) => [
      problem.field,
      problem.message === "uniqueAmount" ? t("rewards.checks.amountUsed") : problemMessage(problem)
    ])
  )
  const problemText = (problem: Problem) => {
    const message = problemMessage(problem)
    const tier = problem.tierId && form.gifts.tiers.find((each) => each.id === problem.tierId)
    if (!tier) {
      return message
    }
    const first = tier.gifts[0]
    const label = problem.message === "uniqueAmount" && first ? giftName(first, products) : tierName(tier, format)
    return t("rewards.checks.inTier", { tier: label, problem: message })
  }

  const busy = saving || checking || fixing
  const hasCurrencies = state.shop.otherCurrencies.length > 0 && form.gifts.tiers.length > 0
  const active = view === "currencies" && !hasCurrencies ? "gifts" : view
  const open = (next: View, id?: string) => {
    setView(next)
    if (id) {
      focusLater(id)
    } else {
      window.scrollTo({ top: 0 })
    }
  }
  const review = (field: ProblemField) => {
    if (field.startsWith("currency.")) {
      select(field.split(".")[1])
      open("currencies", fieldId(field))
      return
    }
    open(field.startsWith("freeShipping.") ? "shipping" : "gifts", fieldId(field))
  }
  const save = async () => {
    if (busy || !dirty || saveError === "stale") {
      return
    }
    setTried(true)
    if (checkForm(form, saved, sources).length > 0) {
      focusLater(problemsId)
      return
    }
    setSaving(true)
    setSaveError(null)
    api.loading(true)
    try {
      const result = await saveRewardsDraft({
        api,
        state,
        form,
        saved,
        products,
        takeOver,
        fingerprint: loaded.fingerprint
      })
      if (result.next) {
        show(result.next, result.keep)
        sync(result.next)
        if (!result.keep.freeShipping) {
          setTakeOver(null)
        }
        checkTheme(result.next)
      }
      setSaveError(result.error)
      if (result.error) {
        focusLater(saveErrorId)
      } else {
        setTried(false)
        savedToast.current = api.toast.show(t("rewards.saved"))
      }
    } catch (error) {
      setSaveError(error instanceof StaleRewardsError ? "stale" : "failed")
      focusLater(saveErrorId)
    } finally {
      setSaving(false)
      api.loading(false)
    }
  }

  const discard = () => {
    setForm(saved)
    setTakeOver(null)
    setTried(false)
    if (saveError === "stale") {
      void load()
    }
    setSaveError(null)
  }

  /** Runs a fix from a banner, then reads the store again. */
  const fix = async (action: () => Promise<unknown>) => {
    setFixing(true)
    api.loading(true)
    try {
      await assertCurrentRewards(api.query, state)
      await action()
      const next = await readRewards(api)
      show(next, dirty ? { freeShipping: form.freeShipping, gifts: form.gifts } : {})
      sync(next)
    } catch {
      api.toast.show(t("rewards.errors.failed.heading"), { isError: true })
    } finally {
      setFixing(false)
      api.loading(false)
    }
  }

  const { validation } = state.checkout
  const enabled = state.settings.gifts.on && state.settings.gifts.tiers.length > 0
  const missing =
    enabled &&
    (!state.checkout.discount ||
      !validation ||
      (state.checkout.discount.status === "EXPIRED" && scheduleState(state.settings.gifts) !== "ended"))
  const embedLink = `shopify://admin/themes/current/editor?context=apps&activateAppId=${api.appId}/${rewardsEmbedHandle}`
  const dialogTier = dialog ? form.gifts.tiers.find((tier) => tier.id === dialog.tierId) : undefined
  const rulesTier = form.gifts.tiers.find((tier) => tier.id === rulesTierId) ?? null
  const updateTier = (next: RewardsForm["gifts"]["tiers"][number]) =>
    setForm({
      ...form,
      gifts: { ...form.gifts, tiers: form.gifts.tiers.map((each) => (each.id === next.id ? next : each)) }
    })
  const browseCollections = async (chosen: readonly string[], most: number) => {
    try {
      return await api.pickCollections(chosen, most)
    } catch {
      api.toast.show(t("rewards.errors.failed.heading"), { isError: true })
      return null
    }
  }
  const saveErrorText = saveError && {
    heading: t(`rewards.errors.${saveError}.heading`),
    body: t(`rewards.errors.${saveError}.body`)
  }

  return (
    <main className="rw">
      <SaveBar
        id={saveBarId}
        api={api}
        dirty={dirty}
        saving={saving}
        disabled={busy || saveError === "stale"}
        onSave={() => void save()}
        onDiscard={discard}
      />

      <div className="rw-row">
        <h1 className="rw-grow">{t("rewards.heading")}</h1>
        {dirty && <s-badge>{t("rewards.home.draft")}</s-badge>}
        <s-button icon="refresh" loading={checking} disabled={dirty || busy} onClick={() => void load()}>
          {t("rewards.home.refresh")}
        </s-button>
      </div>
      <div className="rw-nav">
        <SectionSwitcher<View>
          label={t("rewards.heading")}
          selected={active}
          selectedLabel={(section) => t("rewards.home.selected", { section })}
          disabled={busy}
          options={(["overview", "gifts", "shipping", "currencies", "results"] as const)
            .filter((name) => name !== "currencies" || hasCurrencies)
            .map((id) => ({ id, label: t("rewards.home." + id) }))}
          onSelect={(name) => open(name)}
        />
      </div>
      <div className="rw-column" inert={busy} aria-busy={busy}>
        {refreshFailed && <s-banner tone="warning" heading={t("rewards.home.refreshFailed")} />}
        {unchecked && (
          <s-banner tone="warning" heading={t("rewards.home.unchecked")}>
            {t("rewards.home.permissions")}
          </s-banner>
        )}
        {saveErrorText && (
          <div tabIndex={-1} id={saveErrorId}>
            <s-banner tone={saveError === "changed" ? "warning" : "critical"} heading={saveErrorText.heading}>
              {saveErrorText.body}
              {saveError === "discountLimit" && (
                <s-button slot="secondary-actions" href="shopify://admin/discounts">
                  {t("rewards.errors.discountLimit.action")}
                </s-button>
              )}
              {saveError === "deliveryLimit" && (
                <s-button slot="secondary-actions" href={shippingSettingsUrl}>
                  {t("rewards.errors.deliveryLimit.action")}
                </s-button>
              )}
            </s-banner>
          </div>
        )}
        {problems.length > 0 && (
          <div id={problemsId} tabIndex={-1}>
            <s-banner tone="critical" heading={t("rewards.checks.heading", { count: problems.length })}>
              <s-unordered-list>
                {problems.map((problem) => (
                  <s-list-item key={`${problem.field}-${problem.message}`}>
                    <s-link onClick={() => review(problem.field)}>{problemText(problem)}</s-link>
                  </s-list-item>
                ))}
              </s-unordered-list>
            </s-banner>
          </div>
        )}
        {enabled && validation && !validation.enabled && (
          <s-banner tone="warning" heading={t("rewards.banners.ruleOff.heading")}>
            {t("rewards.banners.ruleOff.body")}
            <s-button
              slot="secondary-actions"
              loading={fixing}
              disabled={dirty}
              onClick={() => void fix(() => enableCheckoutRule(api.query, validation))}
            >
              {t("rewards.banners.ruleOff.action")}
            </s-button>
          </s-banner>
        )}
        {savedRewardsOn(state) &&
          themeShows &&
          (!themeShows.bar || (state.settings.gifts.on && !themeShows.choice)) && (
            <s-banner tone="warning" heading={t("rewards.banners.themeHidden.heading")}>
              {t("rewards.banners.themeHidden.body")}
              <s-button slot="secondary-actions" href="shopify://admin/themes/current/editor?template=cart">
                {t("rewards.banners.themeHidden.cart")}
              </s-button>
              {!themeShows.embed && (
                <s-button slot="secondary-actions" href={embedLink}>
                  {t("rewards.banners.themeHidden.action")}
                </s-button>
              )}
            </s-banner>
          )}
        {copyFailed && (
          <s-banner tone="warning" heading={t("rewards.banners.copyFailed.heading")}>
            {t("rewards.banners.copyFailed.body")}
            <s-button slot="secondary-actions" onClick={() => sync(state)}>
              {t("rewards.banners.copyFailed.action")}
            </s-button>
          </s-banner>
        )}
        {missing && (
          <s-banner tone="critical" heading={t("rewards.banners.discountMissing.heading")}>
            {t("rewards.banners.discountMissing.body")}
            <s-button
              slot="secondary-actions"
              loading={fixing}
              disabled={dirty}
              onClick={() => void fix(() => saveGifts(api.query, state, state.settings.gifts))}
            >
              {t("rewards.banners.discountMissing.action")}
            </s-button>
          </s-banner>
        )}
        {form.gifts.on &&
          form.gifts.tiers.some((tier) => tier.gifts.some((gift) => gift.type === "product" && gift.on)) &&
          others.blockingGifts.length > 0 &&
          !blockingDismissed && (
            <s-banner
              tone="warning"
              dismissible
              onDismiss={() => {
                dismiss(blockingBanner, others.blockingGifts)
                setBlockingDismissed(true)
              }}
              heading={t("rewards.banners.blocking.heading", { count: others.blockingGifts.length })}
            >
              {t("rewards.banners.blocking.before")}{" "}
              <DiscountList discounts={others.blockingGifts} join="disjunction" format={format} />{" "}
              {t("rewards.banners.blocking.after")}
            </s-banner>
          )}

        {active === "overview" && (
          <Overview
            state={state}
            form={form}
            products={products}
            format={format}
            dirty={dirty}
            theme={themeShows}
            open={open}
          />
        )}
        {active === "results" &&
          (results === null ? (
            <s-banner tone="warning" heading={t("rewards.home.resultsError")}>
              <s-button slot="secondary-actions" onClick={() => refreshResults((i) => i + 1)}>
                {t("rewards.tryAgain")}
              </s-button>
            </s-banner>
          ) : (
            <div className="rw-layout">
              <ResultsSection
                results={results ?? undefined}
                period={period}
                onPeriod={setPeriod}
                loading={resultsLoading}
                format={format}
              />
              <section className="rw-panel">
                <h2>{t("rewards.home.about")}</h2>
                <p>{t("rewards.home.salesHint")}</p>
                <p>{t("rewards.home.costHint")}</p>
              </section>
            </div>
          ))}
        {active === "gifts" && (
          <GiftsSection
            field={form.gifts}
            savedTags={saved.gifts.oncePerCustomer ? saved.gifts.exclusionTags : []}
            onChange={(gifts) => setForm({ ...form, gifts })}
            products={products}
            errors={errors}
            timeZone={timeZone}
            format={format}
            onAddGift={(tierId) => {
              setOpener(ids.addGift(tierId))
              setDialog({ tierId, gift: null })
            }}
            onEditGift={(tierId, giftId, from) => {
              setOpener(from)
              setDialog({
                tierId,
                gift:
                  form.gifts.tiers.find((tier) => tier.id === tierId)?.gifts.find((gift) => gift.id === giftId) ?? null
              })
            }}
            onEditTierRules={(tierId, from) => {
              setOpener(from)
              setRulesTierId(tierId)
            }}
            onBrowseCollections={browseCollections}
            focus={focusLater}
          />
        )}
        {active === "currencies" && (
          <OtherCurrenciesSection
            products={products}
            selected={selected}
            select={select}
            tiers={form.gifts.tiers}
            currencies={state.shop.otherCurrencies}
            storeCurrency={state.shop.currency}
            errors={errors}
            onChange={updateTier}
            format={format}
          />
        )}
        {active === "shipping" && (
          <ShippingEditor
            api={api}
            state={state}
            form={form}
            products={products}
            format={format}
            dirty={dirty}
            busy={busy}
            reload={load}
            fix={fix}
            takeOver={takeOver}
            onTakeOver={setTakeOver}
            errors={errors}
            otherDiscounts={others.freeShipping}
            onChange={(freeShipping) => setForm({ ...form, freeShipping })}
          />
        )}
      </div>
      <GiftDialog
        api={api}
        target={dialog}
        tierGifts={dialogTier?.gifts ?? []}
        productGifts={productGiftCount(form.gifts.tiers)}
        addsToOrders={form.gifts.addCustomGiftsToOrders}
        products={products}
        stock={form.gifts.stock}
        onProduct={(product) => setProducts(new Map([...products, [product.variantId, product]]))}
        onSave={(gift, inStock) => {
          if (!dialog) {
            return
          }
          const otherStock = Object.fromEntries(Object.entries(form.gifts.stock).filter(([id]) => id !== gift.id))
          setForm({
            ...form,
            gifts: {
              ...form.gifts,
              stock: inStock === null ? otherStock : { ...otherStock, [gift.id]: inStock },
              tiers: form.gifts.tiers.map((tier) =>
                tier.id === dialog.tierId
                  ? {
                      ...tier,
                      gifts: tier.gifts.some((each) => each.id === gift.id)
                        ? tier.gifts.map((each) => (each.id === gift.id ? gift : each))
                        : [...tier.gifts, gift]
                    }
                  : tier
              )
            }
          })
          setOpener(null)
          setDialog(null)
          focusLater(dialog.gift && opener ? opener : ids.giftActions(gift.id))
        }}
        onRemove={(gift) => {
          if (!dialog) {
            return
          }
          const tier = form.gifts.tiers.find((each) => each.id === dialog.tierId)
          setForm({
            ...form,
            gifts: {
              ...form.gifts,
              tiers: form.gifts.tiers.map((each) =>
                each === tier ? { ...each, gifts: each.gifts.filter(({ id }) => id !== gift.id) } : each
              )
            }
          })
          setOpener(null)
          setDialog(null)
          focusLater(ids.addGift(dialog.tierId))
        }}
        onClose={() => {
          setDialog(null)
          if (opener) {
            focusLater(opener)
            setOpener(null)
          }
        }}
        format={format}
      />

      <TierRulesDialog
        tier={rulesTier}
        tierName={rulesTier ? tierName(rulesTier, format) : ""}
        timeZone={timeZone}
        onSave={(rules) => {
          if (!rulesTier) {
            return
          }
          updateTier({ ...rulesTier, ...rules })
          const own = rules.customers.match !== "everyone" || rules.dates.set
          setOpener(null)
          setRulesTierId(null)
          focusLater(own ? ids.tierRules(rulesTier.id) : ids.tierActions(rulesTier.id))
        }}
        onClose={() => {
          setRulesTierId(null)
          if (opener) {
            focusLater(opener)
            setOpener(null)
          }
        }}
        format={format}
      />
    </main>
  )
}
