// @vitest-environment happy-dom
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { getAllByRole, getByRole, queryAllByRole, queryByRole } from "@testing-library/dom"
import { Liquid, type TagToken, type TopLevelToken } from "liquidjs"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  signalsFor,
  toStoredTrustSignals,
  type TrustSignal,
  type TrustSignalPlace,
  type TrustSignalTranslation
} from "../shared/trustSignals"
import { storeValuesFor } from "../shared/trustSignalValues"

// The storefront extension's blocks, rendered with liquidjs and stand-ins for the Shopify filters they use. These
// tests hold the Liquid to the same rules as signalsFor and storeValuesFor, which the admin's preview uses.
const extension = resolve(import.meta.dirname, "../extensions/storefront")
const read = (path: string) => readFileSync(resolve(extension, path), "utf8")
const storefrontText: unknown = JSON.parse(read("locales/en.default.json"))

const engine = new Liquid({ root: resolve(extension, "snippets"), extname: ".liquid" })
engine.registerTag("schema", {
  parse(_token: TagToken, remainTokens: TopLevelToken[]) {
    const stream = this.liquid.parser.parseStream(remainTokens)
    stream.on("tag:endschema", () => stream.stop())
    stream.start()
  },
  render: () => ""
})
engine.registerFilter("t", (key: string) =>
  key.split(".").reduce<unknown>((text, part) => (text as Record<string, unknown> | undefined)?.[part], storefrontText)
)
engine.registerFilter("money_without_trailing_zeros", (cents: number) =>
  cents % 100 === 0 ? `$${cents / 100}` : `$${(cents / 100).toFixed(2)}`
)
engine.registerFilter("payment_type_svg_tag", (type: string) => `<svg role="img" aria-label="${type}"></svg>`)

/** A block's settings as its schema's defaults set them. */
function defaults(source: string): Record<string, unknown> {
  const schema = /\{% schema %\}([\s\S]*)\{% endschema %\}/.exec(source)?.[1] ?? "{}"
  const { settings } = JSON.parse(schema) as { settings: { id?: string; default?: unknown }[] }
  return Object.fromEntries(settings.flatMap((setting) => (setting.id ? [[setting.id, setting.default]] : [])))
}

const rewards = {
  freeShipping: { startsAt: null, endsAt: null, customers: null, minimums: [{ minimum: 375, countries: ["US"] }] }
}
const facts = { version: 1, returns: { window: "days", days: 30, countries: ["US", "CA"] } }

type Store = {
  signals: TrustSignal[]
  country?: string
  locale?: string
  currency?: string
  template?: string
  designMode?: boolean
}

async function renderBlock(name: string, store: Store, settings: Record<string, unknown> = {}) {
  const source = read(`blocks/${name}.liquid`)
  // Shopify's objects are global, so snippets see them as on the store; a block's own `block` isn't.
  const globals = {
    shop: {
      currency: "USD",
      email: "help@fencing.club",
      phone: "",
      enabled_payment_types: ["visa", "paypal"],
      metafields: {
        $app: {
          trust_signals: { value: toStoredTrustSignals(store.signals) },
          "storefront-rewards": { value: rewards },
          store_facts: { value: facts }
        }
      }
    },
    cart: { currency: { iso_code: store.currency ?? "USD" } },
    customer: null,
    localization: { country: { iso_code: store.country ?? "US" } },
    request: { locale: { iso_code: store.locale ?? "en" }, design_mode: store.designMode ?? false },
    routes: { root_url: store.locale && store.locale !== "en" ? `/${store.locale}` : "/" },
    template: { name: store.template ?? "product" }
  }
  const block = { id: "block-1", shopify_attributes: "", settings: { ...defaults(source), ...settings } }
  const html = await engine.parseAndRender(source, { block }, { globals })
  // In the document, so a label finds its control by `for`.
  const container = document.createElement("div")
  container.innerHTML = html
  document.body.replaceChildren(container)
  return container
}

/** The text of each signal a block shows: its sentence, then its detail. */
const shownText = (container: HTMLElement) => {
  const signals = queryAllByRole(container, "list")[0]
  return signals ? getAllByRole(signals, "listitem").map((item) => item.textContent?.replace(/\s+/g, " ").trim()) : []
}

const signal = (changes: Partial<TrustSignal>): TrustSignal => ({
  id: "shipping",
  enabled: true,
  icon: "truck",
  text: "Free US shipping over {free_shipping_minimum}",
  detail: "Orders ship in 1 business day",
  link: "/policies/shipping-policy",
  places: ["product", "collection", "announcement"],
  countries: [],
  startsAt: null,
  endsAt: null,
  translations: {},
  ...changes
})

const french = (text: string, source: TrustSignal): Record<string, TrustSignalTranslation> => ({
  fr: { text, detail: "", sourceText: source.text, sourceDetail: source.detail }
})

const returns = signal({
  id: "returns",
  icon: "rotate-ccw",
  text: "Free {return_days}-day returns",
  detail: "Prepaid label on US returns",
  link: "https://fencing.club/pages/returns",
  places: ["product", "cart", "home"]
})

const list: TrustSignal[] = [
  signal({}),
  { ...returns, translations: french("Retours gratuits sous {return_days} jours", returns) },
  signal({ id: "off", enabled: false, text: "Turned off", places: ["product", "cart"] }),
  signal({
    id: "us",
    text: "Order by Dec 18 for Christmas",
    detail: "",
    countries: ["US"],
    places: ["home", "announcement"]
  }),
  signal({ id: "ended", text: "Black Friday", endsAt: "2026-11-30T08:00:00Z", places: ["product"] }),
  signal({
    id: "stale",
    text: "Authorized dealer",
    detail: "Genuine gear",
    places: ["product", "collection", "home"],
    translations: { fr: { text: "Revendeur agréé", detail: "", sourceText: "Dealer", sourceDetail: "" } }
  }),
  signal({ id: "phone", text: "Call {support_phone}", detail: "", places: ["cart"] })
]

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] })
  vi.setSystemTime(new Date("2026-12-12T18:00:00Z"))
})

afterEach(() => {
  vi.useRealTimers()
})

describe("Trust signals block", () => {
  const places: TrustSignalPlace[] = ["product", "collection", "cart", "home"]
  const shoppers = [
    { country: "US", locale: "en" },
    { country: "CA", locale: "fr" },
    { country: "US", locale: "fr" }
  ]

  it.each(places.flatMap((place) => shoppers.map((shopper) => ({ place, ...shopper }))))(
    "shows the signals signalsFor gives on $place pages for a shopper in $country reading $locale",
    async ({ place, country, locale }) => {
      const values = storeValuesFor({
        rewards,
        facts,
        shopEmail: "help@fencing.club",
        shopPhone: "",
        shopper: { country, tags: [], now: new Date() },
        currency: "USD",
        shopCurrency: "USD",
        locale: "en-US"
      })
      const expected = signalsFor(list, place, { country, locale, now: new Date(), values })
      const container = await renderBlock("trust-signals", { signals: list, country, locale }, { place })
      expect(shownText(container)).toEqual(expected.map((shown) => shown.text + shown.detail))
    }
  )

  it("picks the place from the template it's on", async () => {
    const container = await renderBlock("trust-signals", { signals: list, template: "cart" })
    expect(shownText(container)).toEqual(["Free 30-day returnsPrepaid label on US returns"])
  })

  it("links a store page under the shopper's language, and a web address as it is", async () => {
    const container = await renderBlock("trust-signals", { signals: list, country: "CA", locale: "fr" })
    expect(getByRole(container, "link", { name: "Retours gratuits sous 30 jours" }).getAttribute("href")).toBe(
      "https://fencing.club/pages/returns"
    )
    const english = await renderBlock("trust-signals", { signals: list, locale: "fr" })
    expect(getByRole(english, "link", { name: "Free US shipping over $375" }).getAttribute("href")).toBe(
      "/fr/policies/shipping-policy"
    )
  })

  it("hides the free shipping minimum from a shopper paying in another currency", async () => {
    const container = await renderBlock("trust-signals", { signals: list, currency: "CAD" })
    expect(shownText(container)).not.toContain("Free US shipping over $375Orders ship in 1 business day")
  })

  it("follows the payment signals with the store's payment methods", async () => {
    const container = await renderBlock("trust-signals", { signals: list })
    expect(getAllByRole(container, "img").map((icon) => icon.getAttribute("aria-label"))).toEqual(["visa", "paypal"])
  })

  it("renders nothing when no signal or payment method shows, and a hint in the theme editor", async () => {
    expect((await renderBlock("trust-signals", { signals: [] }, { payment_icons: false })).innerHTML.trim()).toBe("")
    const editor = await renderBlock("trust-signals", { signals: [], designMode: true }, { payment_icons: false })
    expect(editor.textContent).toContain("No trust signals show here.")
  })
})

describe("Trust signals bar", () => {
  it("shows the announcement signals, with a pause control while they rotate", async () => {
    const container = await renderBlock("trust-signals-bar", { signals: list })
    expect(shownText(container)).toEqual(["Free US shipping over $375", "Order by Dec 18 for Christmas"])
    expect(getByRole(container, "checkbox", { name: "Pause announcements" })).toBeTruthy()
  })

  it("doesn't rotate a single signal", async () => {
    const one = await renderBlock("trust-signals-bar", { signals: [signal({})] })
    expect(shownText(one)).toEqual(["Free US shipping over $375"])
    expect(queryByRole(one, "checkbox")).toBeNull()
  })

  it("takes no space when no signal applies", async () => {
    expect((await renderBlock("trust-signals-bar", { signals: list, country: "CA" })).innerHTML.trim()).toBe("")
  })
})
