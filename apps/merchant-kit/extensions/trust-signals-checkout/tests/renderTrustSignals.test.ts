// @vitest-environment happy-dom
import { getByText, queryByText } from "@testing-library/dom"
import { describe, expect, it, vi } from "vitest"
import type { TrustSignal } from "../../../shared/trustSignals"
import orderStatus from "../src/OrderStatusBlock"
import thankYou from "../src/ThankYouBlock"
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
  renderTrustSignals(api, root, "thank_you")
  return { api, root, appMetafields, shippingAddress }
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
describe("Shopify post-order entry points", () => {
  it.each([
    ["Thank you", thankYou, true],
    ["Order status", orderStatus, false]
  ] as const)("renders %s independently", async (_, open, showWindow) => {
    const { api, appMetafields, shippingAddress } = openPage()
    vi.stubGlobal("shopify", api)
    try {
      await open()
      const stored = {
        ...list.metafield,
        value: JSON.stringify({
          version: 1,
          signals: [
            support,
            { ...support, id: "returns", text: "{return_days}-day returns", detail: "", kind: "returns" }
          ]
        })
      }
      const facts = {
        ...list.metafield,
        key: "store_facts",
        value: JSON.stringify({ version: 1, returns: { window: "days", days: 30, countries: ["US"] } })
      }
      appMetafields.change([
        { ...list, metafield: stored },
        { ...list, metafield: facts }
      ])
      expect(document.body.querySelector("s-section s-text")?.textContent).toBe(support.text)
      expect(document.body.textContent?.includes("30-day returns")).toBe(showWindow)
      shippingAddress.change(undefined)
      expect(document.body.textContent).not.toContain("30-day returns")
    } finally {
      vi.unstubAllGlobals()
      document.body.replaceChildren()
    }
  })
})
