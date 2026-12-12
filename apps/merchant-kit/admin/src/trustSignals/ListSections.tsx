// The Trust signals page's other cards: where the live theme shows each place, the preview, and the store values.
// See docs/trust-signals-page.md.
import {
  signalsFor,
  type StoreValues,
  type TrustSignal,
  type TrustSignalPlace,
  trustSignalPlaces,
  trustSignalValues,
  type TrustSignalValue
} from "../../../shared/trustSignals"
import { formatAmount } from "../../../shared/trustSignalValues"
import type { I18n } from "../adminApi"
import { plainSentence, type T } from "./copy"
import { ShownSignals } from "./SignalParts"
import { type HiddenReason, hiddenReason } from "./signalRules"
import { countryName, freeShippingZones, returnWindow } from "./storeValues"
import {
  isThemePlace,
  type PlaceStatus,
  type ThemePlace,
  type ThemeStatus,
  themeHasOwnCode,
  themePlaces
} from "./themeStatus"
import type { TrustSignalsData } from "./trustSignalsApi"

/** Where Add block opens the theme editor: the template that's missing the block, with the app's block placed. */
export function addBlockUrl(appId: string, place: ThemePlace, template: string) {
  const params =
    place === "announcement"
      ? {
          template: "index",
          addAppBlockId: `${appId}/trust-signals-bar`,
          target: "sectionGroup:header"
        }
      : {
          template,
          addAppBlockId: `${appId}/trust-signals`,
          // The home page has no main section, so the block goes in a new Apps section there.
          target: template === "index" || template.startsWith("index.") ? "newAppsSection" : "mainSection"
        }
  return `shopify://admin/themes/current/editor?${new URLSearchParams(params)}`
}

export const checkoutEditorUrl = "shopify://admin/settings/checkout/editor?page=thank-you&context=apps"

type WhereProps = {
  t: T
  i18n: I18n
  appId: string
  signals: readonly TrustSignal[]
  theme: ThemeStatus | "checking" | "failed"
}

/** Each place, how many signals it shows, and whether the live theme shows it yet, with a way to add the block. */
export function WhereTheyShow({ t, i18n, appId, signals, theme }: WhereProps) {
  // Signals that are off show nowhere, so they don't count.
  const count = (place: TrustSignalPlace) =>
    signals.filter((signal) => signal.enabled && signal.places.includes(place)).length
  const countText = (place: TrustSignalPlace) => t("where.count", { count: count(place) })

  const placeStatus = (place: ThemePlace, status: PlaceStatus) => {
    if (status.kind === "theme") {
      return { label: t("where.byTheme"), action: undefined }
    }
    if (status.kind === "added") {
      return { label: t("where.added"), action: undefined }
    }
    if (status.kind === "missing") {
      return {
        label: t("where.notAdded"),
        action: { url: addBlockUrl(appId, place, status.template), bar: place === "announcement" }
      }
    }
    return {
      label: t("where.partial", {
        count: status.missing.length,
        templates: i18n.formatList(
          status.missing.map((name) => (name === "default" ? t("where.defaultTemplate") : name))
        )
      }),
      action: { url: addBlockUrl(appId, place, status.templates[0]), bar: false }
    }
  }

  return (
    <s-section heading={t("where.heading")}>
      {theme === "checking" ? (
        <s-stack direction="inline" gap="small-200" alignItems="center">
          <s-spinner size="base" accessibilityLabel={t("where.checking")} />
          <s-text color="subdued">{t("where.checking")}</s-text>
        </s-stack>
      ) : null}
      {theme === "failed" ? <s-paragraph color="subdued">{t("where.checkFailed")}</s-paragraph> : null}
      {/* A theme that can't hold app blocks gets this instead of places it can't fill. */}
      {typeof theme === "object" && theme.kind === "vintage" ? (
        <s-banner tone="warning" heading={t("banner.vintageTitle", { theme: theme.themeName })}>
          {t("banner.vintageBody")}
          <s-button slot="secondary-actions" href="shopify://admin/themes" target="_blank">
            {t("banner.vintageAction")}
          </s-button>
        </s-banner>
      ) : null}
      {typeof theme === "object" && theme.kind === "places" ? (
        <s-paragraph color="subdued">
          {t(themeHasOwnCode(theme) ? "where.ownCode" : "where.blocks", { theme: theme.themeName })}
        </s-paragraph>
      ) : null}
      <s-stack gap="none">
        {typeof theme === "object" && theme.kind === "places"
          ? themePlaces.map((place) => {
              const status = theme.places[place]
              const shown = placeStatus(place, status)
              // Notes about the app's own blocks don't apply where the theme's code shows the place.
              let detail = countText(place)
              if (status.kind !== "theme" && place === "cart") {
                detail = t("where.cartDetail", { count: detail })
              } else if (status.kind !== "theme" && place === "announcement") {
                detail = t("where.announcementDetail", { count: detail })
              }
              return (
                <PlaceRow
                  key={place}
                  name={t(`places.${place}`)}
                  detail={detail}
                  status={{ label: shown.label, shown: status.kind === "theme" || status.kind === "added" }}
                  action={
                    // A block with nothing to show isn't worth adding yet.
                    shown.action && count(place) > 0
                      ? {
                          label: t(shown.action.bar ? "where.addBar" : "where.addBlock"),
                          // The bar's button needs no more: there's one bar, and its name keeps the words it shows.
                          accessibilityLabel: shown.action.bar
                            ? undefined
                            : t("edit.addBlockTo", { place: t(`placesLower.${place}`) }),
                          href: shown.action.url
                        }
                      : undefined
                  }
                />
              )
            })
          : null}
        <PlaceRow
          name={t("where.thankYou")}
          detail={t("where.thankYouDetail", { count: countText("thank_you") })}
          action={{ label: t("where.openCheckoutEditor"), href: checkoutEditorUrl }}
        />
      </s-stack>
    </s-section>
  )
}

type PlaceRowProps = {
  name: string
  detail: string
  /** Whether shoppers see the place, drawn with a check, and what it says. */
  status?: { label: string; shown: boolean }
  action?: { label: string; accessibilityLabel?: string; href: string }
}

function PlaceRow({ name, detail, status, action }: PlaceRowProps) {
  return (
    <s-box paddingBlock="small-300" borderStyle="none none solid none" borderWidth="base" borderColor="base">
      {/* On a phone, the status and button go under the place's description so it keeps the row's width. */}
      <s-query-container>
        <s-grid
          gridTemplateColumns="@container (inline-size > 400px) 1fr auto, 1fr"
          gap="small-300"
          alignItems="center"
        >
          <s-stack gap="small-500">
            <s-text type="strong">{name}</s-text>
            <s-text color="subdued">{detail}</s-text>
          </s-stack>
          <s-stack direction="inline" gap="small-300" alignItems="center">
            {status?.shown ? (
              <s-stack direction="inline" gap="small-400" alignItems="center">
                <s-icon type="check-circle" tone="success" />
                <s-text>{status.label}</s-text>
              </s-stack>
            ) : null}
            {status && !status.shown ? <s-text color="subdued">{status.label}</s-text> : null}
            {action ? (
              <s-button href={action.href} target="_blank" accessibilityLabel={action.accessibilityLabel}>
                {action.label}
              </s-button>
            ) : null}
          </s-stack>
        </s-grid>
      </s-query-container>
    </s-box>
  )
}

type PreviewProps = {
  t: T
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
  const shown = signalsFor(signals, place, { country, locale: "", now, values })
  const shownIds = new Set(shown.map(({ id }) => id))
  const left = signals.filter((signal) => signal.enabled && signal.places.includes(place) && !shownIds.has(signal.id))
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
    if (blocked) {
      return <BlockedPlace t={t} appId={appId} place={place} blocked={blocked} />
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
  return (
    <s-section slot="aside" heading={t("preview.heading")}>
      <s-grid gridTemplateColumns="1fr 1fr" gap="small-200">
        <s-select
          label={t("preview.place")}
          labelAccessibilityVisibility="exclusive"
          value={place}
          onChange={(event) => {
            const value = trustSignalPlaces.find((each) => each === event.currentTarget.value)
            if (value) {
              props.onPlace(value)
            }
          }}
        >
          {trustSignalPlaces.map((each) => (
            <s-option key={each} value={each}>
              {t(`places.${each}`)}
            </s-option>
          ))}
        </s-select>
        <s-select
          label={t("preview.country")}
          labelAccessibilityVisibility="exclusive"
          value={country}
          onChange={(event) => props.onCountry(event.currentTarget.value)}
        >
          {[...props.countries, ""].map((code) => (
            <s-option key={code} value={code}>
              {countryName(i18n, code, other)}
            </s-option>
          ))}
        </s-select>
      </s-grid>
      <s-box padding="base" border="base" borderRadius="base">
        {canvas()}
      </s-box>
      {/* Each signal the place leaves out, with why, so staff never wonder where one went. */}
      {left.map((signal) => {
        const reason = hiddenReason(signal, { country, now, values })
        const sentence = plainSentence(signal.text, values, t)
        return (
          <s-paragraph key={signal.id} color="subdued">
            {reason
              ? t("preview.hiddenBecause", { signal: sentence, reason: because(reason) })
              : t("preview.hidden", { signals: sentence })}
          </s-paragraph>
        )
      })}
      <s-paragraph color="subdued">
        {country === "" ? t("preview.noteOtherCountries") : t("preview.note", { country: name })}{" "}
        {t("preview.layoutNote")}
      </s-paragraph>
    </s-section>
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
  blocked
}: {
  t: T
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
        href={addBlockUrl(appId, place, blocked.template)}
        target="_blank"
        accessibilityLabel={
          place === "announcement" ? undefined : t("edit.addBlockTo", { place: t(`placesLower.${place}`) })
        }
      >
        {t(place === "announcement" ? "where.addBar" : "where.addBlock")}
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

type StoreValuesProps = { t: T; i18n: I18n; data: TrustSignalsData }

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
      const everywhere = data.countries.every((code) => window.countries.includes(code))
      return everywhere ? days : t("storeValues.daysIn", { days, countries: names(window.countries) })
    }
    const text = value === "support_email" ? data.shopEmail : data.shopPhone
    return text.trim() || undefined
  }

  return (
    <s-section slot="aside" heading={t("storeValues.heading")}>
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
    </s-section>
  )
}
