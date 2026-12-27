import { useEffect, useState } from "preact/hooks"
import { type AdminQuery } from "../../../shared/adminApi"
import { parseStoreFacts } from "../../../shared/storeFacts"
// The Trust signals page's other cards: where the live theme shows each place, the preview, and the store values.
// See docs/trust-signals-page.md.
import type { Translate } from "../../../shared/translate"
import { invalidExpression } from "../../../shared/trustBindings"
import { needsProduct } from "../../../shared/trustBindings"
import { estimate, shopClock } from "../../../shared/trustEstimate"
import { isTrustSignalValue } from "../../../shared/trustSignals"
import {
  translationState,
  signalsFor,
  type StoreValues,
  type TrustSignal,
  type TrustSignalPlace,
  trustSignalPlaces,
  trustSignalValues,
  type TrustSignalValue
} from "../../../shared/trustSignals"
import { formatAmount } from "../../../shared/trustSignalValues"
import { parseVacation } from "../../../shared/vacation"
import type { I18n } from "../adminApi"
import { plainSentence } from "./copy"
import { Catalog } from "./Fulfillment"
import { ShownSignals } from "./SignalParts"
import { checkoutLacks, type HiddenReason, hiddenReason } from "./signalRules"
import {
  fieldKeys,
  locations,
  originName,
  sampleFields,
  variants,
  type LocationSource,
  type VariantSource
} from "./sources"
import { countryName, freeShippingZones, returnWindow } from "./storeValues"
import { isThemePlace, type PlaceStatus, type ThemePlace, type ThemeStatus, themePlaces } from "./themeStatus"
import type { ShopLocale, TrustSignalsData } from "./trustSignalsApi"

/** Where Add block opens the theme editor: the template that's missing the block, with the app's block placed. */
export function addBlockUrl(
  appId: string,
  place: ThemePlace,
  template: string,
  theme?: ThemeStatus | "checking" | "failed"
) {
  if (!template || template.split(".")[0] !== (place === "home" ? "index" : place)) {
    return "shopify://admin/themes/current/editor"
  }
  const params = {
    template,
    addAppBlockId: `${appId}/trust-signals`,
    // A template may have no main section or one without an @app slot.
    target:
      typeof theme === "object" && theme.kind === "places"
        ? (theme.targets?.[template] ?? "newAppsSection")
        : "newAppsSection"
  }
  return `shopify://admin/themes/current/editor?${new URLSearchParams(params)}`
}

export const orderEditorUrl = "shopify://admin/settings/checkout/editor"
export const checkoutEditorUrl = "shopify://admin/settings/checkout/editor?page=thank-you&context=apps"

export function partialTemplateText(t: Translate, i18n: I18n, missing: string[]) {
  if (!missing.length) {
    return t("dynamic.unknown")
  }
  const names = missing.slice(0, 2).map((name) => (name === "default" ? t("where.defaultTemplate") : name))
  if (missing.length > 2) {
    return t("where.moreTemplates", { template: names[0], count: missing.length - 1 })
  }
  return t("where.partial", { count: missing.length, templates: i18n.formatList(names) })
}

type WhereProps = {
  onCheck(): void
  t: Translate
  appId: string
  signals: readonly TrustSignal[]
  theme: ThemeStatus | "checking" | "failed"
}

/** Assignment counts are independent of template coverage and shopper eligibility. */
export function WhereTheyShow({ t, appId, signals, theme, onCheck }: WhereProps) {
  const count = (place: TrustSignalPlace) =>
    signals.filter((signal) => signal.enabled && signal.places.includes(place)).length
  const published = typeof theme === "object" && theme.kind === "places" ? theme : undefined
  const products = published?.products ?? []
  const review = products.filter((item) => item.state === "unknown" || item.state === "missing")
  const found = products.filter((item) => item.state === "found" || item.state === "theme")
  const showReview =
    review.length > 0 && (published?.places.product.kind === "partial" || (review.length > 1 && count("product") > 0))
  const placement = (place: ThemePlace, status: PlaceStatus) => {
    if (place === "product" && showReview) {
      return (
        <s-link commandFor="trust-check" command="--show">
          {t("where.review", { count: review.length })}
        </s-link>
      )
    }
    if (status.kind === "added" || status.kind === "theme") {
      return <s-badge tone="success">{t(status.kind === "theme" ? "where.byTheme" : "where.added")}</s-badge>
    }
    const missing = status.kind === "missing" ? status.template : status.templates[0]
    if (missing && count(place)) {
      return (
        <s-link
          href={addBlockUrl(appId, place, missing, theme)}
          target="_blank"
          accessibilityLabel={t("edit.addBlockTo", { place: t("placesLower." + place) })}
        >
          {t("where.addBlock")}
        </s-link>
      )
    }
    return <s-text color="subdued">{t(status.kind === "partial" ? "dynamic.unknown" : "where.notAdded")}</s-text>
  }
  return (
    <section className="trust-card trust-placement" aria-labelledby="trust-placement">
      <div className="trust-toolbar">
        <div>
          <h2 id="trust-placement" tabIndex={-1}>
            {t("where.heading")}
          </h2>
          {published ? (
            <div className="trust-detail">
              {t("where.published")}{" "}
              <s-link
                href="shopify://admin/themes/current/editor"
                target="_blank"
                accessibilityLabel={t("where.customize", { theme: published.themeName })}
              >
                {published.themeName}
              </s-link>
            </div>
          ) : null}
        </div>
        <s-button variant="tertiary" icon="refresh" disabled={theme === "checking"} onClick={onCheck}>
          {t("where.refresh")}
        </s-button>
      </div>
      {theme === "checking" ? (
        <s-stack direction="inline" gap="small-200" alignItems="center">
          <s-spinner size="base" accessibilityLabel={t("where.checking")} />
          <s-text color="subdued">{t("where.checking")}</s-text>
        </s-stack>
      ) : null}
      {theme === "failed" ? <s-banner tone="warning" heading={t("where.checkFailed")} /> : null}
      {typeof theme === "object" && theme.kind === "vintage" ? (
        <s-banner tone="warning" heading={t("banner.vintageTitle", { theme: theme.themeName })}>
          {t("banner.vintageBody")}
          <s-button slot="secondary-actions" href="shopify://admin/themes" target="_blank">
            {t("banner.vintageAction")}
          </s-button>
        </s-banner>
      ) : null}
      <table className="trust-placements" aria-labelledby="trust-placement">
        <thead>
          <tr>
            <th scope="col">{t("preview.place")}</th>
            <th scope="col">{t("where.enabled")}</th>
            <th scope="col">{t("where.status")}</th>
          </tr>
        </thead>
        <tbody>
          {published
            ? themePlaces.map((place) => (
                <tr key={place}>
                  <th scope="row">
                    {place === "product" && !showReview ? (
                      <s-link commandFor="trust-check" command="--show" accessibilityLabel={t("where.openProducts")}>
                        {t("places.product")}
                      </s-link>
                    ) : (
                      t("places." + place)
                    )}
                  </th>
                  <td>{count(place)}</td>
                  <td>
                    <div className="trust-place-status">{placement(place, published.places[place])}</div>
                  </td>
                </tr>
              ))
            : null}
          <tr>
            <th scope="row">{t("places.thank_you")}</th>
            <td>{count("thank_you")}</td>
            <td>
              <s-link href={checkoutEditorUrl} target="_blank">
                {t("where.checkout")}
              </s-link>
            </td>
          </tr>
          <tr>
            <th scope="row">{t("where.orderStatus")}</th>
            <td>{count("thank_you")}</td>
            <td>
              <s-link href={orderEditorUrl} target="_blank">
                {t("where.chooseOrder")}
              </s-link>
            </td>
          </tr>
        </tbody>
      </table>
      <s-modal id="trust-check" heading={t("dynamic.placement")}>
        <s-stack gap="base">
          {published ? (
            <>
              <s-paragraph>{t("dynamic.inspect")}</s-paragraph>
              <div>
                {[...review, ...found].map((item) => {
                  const name = item.name === "default" ? t("where.defaultTemplate") : item.name
                  const add = item.state === "missing" && count("product") > 0
                  return (
                    <div className="trust-template" key={item.template}>
                      <strong>{name}</strong>
                      <span>
                        <s-badge tone={item.state === "found" || item.state === "theme" ? "success" : "warning"}>
                          {t("dynamic." + item.state)}
                        </s-badge>
                      </span>
                      <span className="trust-template-link">
                        <s-link
                          href={
                            add
                              ? addBlockUrl(appId, "product", item.template, theme)
                              : "shopify://admin/themes/current/editor?template=" + encodeURIComponent(item.template)
                          }
                          accessibilityLabel={t(add ? "where.addToTemplate" : "where.openTemplate", { name })}
                          target="_blank"
                        >
                          {t(add ? "where.addBlock" : "where.open")}
                        </s-link>
                      </span>
                    </div>
                  )
                })}
                {!products.length ? <s-paragraph>{t("dynamic.noTemplates")}</s-paragraph> : null}
              </div>
              <s-text color="subdued">{t("dynamic.checkStore")}</s-text>
            </>
          ) : (
            <s-paragraph>{t(theme === "checking" ? "where.checking" : "where.checkFailed")}</s-paragraph>
          )}
        </s-stack>
        <s-button slot="secondary-actions" icon="refresh" onClick={onCheck} disabled={theme === "checking"}>
          {t("where.refresh")}
        </s-button>
        <s-button slot="primary-action" variant="primary" commandFor="trust-check" command="--hide">
          {t("dynamic.done")}
        </s-button>
      </s-modal>
    </section>
  )
}

type PreviewProps = {
  onContext?(values: StoreValues): void
  query: AdminQuery
  data: TrustSignalsData
  locales: readonly ShopLocale[]
  currency: string
  editing?: boolean
  t: Translate
  i18n: I18n
  appId: string
  theme: ThemeStatus | "checking" | "failed"
  signals: readonly TrustSignal[]
  countries: readonly string[]
  place: TrustSignalPlace
  country: string
  values: StoreValues
  now: Date
  timeZone: string
  onPlace(place: TrustSignalPlace): void
  onCountry(country: string): void
}

/** The signals one place shows one shopper, with the ones it leaves out named, so staff can check before saving. */
export function Preview(props: PreviewProps) {
  const { t, i18n, appId, theme, signals, place, country, values, now } = props
  const blocked = placeBlocked(theme, place)
  const [language, setLanguage] = useState<string>()
  const primary = props.locales.find((l) => l.primary)?.locale ?? ""
  const locale = language ?? primary
  const pages = props.editing ? signals[0].places : trustSignalPlaces
  const [postOrder, setPostOrder] = useState("shipped")
  const withoutPolicy = place === "thank_you" && postOrder !== "shipped"
  const previewValues = place === "thank_you" ? { return_days: withoutPolicy ? undefined : values.return_days } : values
  const [variant, pick] = useState<VariantSource>()
  const [available, setLocations] = useState<LocationSource[]>()
  const [fields, setFields] = useState<StoreValues>({})
  const [clock, setClock] = useState("")
  const [failed, fail] = useState(false)
  const [attempt, retry] = useState(0)
  const { query, data } = props
  const dynamic = place === "product" && signals.some((s) => needsProduct(s))
  const keys = fieldKeys(signals).join(",")
  const withOrigin = signals.some((s) => s.origins?.length)
  useEffect(() => {
    if (!dynamic) {
      return
    }
    let live = true
    fail(false)
    if (!variant) {
      void variants(query, "", null)
        .then((page) => {
          if (live) {
            pick(page.nodes[0])
          }
        })
        .catch(() => {
          if (live) {
            fail(true)
          }
        })
    }
    if (withOrigin) {
      void locations(query)
        .then((items) => {
          if (live) {
            setLocations(items)
          }
        })
        .catch(() => {
          if (live) {
            fail(true)
          }
        })
    }
    return () => {
      live = false
    }
  }, [query, dynamic, attempt, variant, withOrigin])
  useEffect(() => {
    setFields({})
    if (!variant || !keys) {
      return
    }
    let live = true
    const timer = setTimeout(() => {
      void sampleFields(query, variant, keys.split(","))
        .then((result) => {
          if (live) {
            setFields(result)
          }
        })
        .catch(() => {
          if (live) {
            fail(true)
          }
        })
    }, 250)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [keys, query, variant, attempt])
  const when = clock || shopClock(now, data.timeZone)
  const estimateData = estimate(
    parseStoreFacts(data.facts),
    parseVacation(data.vacation),
    when,
    country,
    locale || "en"
  )
  const primaryOrigin = variant && signals.length === 1 ? originName(signals[0], variant, available ?? []) : undefined
  const { onContext } = props
  useEffect(() => {
    if (!onContext) {
      return
    }
    onContext({
      ...fields,
      "shop.name": data.shopName,
      "localization.country.name": country ? i18n.formatCountry(country) : undefined,
      "product.title": variant?.product.title,
      "product.vendor": variant?.product.vendor,
      "product.selected_or_first_available_variant.title": variant?.title,
      "mk.origin": primaryOrigin,
      "mk.ship_day": primaryOrigin ? estimateData.shipDay : undefined,
      "mk.arrival_range": primaryOrigin ? estimateData.arrival : undefined,
      "mk.cutoff_countdown": primaryOrigin ? estimateData.countdown : undefined
    })
  }, [
    fields,
    data.shopName,
    variant,
    primaryOrigin,
    estimateData.arrival,
    estimateData.shipDay,
    estimateData.countdown,
    country,
    i18n,
    onContext
  ])
  const pickupExample = props.editing && place === "product" && signals[0].kind === "pickup"
  const pending = (signal: TrustSignal) =>
    !!(
      (signal.kind === "pickup" && !pickupExample) ||
      (signal.origins?.length && !available) ||
      (needsProduct(signal) && !variant) ||
      invalidExpression(signal.text, isTrustSignalValue) ||
      invalidExpression(signal.detail, isTrustSignalValue)
    )
  const renderSignal = (signal: TrustSignal, dates = estimateData) => {
    if (pending(signal) || (withoutPolicy && signal.kind === "returns")) {
      return []
    }
    const origin = variant ? originName(signal, variant, available ?? []) : undefined
    const ready = origin && variant?.deliveryProfile?.default
    if (
      needsProduct(signal) &&
      (!variant ||
        !variant.availableForSale ||
        (variant.inventoryQuantity !== null &&
          variant.inventoryQuantity <= 0 &&
          variant.inventoryPolicy === "CONTINUE"))
    ) {
      return []
    }
    if (
      signal.kind === "local-delivery" &&
      signal.link === "/policies/shipping-policy" &&
      !data.policies?.some((p) => p.type === "SHIPPING_POLICY")
    ) {
      return []
    }
    const context: StoreValues =
      place === "thank_you"
        ? previewValues
        : {
            ...previewValues,
            ...fields,
            "shop.name": data.shopName,
            "localization.country.name": country ? i18n.formatCountry(country) : undefined,
            "product.title": variant?.product.title,
            "product.vendor": variant?.product.vendor,
            "product.selected_or_first_available_variant.title": variant?.title,
            "mk.origin": origin,
            "mk.pickup_name": pickupExample ? "[" + t("dynamic.paths.mk_pickup_name") + "]" : undefined,
            "mk.pickup_time": pickupExample ? "[" + t("dynamic.paths.mk_pickup_time") + "]" : undefined,
            "mk.ship_day": ready ? dates.shipDay : undefined,
            "mk.arrival_range": ready ? dates.arrival : undefined,
            "mk.cutoff_countdown": ready ? dates.countdown : undefined
          }
    const result = signalsFor([signal], place, { country, locale, now, values: context })
    if (signal.kind === "shipping-and-arrival" && ready && dates.shipDay) {
      if (!dates.arrival && signal.dispatchOnly && signal.text.includes("mk.arrival_range")) {
        return signalsFor([{ ...signal, text: t("dynamic.ships", { day: dates.shipDay }), detail: "" }], place, {
          country,
          locale,
          now,
          values: context
        })
      }
      if (
        result[0] &&
        dates.countdown &&
        signal.autoCountdown &&
        !(signal.text + signal.detail).includes("mk.cutoff_countdown")
      ) {
        result[0].detail = t("dynamic.within", { time: dates.countdown })
      }
      if (result[0] && signal.showOrigin) {
        result[0].detail = [result[0].detail, origin].filter(Boolean).join(", ")
      }
    }
    return result
  }
  const shown = signals.flatMap((signal) => renderSignal(signal))
  const fallback =
    locale !== primary &&
    shown.some(({ id }) => {
      const signal = signals.find((s) => s.id === id)
      return signal && translationState(signal, locale) !== "current"
    })
  const rules = parseStoreFacts(data.facts)
  const cutoff = rules?.shipping?.cutoff
  const scenarios = () => {
    if (!cutoff || !estimateData.dispatch) {
      return []
    }
    const day = estimateData.dispatch
    const at = new Date(day + "T" + cutoff + ":00Z")
    return [-1, 1].map((offset) => {
      const order = new Date(at.getTime() + offset * 60000).toISOString().slice(0, 16)
      const result = estimate(rules, parseVacation(data.vacation), order, country, locale || "en")
      return { order, result, label: t(offset < 0 ? "dynamic.before" : "dynamic.after") }
    })
  }
  const shownIds = new Set(shown.map(({ id }) => id))
  const left = signals.filter(
    (signal) => signal.enabled && signal.places.includes(place) && !shownIds.has(signal.id) && !pending(signal)
  )
  const other = t("preview.otherCountries")
  const name = countryName(i18n, country, other)
  const placeName = t(`placesLower.${place}`)
  const day = (iso: string) =>
    i18n.formatDate(new Date(iso), { month: "short", day: "numeric", timeZone: props.timeZone })
  const because = (reason: HiddenReason) => {
    switch (reason.kind) {
      case "country":
        return t("preview.because.country", {
          countries: i18n.formatList(reason.countries.map((code) => i18n.formatCountry(code)))
        })
      case "scheduled":
        return t("preview.because.scheduled", { date: day(reason.at) })
      case "ended":
        return t("preview.because.ended", { date: day(reason.at) })
      case "value":
        if (reason.value === "free_shipping_minimum" || reason.value === "return_days") {
          return country === ""
            ? t(`preview.because.${reason.value}Other`)
            : t(`preview.because.${reason.value}`, { country: name })
        }
        return t("preview.because.value", { value: t(`valuesLower.${reason.value}`) })
    }
  }
  /** The place as a shopper sees it, or why it shows nothing. */
  const canvas = () => {
    if (props.editing && (!signals[0].text.trim() || !pages.length)) {
      return <s-text color="subdued">{t("preview.blank")}</s-text>
    }
    if (props.editing && !signals[0].enabled) {
      return <s-text color="subdued">{t("preview.off")}</s-text>
    }
    if (!shown.length && signals.some((signal) => signal.enabled && pending(signal))) {
      return <s-text color="subdued">{t("dynamic.previewPending")}</s-text>
    }
    if (shown.length > 0) {
      return <ShownSignals signals={shown} />
    }
    return (
      <s-text color="subdued">
        {country === ""
          ? t("preview.emptyOther", { place: placeName })
          : t("preview.empty", { place: placeName, country: name })}
      </s-text>
    )
  }
  const product = (
    <>
      {variant ? (
        <div className="trust-inline">
          {variant.image?.url || variant.product.featuredMedia?.preview?.image?.url ? (
            <img
              width="44"
              height="44"
              alt=""
              src={variant.image?.url ?? variant.product.featuredMedia?.preview?.image?.url}
            />
          ) : (
            <s-icon type="package" />
          )}
          <div>
            {variant.product.title}
            <div className="trust-detail">{variant.title}</div>
          </div>
        </div>
      ) : (
        <s-text>{t("dynamic.chooseVariant")}</s-text>
      )}
    </>
  )
  const timed =
    dynamic &&
    signals.some(
      (s) =>
        s.kind === "shipping-and-arrival" || /mk\.(ship_day|arrival_range|cutoff_countdown)/.test(s.text + s.detail)
    )
  const compare =
    timed && primaryOrigin && cutoff && signals[0].kind === "shipping-and-arrival" && shown.length > 0
      ? estimateData.dispatch
      : undefined
  const formatDate = (date: string, time = false) =>
    i18n.formatDate(new Date(date + (time ? ":00Z" : "T12:00Z")), {
      month: "short",
      day: "numeric",
      timeZone: "UTC",
      ...(time ? { hour: "numeric", minute: "2-digit" } : { weekday: "short" })
    })
  const hidden = (message: string) => (
    <div className="trust-outcome">
      <s-icon type="hide" tone="neutral" />
      <div>
        {t("dynamic.hidden")}
        <div className="trust-detail">{message}</div>
      </div>
    </div>
  )
  const dispatchOnly = compare
    ? renderSignal(signals[0], { shipDay: estimateData.shipDay, dispatch: estimateData.dispatch })
    : []
  return (
    <section className="trust-card trust-preview" tabIndex={-1} id="trust-preview">
      <div className="trust-preview-result">
        <div className="trust-toolbar">
          <h2>
            {pickupExample
              ? t("dynamic.pickupPreview")
              : t(place === "thank_you" ? "dynamic.checkoutPreview" : "preview.heading")}
          </h2>
          <s-text color="subdued">
            {t(place === "thank_you" && postOrder === "status" ? "where.orderStatus" : "places." + place)}
          </s-text>
        </div>
        <div className="trust-preview-output" aria-live="polite" aria-atomic="true">
          {canvas()}
        </div>
        {compare ? (
          <>
            <div className="trust-toolbar">
              <s-link commandFor="trust-conditions" command="--show">
                {t("dynamic.scenarios")}
              </s-link>
            </div>
            <s-modal id="trust-conditions" heading={t("dynamic.scenarios")} size="large">
              <div className="trust-comparison">
                <div className="trust-toolbar">
                  {product}
                  <div className="trust-detail">
                    {name}
                    <br />
                    {i18n.formatTimeZone(data.timeZone)}
                  </div>
                </div>
                <div className="trust-scenario trust-scenario-labels">
                  <strong>{t("dynamic.condition")}</strong>
                  <strong>{t("dynamic.shopperView")}</strong>
                </div>
                {scenarios().map(({ order, result, label }) => {
                  const rendered = renderSignal(signals[0], result)
                  return (
                    <div className="trust-scenario" key={order}>
                      <div>
                        <strong>{label}</strong>
                        <div className="trust-detail">{formatDate(order, true)}</div>
                      </div>
                      {rendered.length ? <ShownSignals signals={rendered} /> : hidden(t("dynamic.previewPending"))}
                    </div>
                  )
                })}
                <div className="trust-scenario">
                  <strong>{t("dynamic.different")}</strong>
                  {dispatchOnly.length ? <ShownSignals signals={dispatchOnly} /> : hidden(t("dynamic.noTransit"))}
                </div>
                <div className="trust-scenario">
                  <strong>{t("dynamic.paused")}</strong>
                  <div className="trust-outcome">
                    <s-icon type="calendar" />
                    <span>{t("dynamic.notepaused")}</span>
                  </div>
                </div>
                {["unconfirmed", "sold"].map((key) => (
                  <div key={key} className="trust-scenario">
                    <strong>{t("dynamic." + key)}</strong>
                    {hidden(t("dynamic.note" + key))}
                  </div>
                ))}
              </div>
              <s-button slot="primary-action" variant="primary" commandFor="trust-conditions" command="--hide">
                {t("dynamic.done")}
              </s-button>
            </s-modal>
          </>
        ) : null}
      </div>
      <div className="trust-preview-settings">
        <strong>{t("dynamic.previewSettings")}</strong>
        {compare ? (
          <span className="trust-detail">
            {t("dynamic.dispatchFrom", { day: formatDate(compare), origin: primaryOrigin ?? "" })}
          </span>
        ) : null}
        {dynamic ? (
          <>
            <div className="trust-toolbar">
              {product}
              <Catalog query={query} t={t} id="trust-variant" current={variant} onSelect={pick} />
            </div>
            {timed ? (
              <label className="trust-field">
                {t("dynamic.when", { zone: i18n.formatTimeZone(data.timeZone) })}
                <input type="datetime-local" value={when} onChange={(e) => setClock(e.currentTarget.value)} />
              </label>
            ) : null}
            {failed ? (
              <s-banner tone="warning" heading={t("dynamic.catalogFailed")}>
                <s-button slot="secondary-actions" onClick={() => retry(attempt + 1)}>
                  {t("dynamic.retry")}
                </s-button>
              </s-banner>
            ) : null}
            {signals.some((s) => s.enabled && s.kind === "pickup") ? (
              <s-banner tone="info" heading={t("dynamic.pickup")}>
                <s-paragraph>{t("dynamic.verifyPickup")}</s-paragraph>
                <s-button
                  slot="secondary-actions"
                  href="shopify://admin/themes/current/editor?template=product"
                  target="_blank"
                >
                  {t("where.editor")}
                </s-button>
              </s-banner>
            ) : null}
          </>
        ) : null}
        <div>
          <s-stack gap="small-200">
            {pages.length > 0 && !(props.editing && pages.length === 1) ? (
              <s-select
                label={t("preview.place")}
                value={place}
                onChange={(event) => {
                  const next = pages.find((p) => p === event.currentTarget.value)
                  if (next) {
                    props.onPlace(next)
                  }
                }}
              >
                {pages.map((p) => (
                  <s-option key={p} value={p}>
                    {t(p === "thank_you" ? "where.thankYou" : "places." + p)}
                  </s-option>
                ))}
              </s-select>
            ) : null}
            {place === "thank_you" ? (
              <s-select
                label={t("preview.order")}
                value={postOrder}
                onChange={(event) => setPostOrder(event.currentTarget.value)}
              >
                <s-option value="shipped">{t("preview.shipped")}</s-option>
                <s-option value="digital">{t("preview.digital")}</s-option>
                <s-option value="status">{t("where.orderStatus")}</s-option>
              </s-select>
            ) : null}
            <s-grid gridTemplateColumns={props.locales.length > 1 ? "1.2fr 1fr" : "1fr"} gap="small-200">
              <s-select
                label={t("preview.country")}
                value={country}
                onChange={(event) => props.onCountry(event.currentTarget.value)}
              >
                {[...props.countries, ""].map((code) => (
                  <s-option key={code} value={code}>
                    {countryName(i18n, code, other)}
                  </s-option>
                ))}
              </s-select>
              {props.locales.length > 1 ? (
                <s-select
                  label={t("preview.language")}
                  value={locale}
                  onChange={(e) => setLanguage(e.currentTarget.value)}
                >
                  {props.locales.map((l) => (
                    <s-option key={l.locale} value={l.locale}>
                      {l.name}
                    </s-option>
                  ))}
                </s-select>
              ) : null}
            </s-grid>
          </s-stack>
        </div>
        {fallback ? <s-text color="subdued">{t("preview.fallback")}</s-text> : null}
        {/* Each signal the place leaves out, with why, so staff never wonder where one went. */}
        {left.map((signal) => {
          const reason = hiddenReason(signal, { country, now, values: previewValues })
          if (
            withoutPolicy &&
            (signal.kind === "returns" || (reason?.kind === "value" && reason.value === "return_days"))
          ) {
            return (
              <s-paragraph key={signal.id} color="subdued">
                {t(postOrder === "status" ? "preview.historical" : "preview.noAddress", {
                  signal: signal.name || plainSentence(signal.text, values)
                })}
              </s-paragraph>
            )
          }
          const missing =
            place === "thank_you" && reason?.kind === "value" && checkoutLacks(signal).includes(reason.value)
          const sentence = signal.name || plainSentence(signal.text, previewValues)
          const hidden = reason
            ? t("preview.hiddenBecause", { signal: sentence, reason: because(reason) })
            : t("preview.hidden", { signals: sentence })
          return (
            <s-paragraph key={signal.id} color="subdued">
              {missing ? t("preview.checkoutHidden", { signal: sentence }) : hidden}
            </s-paragraph>
          )
        })}
        <s-paragraph color="subdued">
          {place === "thank_you" ? t("preview.checkout") : t("preview.example", { currency: props.currency })}
        </s-paragraph>
        {blocked ? <BlockedPlace t={t} appId={appId} place={place} blocked={blocked} theme={theme} /> : null}
        {isThemePlace(place) && (theme === "failed" || theme === "checking") ? (
          <s-text color="subdued">{t(theme === "failed" ? "where.checkFailed" : "where.checking")}</s-text>
        ) : null}
        <s-button
          variant="tertiary"
          onClick={() => document.getElementById(props.editing ? "trust-signal-places" : "trust-placement")?.focus()}
        >
          {t(props.editing ? "preview.pages" : "preview.placement")}
        </s-button>
      </div>
    </section>
  )
}

/**
 * Why shoppers can't see a place at all, whatever its signals: the live theme can't show app blocks, or the place has
 * no block yet. Undefined while the theme is checked, and for the Thank you page, which the checkout editor sets up.
 */
export function placeBlocked(theme: ThemeStatus | "checking" | "failed", place: TrustSignalPlace) {
  if (typeof theme !== "object" || !isThemePlace(place)) {
    return undefined
  }
  if (theme.kind === "vintage") {
    return { kind: "vintage" } as const
  }
  const status = theme.places[place]
  return status.kind === "missing" ? ({ kind: "missing", template: status.template } as const) : undefined
}

/** In a preview box: why the place shows nothing, with the block to add when that's the reason. */
export function BlockedPlace({
  t,
  appId,
  place,
  blocked,
  theme
}: {
  theme: ThemeStatus | "checking" | "failed"
  t: Translate
  appId: string
  place: TrustSignalPlace
  blocked: NonNullable<ReturnType<typeof placeBlocked>>
}) {
  if (blocked.kind === "vintage" || !isThemePlace(place)) {
    return <s-text color="subdued">{t("reason.theme")}</s-text>
  }
  return (
    <s-stack gap="small-200" alignItems="start">
      <s-text color="subdued">{t("reason.noBlockOne", { place: t(`placesLower.${place}`) })}</s-text>
      <s-button
        href={addBlockUrl(appId, place, blocked.template, theme)}
        target="_blank"
        accessibilityLabel={t("edit.addBlockTo", { place: t(`placesLower.${place}`) })}
      >
        {t("where.addBlock")}
      </s-button>
    </s-stack>
  )
}

const valueLinks: Record<TrustSignalValue, string> = {
  free_shipping_minimum: "/rewards",
  return_days: "/structured-data",
  support_email: "shopify://admin/settings/general",
  support_phone: "shopify://admin/settings/general"
}

/** Where staff change a store value: Rewards, Structured data, or the store details. */
export const valueLink = (value: TrustSignalValue) => valueLinks[value]

type StoreValuesProps = { t: Translate; i18n: I18n; data: TrustSignalsData }

/** The four values sentences can use, what each is now, and where it's changed. */
export function StoreValuesSection({ t, i18n, data }: StoreValuesProps) {
  const other = t("preview.otherCountries")
  const names = (codes: readonly string[]) => i18n.formatList(codes.map((code) => countryName(i18n, code, other)))

  const summary = (value: TrustSignalValue): string | undefined => {
    if (value === "free_shipping_minimum") {
      const zones = freeShippingZones(data.rewards)
      if (!zones) {
        return undefined
      }
      // Formatted as sentences show it, so $375 here reads $375 there.
      const amount = (minimum: number) => formatAmount(minimum, data.currency, i18n.locale)
      const listed = zones.filter((zone) => !zone.countries.includes("*"))
      const rest = zones.find((zone) => zone.countries.includes("*"))
      const parts = listed.map((zone) =>
        t("storeValues.amountIn", {
          amount: amount(zone.minimum),
          countries: names(zone.countries)
        })
      )
      if (rest) {
        return t("storeValues.shippingEverywhere", {
          amounts: i18n.formatList([...parts, t("storeValues.restOfWorld", { amount: amount(rest.minimum) })])
        })
      }
      return t("storeValues.shipping", { amounts: i18n.formatList(parts) })
    }
    if (value === "return_days") {
      const window = returnWindow(data.facts)
      if (!window) {
        return undefined
      }
      const days = t("storeValues.days", { count: window.days })
      if (window.countries.length > 5) {
        return t("storeValues.regions", { days, count: window.countries.length })
      }
      const everywhere = data.countries.length > 0 && data.countries.every((code) => window.countries.includes(code))
      return everywhere ? days : t("storeValues.daysIn", { days, countries: names(window.countries) })
    }
    const text = value === "support_email" ? data.shopEmail : data.shopPhone
    return text.trim() || undefined
  }

  return (
    <section className="trust-card trust-values">
      <h2>{t("storeValues.heading")}</h2>
      <s-paragraph color="subdued">{t("storeValues.help")}</s-paragraph>
      <s-stack gap="small-300">
        {trustSignalValues.map((value) => (
          <s-stack key={value} gap="small-500">
            <s-stack direction="inline" gap="small-200" alignItems="center">
              <s-link href={valueLink(value)}>{t(`values.${value}`)}</s-link>
              <s-text color="subdued">{t(`valueSources.${value}`)}</s-text>
            </s-stack>
            <s-text color={summary(value) === undefined ? "subdued" : "base"}>
              {summary(value) ?? t("storeValues.notSet")}
            </s-text>
          </s-stack>
        ))}
      </s-stack>
    </section>
  )
}
