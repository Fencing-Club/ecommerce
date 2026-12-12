import { type BlockSignal, type Details, detailsFrom, type MetafieldEntry, thankYouSignals } from "./thankYouSignals"

type Signal<T> = { readonly value: T }
type Address = Signal<{ countryCode?: string } | undefined>

/** The parts of the Thank you and Order status APIs the block reads. Both pages give them. */
export type BlockApi = {
  appMetafields: Signal<readonly MetafieldEntry[]>
  settings: Signal<{ [key: string]: unknown }>
  localization: { language: Signal<{ isoCode: string }>; country: Signal<{ isoCode: string } | undefined> }
  shippingAddress?: Address
  billingAddress?: Address
  shop: { storefrontUrl?: string }
  i18n: { translate: (key: string) => string }
}

/**
 * The trust signals set to the Thank you page, in checkout's own components, as of when the page opened. Renders nothing
 * when none show.
 */
export function TrustSignalsBlock({ api, now }: { api: BlockApi; now: Date }) {
  const signals = thankYouSignals({
    metafields: api.appMetafields.value,
    shippingCountry: api.shippingAddress?.value?.countryCode,
    billingCountry: api.billingAddress?.value?.countryCode,
    checkoutCountry: api.localization.country.value?.isoCode,
    language: api.localization.language.value.isoCode,
    storefrontUrl: api.shop.storefrontUrl,
    now
  })
  if (signals.length === 0) {
    return null
  }
  const details = detailsFrom(api.settings.value.details)
  return (
    <s-section accessibilityLabel={api.i18n.translate("label")}>
      <s-stack direction="block" gap="base">
        {signals.map((signal) => (
          <SignalItem key={signal.id} signal={signal} details={details} />
        ))}
      </s-stack>
    </s-section>
  )
}

function SignalItem({ signal, details }: { signal: BlockSignal; details: Details }) {
  const sentence = (
    <s-text type="strong">{signal.href ? <s-link href={signal.href}>{signal.text}</s-link> : signal.text}</s-text>
  )
  const detail = details === "hidden" || signal.detail === "" ? null : <s-text color="subdued">{signal.detail}</s-text>
  const text =
    details === "under" ? (
      <s-stack direction="block" gap="none">
        {sentence}
        {detail}
      </s-stack>
    ) : (
      <s-paragraph>
        {sentence}
        {detail && " "}
        {detail}
      </s-paragraph>
    )
  if (signal.icon === null) {
    return text
  }
  return (
    <s-grid gridTemplateColumns="auto 1fr" gap="small-200" alignItems="start">
      <s-icon type={signal.icon} />
      {text}
    </s-grid>
  )
}
