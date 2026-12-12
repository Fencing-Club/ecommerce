import { useEffect, useState } from "preact/hooks"
import type { GiftStock, RewardsSettings } from "../../../shared/rewards"
import {
  enableCheckoutRule,
  fetchRewards,
  FreeShippingChangedError,
  type GiftProduct,
  type RewardsState,
  saveFreeShipping,
  saveGifts,
  saveRewardsSettings,
  StoreLimitError,
  syncStorefrontRewards
} from "../../../shared/rewardsAdmin"
import { type ResultPeriod, rewardedOrdersMeta, type RewardResults } from "../../../shared/rewardsResults"
import { foundFreeRates, freeShippingZones, ratesFingerprint } from "../../../shared/rewardsShipping"
import type { AdminApi } from "../adminApi"
import { createFormat, type Format } from "./format"
import { FreeShippingSection, shippingSettingsUrl, type TakeOver } from "./FreeShippingSection"
import { GiftDialog, type GiftTarget } from "./GiftDialog"
import { GiftsSection, ids, tierName } from "./GiftsSection"
import { currencyFieldId, OtherCurrenciesSection } from "./OtherCurrenciesSection"
import { DiscountList, dismiss, isDismissed } from "./parts"
import { ResultsSection } from "./ResultsSection"
import {
  fetchCustomerTags,
  fetchOtherDiscounts,
  loadGiftStock,
  loadResults,
  type OtherDiscounts,
  saveGiftStock
} from "./rewardsApi"
import {
  checkForm,
  freeShippingForm,
  freeShippingSettings,
  giftSettings,
  type Problem,
  type ProblemField,
  productGiftCount,
  type RewardsForm,
  stockChanges,
  toForm
} from "./rewardsForm"
import { Summary } from "./Summary"
import { loadThemeShowsRewards, rewardsEmbedHandle } from "./themeRewards"
import { TierRulesDialog } from "./TierRulesDialog"

const saveBarId = "rewards-save-bar"
const problemsId = "rewards-problems"
const saveErrorId = "rewards-save-error"
/** The banner of discounts that don't combine with Rewards, which stays dismissed until they change. */
const blockingBanner = "blocking-discounts"

type Loaded = {
  state: RewardsState
  tags: string[]
  others: OtherDiscounts
  /** The rates as the page read them, so a save stops when they changed in the shipping settings since. */
  fingerprint: string
}

type SaveError = "failed" | "giftsFailed" | "freeShippingFailed" | "changed" | "discountLimit" | "deliveryLimit"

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

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/**
 * What a save's banner says: a store limit or changed rates get their own; otherwise which part failed, when the
 * other part saved.
 */
function saveResult(
  shipping: { changed: boolean; error: unknown },
  gifts: { changed: boolean; error: unknown }
): SaveError | null {
  const special = saveErrorOf(shipping.error) ?? saveErrorOf(gifts.error)
  if (special) {
    return special
  }
  if (shipping.error && gifts.error) {
    return "failed"
  }
  if (shipping.error) {
    return gifts.changed ? "freeShippingFailed" : "failed"
  }
  if (gifts.error) {
    return shipping.changed ? "giftsFailed" : "failed"
  }
  return null
}

/** The stock after a save's changes: a count, or null for a gift no longer tracked. */
function withChanges(stock: GiftStock, changes: Record<string, number | null>): GiftStock {
  const next = new Map(stock)
  for (const [id, count] of Object.entries(changes)) {
    if (count === null) {
      next.delete(id)
    } else {
      next.set(id, count)
    }
  }
  return next
}

/** Whether a reward is on in the saved settings, so shoppers should see it. */
const rewardOn = ({ freeShipping, gifts }: RewardsSettings) => freeShipping.on || (gifts.on && gifts.tiers.length > 0)

/**
 * The first of the store's problems that applies, so the page shows one at a time. `themeShows` is undefined until the
 * page has read the live theme.
 */
function storeProblemOf(state: RewardsState, copyFailed: boolean, themeShows: boolean | undefined) {
  const { discount, validation } = state.checkout
  if (rewardOn(state.settings) && themeShows === false) {
    return "themeHidden"
  }
  if (copyFailed) {
    return "copyFailed"
  }
  if (state.settings.gifts.on && state.settings.gifts.tiers.length > 0 && discount === null) {
    return "discountMissing"
  }
  return validation && !validation.enabled ? "ruleOff" : null
}

function saveErrorOf(error: unknown): SaveError | null {
  if (error instanceof FreeShippingChangedError) {
    return "changed"
  }
  if (error instanceof StoreLimitError) {
    return error.limit === "automaticDiscounts" ? "discountLimit" : "deliveryLimit"
  }
  return null
}

/** A grey bar where text will be, while the page loads. */
const Bar = ({ size }: { size: "small" | "large" }) => (
  <s-box background="subdued" borderRadius="base" blockSize={size === "small" ? "12px" : "32px"} />
)

/** Whether the Worker marked the page as served to a shop that has had a rewarded order. */
const servedWithResults = () => document.querySelector(`meta[name="${rewardedOrdersMeta}"]`) !== null

/** The page's shape while it reads the store: Results when the shop has had rewarded orders, its two sections and the Summary. */
function Skeleton({ format }: { format: Format }) {
  const { t } = format
  const section = (heading: string) => (
    <s-section heading={heading}>
      <s-stack gap="base">
        <Bar size="small" />
        <Bar size="large" />
        <Bar size="large" />
      </s-stack>
    </s-section>
  )
  return (
    <s-page heading={t("rewards.heading")}>
      <s-box accessibilityRole="status">
        <s-text accessibilityVisibility="exclusive">{t("rewards.skeleton")}</s-text>
      </s-box>
      <s-stack gap="base">
        {servedWithResults() && section(t("rewards.results.heading"))}
        {section(t("rewards.freeShipping.heading"))}
        {section(t("rewards.gifts.heading"))}
      </s-stack>
      <s-box slot="aside">{section(t("rewards.summary.heading"))}</s-box>
    </s-page>
  )
}

/**
 * Rewards: free shipping and gifts at cart amounts. The page reads the rates, the Rewards discount and its checkout
 * rules, and saves them together through the admin's save bar. Opening it, and each save, rebuilds the storefront copy.
 */
export function RewardsPage({ api }: { api: AdminApi }) {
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
  const [themeShows, setThemeShows] = useState<boolean>()

  /** Reads the live theme again, once a reward is on, for the theme banner. */
  const checkTheme = (settings: RewardsSettings) => {
    if (rewardOn(settings)) {
      loadThemeShowsRewards(api.query).then(setThemeShows, () => setThemeShows(undefined))
    }
  }

  useEffect(() => {
    const controller = new AbortController()
    setResultsLoading(true)
    loadResults(api, period, controller.signal)
      .then(setResults, () => !controller.signal.aborted && setResults(null))
      .finally(() => !controller.signal.aborted && setResultsLoading(false))
    return () => controller.abort()
  }, [api, period])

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
      stock: state.stock
    })
    setLoaded((current) => ({
      state,
      tags: current?.tags ?? [],
      others: current?.others ?? noOthers,
      fingerprint: ratesFingerprint(state.zones, state.settings.freeShipping.rateIds)
    }))
    setProducts(new Map(state.products))
    setSaved(fresh)
    setForm({ ...fresh, ...keep })
  }

  /** Reads the store, with the custom gifts' stock from the Worker. */
  const readRewards = () => fetchRewards(api.query, () => loadGiftStock(api))

  const load = async () => {
    setLoadFailed(false)
    api.loading(true)
    try {
      const [state, tags, others] = await Promise.all([
        readRewards(),
        fetchCustomerTags(api.query).catch(() => []),
        fetchOtherDiscounts(api.query).catch(() => noOthers)
      ])
      show(state)
      setLoaded((current) => current && { ...current, tags, others })
      setBlockingDismissed(isDismissed(blockingBanner, others.blockingGifts))
      setTakeOver(null)
      sync(state)
      checkTheme(state.settings)
    } catch {
      setLoadFailed(true)
    } finally {
      api.loading(false)
    }
  }

  useEffect(() => {
    void load()
    // Loads once when the page opens.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const dirty = Boolean(form && saved && (!same(form, saved) || takeOver !== null))

  useEffect(() => {
    void (dirty ? api.saveBar.show(saveBarId) : api.saveBar.hide(saveBarId))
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

  const { state, tags, others } = loaded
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
    problems.map((problem) => [problem.field, problemMessage(problem)])
  )
  const problemText = (problem: Problem) => {
    const message = problemMessage(problem)
    const tier = problem.tierId && form.gifts.tiers.find((each) => each.id === problem.tierId)
    return tier ? t("rewards.checks.inTier", { tier: tierName(tier, format), problem: message }) : message
  }

  const save = async () => {
    setTried(true)
    if (checkForm(form, saved, sources).length > 0) {
      focusLater(problemsId)
      return
    }
    setSaving(true)
    setSaveError(null)
    api.loading(true)
    const shippingChanged = !same(form.freeShipping, saved.freeShipping) || takeOver !== null
    const giftsChanged = !same(form.gifts, saved.gifts)
    let settings: RewardsSettings = state.settings
    let shippingError: unknown = null
    let giftsError: unknown = null
    if (shippingChanged) {
      try {
        const freeShipping = await saveFreeShipping(api.query, state, {
          settings: freeShippingSettings(form.freeShipping, timeZone, state.settings.freeShipping.rateIds),
          form: freeShippingForm(form.freeShipping),
          takeOver: takeOver?.found.rateIds,
          turnOff: takeOver?.turnOff,
          fingerprint: loaded.fingerprint
        })
        settings = { ...settings, freeShipping }
      } catch (error) {
        shippingError = error
      }
    }
    if (giftsChanged) {
      const gifts = giftSettings(form.gifts, timeZone)
      const changes = stockChanges(form.gifts, saved.gifts)
      try {
        // The Worker keeps the stock, so it's set first: checkout then leaves out a gift staff set to 0.
        await saveGiftStock(api, changes)
        await saveGifts(api.query, { ...state, products, stock: withChanges(state.stock, changes) }, gifts)
        settings = { ...settings, gifts }
      } catch (error) {
        giftsError = error
      }
    }
    try {
      if (settings !== state.settings) {
        await saveRewardsSettings(api.query, state.shop.id, settings)
      }
      const next = await readRewards()
      const changed = shippingError instanceof FreeShippingChangedError
      show(next, {
        ...(shippingError && !changed ? { freeShipping: form.freeShipping } : {}),
        ...(giftsError ? { gifts: form.gifts } : {})
      })
      sync(next)
      if (!shippingError || changed) {
        setTakeOver(null)
      }
      const failed = saveResult(
        { changed: shippingChanged, error: shippingError },
        { changed: giftsChanged, error: giftsError }
      )
      setSaveError(failed)
      if (failed) {
        focusLater(saveErrorId)
      } else {
        setTried(false)
        api.toast.show(t("rewards.saved"))
      }
      checkTheme(next.settings)
    } catch {
      setSaveError("failed")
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
    setSaveError(null)
  }

  /** Runs a fix from a banner, then reads the store again. */
  const fix = async (action: () => Promise<unknown>) => {
    setFixing(true)
    api.loading(true)
    try {
      await action()
      const next = await readRewards()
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
  const storeProblem = storeProblemOf(state, copyFailed, themeShows)
  const embedLink = `shopify://admin/themes/current/editor?context=apps&activateAppId=${api.appId}/${rewardsEmbedHandle}`
  // Results show once the shop has had a rewarded order, which the Worker also marks on the page it serves.
  const showResults = results ? results.rewarded : results === undefined && servedWithResults()
  // App Bridge reads the save bar's primary button and its busy state from these plain attributes.
  const saveButton = { variant: "primary", loading: saving ? "" : undefined }
  const rateIds = state.settings.freeShipping.rateIds
  const rateDeleted =
    state.settings.freeShipping.on && rateIds.length > 0 && freeShippingZones(state.zones, rateIds).length === 0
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
    <s-page heading={t("rewards.heading")}>
      <ui-save-bar id={saveBarId}>
        <button {...saveButton} onClick={() => void save()}>
          {t("rewards.save")}
        </button>
        <button disabled={saving} onClick={discard}>
          {t("rewards.discard")}
        </button>
      </ui-save-bar>

      <s-stack gap="base">
        {saveErrorText && (
          <s-banner
            id={saveErrorId}
            tone={saveError === "changed" ? "warning" : "critical"}
            heading={saveErrorText.heading}
          >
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
        )}
        {problems.length > 0 && (
          <s-banner id={problemsId} tone="critical" heading={t("rewards.checks.heading", { count: problems.length })}>
            <s-unordered-list>
              {problems.map((problem) => (
                <s-list-item key={`${problem.field}-${problem.message}`}>
                  <s-link onClick={() => focusLater(fieldId(problem.field))}>{problemText(problem)}</s-link>
                </s-list-item>
              ))}
            </s-unordered-list>
          </s-banner>
        )}
        {storeProblem === "themeHidden" && (
          <s-banner tone="warning" heading={t("rewards.banners.themeHidden.heading")}>
            {t("rewards.banners.themeHidden.body")}
            <s-button slot="secondary-actions" href={embedLink}>
              {t("rewards.banners.themeHidden.action")}
            </s-button>
          </s-banner>
        )}
        {storeProblem === "copyFailed" && (
          <s-banner tone="warning" heading={t("rewards.banners.copyFailed.heading")}>
            {t("rewards.banners.copyFailed.body")}
            <s-button slot="secondary-actions" onClick={() => sync(state)}>
              {t("rewards.banners.copyFailed.action")}
            </s-button>
          </s-banner>
        )}
        {storeProblem === "discountMissing" && (
          <s-banner tone="critical" heading={t("rewards.banners.discountMissing.heading")}>
            {t("rewards.banners.discountMissing.body")}
            <s-button
              slot="secondary-actions"
              loading={fixing}
              onClick={() => void fix(() => saveGifts(api.query, state, state.settings.gifts))}
            >
              {t("rewards.banners.discountMissing.action")}
            </s-button>
          </s-banner>
        )}
        {storeProblem === "ruleOff" && validation && (
          <s-banner tone="warning" heading={t("rewards.banners.ruleOff.heading")}>
            {t("rewards.banners.ruleOff.body")}
            <s-button
              slot="secondary-actions"
              loading={fixing}
              onClick={() => void fix(() => enableCheckoutRule(api.query, validation))}
            >
              {t("rewards.banners.ruleOff.action")}
            </s-button>
          </s-banner>
        )}
        {form.gifts.on && others.blockingGifts.length > 0 && !blockingDismissed && (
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

        {showResults && (
          <ResultsSection
            results={results ?? undefined}
            period={period}
            onPeriod={setPeriod}
            loading={resultsLoading}
            format={format}
          />
        )}
        <FreeShippingSection
          field={form.freeShipping}
          onChange={(freeShipping) => setForm({ ...form, freeShipping })}
          zones={state.zones}
          rateIds={rateIds}
          found={foundFreeRates(state.zones, rateIds)}
          takeOver={takeOver}
          onTakeOver={setTakeOver}
          rateDeleted={rateDeleted}
          otherDiscounts={others.freeShipping}
          errors={errors}
          storeTags={tags}
          timeZone={timeZone}
          format={format}
        />
        <GiftsSection
          field={form.gifts}
          onChange={(gifts) => setForm({ ...form, gifts })}
          products={products}
          errors={errors}
          storeTags={tags}
          timeZone={timeZone}
          format={format}
          onAddGift={(tierId) => {
            setOpener(ids.addGift(tierId))
            setDialog({ tierId, gift: null })
          }}
          onEditGift={(tierId, giftId) => {
            setOpener(ids.giftActions(giftId))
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
        {state.shop.otherCurrencies.length > 0 && form.gifts.on && form.gifts.tiers.length > 0 && (
          <OtherCurrenciesSection
            tiers={form.gifts.tiers}
            currencies={state.shop.otherCurrencies}
            storeCurrency={state.shop.currency}
            errors={errors}
            onChange={updateTier}
            format={format}
          />
        )}
      </s-stack>

      <s-box slot="aside">
        <Summary
          form={form}
          products={products}
          zones={state.zones}
          rateIds={rateIds}
          currency={state.shop.currency}
          otherCurrencies={state.shop.otherCurrencies}
          timeZone={timeZone}
          format={format}
        />
      </s-box>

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
          focusLater(ids.giftActions(gift.id))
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
        storeTags={tags}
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
    </s-page>
  )
}
