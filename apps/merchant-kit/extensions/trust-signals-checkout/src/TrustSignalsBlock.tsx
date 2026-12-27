import { render } from "preact"
import {
  type OrderTarget,
  type BlockSignal,
  type Details,
  detailsFrom,
  type MetafieldEntry,
  thankYouSignals
} from "./thankYouSignals"

type Signal<T> = { readonly value: T; subscribe: (listener: (value: T) => void) => () => void }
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
 * Draws the block into `root`, and again whenever a value it reads changes. Checkout hands an extension its app
 * metafields after the page opens, so the first drawing has no list to show.
 *
 * It subscribes to those few values itself rather than importing `@shopify/ui-extensions/preact`, which would only hand
 * them over as Preact signals and add the `@preact/signals` package they come from.
 */
export function renderTrustSignals(api: BlockApi, root: Element, target: OrderTarget) {
  const draw = () => render(<TrustSignalsBlock api={api} target={target} now={new Date()} />, root)
  draw()
  const { appMetafields, settings, localization, shippingAddress, billingAddress } = api
  for (const value of [appMetafields, settings, localization.language, localization.country]) {
    value.subscribe(draw)
  }
  shippingAddress?.subscribe(draw)
  billingAddress?.subscribe(draw)
}

/**
 * The trust signals set to the Thank you page, in checkout's own components. Schedules are evaluated when checkout data changes.
 * Renders nothing when none show.
 */
export function TrustSignalsBlock({ api, now, target }: { api: BlockApi; now: Date; target: OrderTarget }) {
  const signals = thankYouSignals({
    target,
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
