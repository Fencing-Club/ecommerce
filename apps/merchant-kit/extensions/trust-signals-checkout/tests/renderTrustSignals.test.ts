// @vitest-environment happy-dom
import { getByText, queryByText } from "@testing-library/dom"
import { describe, expect, it } from "vitest"
import type { TrustSignal } from "../../../shared/trustSignals"
import type { MetafieldEntry } from "../src/thankYouSignals"
import { type BlockApi, renderTrustSignals } from "../src/TrustSignalsBlock"

/** A checkout value the test changes, the way checkout changes one after the page opens. */
function checkoutValue<T>(initial: T) {
  let value = initial
  const listeners = new Set<(value: T) => void>()
  return {
    get value() {
      return value
    },
    subscribe(listener: (value: T) => void) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    change(next: T) {
      value = next
      for (const listener of listeners) {
        listener(next)
      }
    }
  }
}

const support: TrustSignal = {
  id: "support",
  enabled: true,
  icon: "messages-square",
  text: "Fencers on support",
  detail: "Mon to Fri, 9am to 6pm PT",
  link: "",
  places: ["thank_you"],
  countries: ["US"],
  startsAt: null,
  endsAt: null,
  translations: {}
}

const list: MetafieldEntry = {
  target: { type: "shop" },
  metafield: { namespace: "$app", key: "trust_signals", value: JSON.stringify({ version: 1, signals: [support] }) }
}

function openPage() {
  const appMetafields = checkoutValue<readonly MetafieldEntry[]>([])
  const shippingAddress = checkoutValue<{ countryCode?: string } | undefined>({ countryCode: "US" })
  const api: BlockApi = {
    appMetafields,
    settings: checkoutValue({}),
    localization: { language: checkoutValue({ isoCode: "en" }), country: checkoutValue(undefined) },
    shippingAddress,
    billingAddress: checkoutValue(undefined),
    shop: { storefrontUrl: "https://fencing.club" },
    i18n: { translate: () => "Our promises" }
  }
  const root = document.createElement("div")
  renderTrustSignals(api, root)
  return { root, appMetafields, shippingAddress }
}

describe("renderTrustSignals", () => {
  it("shows the signals once checkout hands over the list, after the page opens", () => {
    const { root, appMetafields } = openPage()
    expect(root.textContent).toBe("")
    appMetafields.change([list])
    expect(getByText(root, "Fencers on support")).toBeTruthy()
  })

  it("shows the signals for the shopper's country as checkout settles it", () => {
    const { root, appMetafields, shippingAddress } = openPage()
    appMetafields.change([list])
    shippingAddress.change({ countryCode: "CA" })
    expect(queryByText(root, "Fencers on support")).toBeNull()
  })
})
