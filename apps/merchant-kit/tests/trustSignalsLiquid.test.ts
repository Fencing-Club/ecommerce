// @vitest-environment happy-dom
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { getAllByRole, getByRole, queryAllByRole } from "@testing-library/dom"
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
import { shopifyParsing } from "./shopifyLiquid"

// The storefront extension's blocks, rendered with liquidjs and stand-ins for the Shopify filters they use. These
// tests hold the Liquid to the same rules as signalsFor and storeValuesFor, which the admin's preview uses.
const extension = resolve(import.meta.dirname, "../extensions/storefront")
const read = (path: string) => readFileSync(resolve(extension, path), "utf8")
const storefrontText: unknown = JSON.parse(read("locales/en.default.json"))

const engine = new Liquid({ root: resolve(extension, "snippets"), extname: ".liquid" })
shopifyParsing(engine, { appComments: true })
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
engine.registerFilter("format_address", () => "<p>Example Street<br>Example City</p>")
engine.registerFilter("image_url", (image: string) => image)

/** A block's settings as its schema's defaults set them. */
function defaults(source: string): Record<string, unknown> {
  const schema = /\{% schema %\}([\s\S]*)\{% endschema %\}/.exec(source)?.[1] ?? "{}"
  const { settings } = JSON.parse(schema) as { settings: { id?: string; default?: unknown }[] }
  return Object.fromEntries(settings.flatMap((setting) => (setting.id ? [[setting.id, setting.default]] : [])))
}

const rewards = {
  freeShipping: {
    validUntil: 4102444800,
    startsAt: null,
    endsAt: null,
    customers: null,
    minimums: [{ minimum: 375, countries: ["US"] }]
  }
}
const facts = { version: 1, returns: { window: "days", days: 30, countries: ["US", "CA"] } }

type Store = {
  signals: TrustSignal[]
  product?: unknown
  country?: string
  marketId?: number
  locale?: string
  currency?: string
  shipping?: unknown
  program?: unknown
  template?: string
  designMode?: boolean
}

async function renderBlock(name: string, store: Store, settings: Record<string, unknown> = {}) {
  const source = read(`blocks/${name}.liquid`)
  // Shopify's objects are global, so snippets see them as on the store; a block's own `block` isn't.
  const globals = {
    product: store.product,
    shop: {
      currency: "USD",
      email: "help@fencing.club",
      phone: "",
      enabled_payment_types: ["visa", "paypal"],
      metafields: {
        $app: {
          trust_signals: { value: toStoredTrustSignals(store.signals) },
          "storefront-rewards": { value: store.program ?? rewards },
          store_facts: { value: { ...facts, shipping: store.shipping } }
        }
      }
    },
    cart: { currency: { iso_code: store.currency ?? "USD" } },
    customer: null,
    localization: { country: { iso_code: store.country ?? "US" }, market: { id: store.marketId } },
    request: { locale: { iso_code: store.locale ?? "en" }, design_mode: store.designMode ?? false },
    routes: { root_url: store.locale && store.locale !== "en" ? `/${store.locale}` : "/" },
    template: { name: store.template ?? "product" }
  }
  const block = { id: "block-1", shopify_attributes: "", settings: { ...defaults(source), ...settings } }
  const html = await engine.parseAndRender(source, { block }, { globals })
  const container = document.createElement("div")
  container.innerHTML = html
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
  places: ["product", "collection"],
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
    places: ["home"]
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

  it.each([
    { marketId: 12, currency: "USD", validUntil: 4102444800, visible: true },
    { marketId: 13, currency: "USD", validUntil: 4102444800, visible: false },
    { marketId: 12, currency: "CAD", validUntil: 4102444800, visible: false },
    { marketId: 12, currency: "USD", validUntil: 1, visible: false }
  ])(
    "checks the market, currency and expiry for $marketId $currency $validUntil",
    async ({ marketId, currency, validUntil, visible }) => {
      const program = { freeShipping: { validUntil, minimums: [], markets: { "12": 20 } } }
      const container = await renderBlock(
        "trust-signals",
        {
          signals: [signal({ text: "Free shipping from {free_shipping_minimum}", detail: "", link: "" })],
          program,
          marketId,
          currency
        },
        { payment_icons: false }
      )
      expect(shownText(container)).toEqual(visible ? ["Free shipping from $20"] : [])
    }
  )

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
describe("Merchant-defined bindings", () => {
  it("uses the pickup variant's photo and name with one directions link and notification instructions", async () => {
    const row = signal({
      kind: "pickup",
      pickupDetails: true,
      places: ["product"],
      text: "Pick up in {{ mk.pickup_name }}",
      detail: "{{ mk.pickup_time }}",
      link: ""
    })
    const variant = {
      title: "Small & blue",
      featured_image: "/small.jpg",
      available: true,
      requires_shipping: true,
      store_availabilities: [
        {
          available: true,
          pick_up_enabled: true,
          pick_up_time: "Ready in an hour",
          location: { id: 3, name: "Central", address: { city: "Example City" } }
        }
      ]
    }
    const render = async (selected: unknown, only = false) =>
      renderBlock("trust-signals", {
        signals: [row],
        product: {
          title: "Shirt",
          featured_image: "/default.jpg",
          selected_or_first_available_variant: selected,
          has_only_default_variant: only
        }
      })
    const root = await render(variant)
    expect(root.querySelector(".mk-trust__photo")?.getAttribute("src")).toBe("/small.jpg")
    expect(root.querySelector(".mk-trust__variant")?.textContent).toBe(variant.title)
    expect(root.querySelector(".mk-trust__store-name")?.textContent).toBe("Central")
    expect(root.querySelector(".mk-trust__instructions")?.textContent).toContain("pickup notification")
    expect(root.querySelectorAll(".mk-trust__directions svg")).toHaveLength(1)
    const simple = await render({ ...variant, featured_image: null }, true)
    expect(simple.querySelector(".mk-trust__photo")?.getAttribute("src")).toBe("/default.jpg")
    expect(simple.querySelector(".mk-trust__variant")).toBeNull()
    const sold = await render({ ...variant, available: false })
    expect(sold.querySelector(".mk-trust__pickup")).toBeNull()
  })

  it("escapes a product and its field exactly once and keeps the ID hook", async () => {
    const product = {
      title: "A <strong>title</strong>",
      metafields: { custom: { material: { type: "single_line_text_field", value: "Cotton & linen" } } }
    }
    const row = signal({
      text: "{{ product.title }}",
      detail: "Made of {{ product.metafields.custom.material.value }}",
      kind: "guarantee",
      places: ["product"]
    })
    const rendered = await renderBlock("trust-signals", { signals: [row], product })
    const item = rendered.querySelector(".mk-trust__item--guarantee")
    expect(item?.getAttribute("data-signal-id")).toBe(row.id)
    expect(item?.querySelector("strong")).toBeNull()
    expect(item?.textContent).toContain("Cotton & linen")
    expect(item?.querySelector(".mk-trust__link")?.textContent).toBe(product.title)
    const empty = await renderBlock("trust-signals", { signals: [row], product: { title: "Plain" } })
    expect(empty.querySelector(".mk-trust__item")).toBeNull()
    const partial = await renderBlock("trust-signals", {
      signals: [{ ...row, hideMissingDetail: true }],
      product: { title: "Plain" }
    })
    expect(partial.querySelector(".mk-trust__item")?.textContent?.trim()).toBe("Plain")
  })
  it("uses a location only for the selected variant and confirmed location ID", async () => {
    const row = signal({
      text: "Ships from {{ mk.origin }}",
      detail: "",
      kind: "ship-from",
      places: ["product"],
      origins: [{ location: "9", variants: ["8"], display: "region" }]
    })
    const item = {
      id: 8,
      available: true,
      requires_shipping: true,
      store_availabilities: [
        { available: true, location: { id: 9, name: "Main", address: { city: "Oakland", province_code: "CA" } } }
      ]
    }
    for (const variant of [
      item,
      { ...item, id: 6 },
      { ...item, available: false },
      { ...item, store_availabilities: [] }
    ]) {
      const root = await renderBlock("trust-signals", {
        signals: [row],
        product: { selected_or_first_available_variant: variant }
      })
      expect(root.querySelector(".mk-trust__item")?.textContent?.trim()).toBe(
        variant === item ? "Ships from Oakland, CA" : undefined
      )
    }
  })
})
it("keeps unknown page types empty by default and respects explicit placement", async () => {
  const store = { template: "search", signals: [signal({ places: ["home"] })] }
  expect((await renderBlock("trust-signals", store)).querySelector("ul")).toBeNull()
  expect((await renderBlock("trust-signals", store, { place: "home" })).querySelector(".mk-trust__item")).toBeTruthy()
})
it("keeps a warehouse dispatch estimate independent of pickup inventory", async () => {
  const shipping = {
    days: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
    fulfillmentDays: 0,
    cutoff: "23:59",
    zones: []
  }
  const row = signal({
    text: "Dispatch {{ mk.ship_day }}",
    detail: "",
    kind: "shipping-and-arrival",
    origins: [{ location: "3", display: "name", variants: ["301"] }]
  })
  const product = {
    id: 4,
    selected_or_first_available_variant: { id: 301, requires_shipping: true, available: true, store_availabilities: [] }
  }
  const root = await renderBlock("trust-signals", { signals: [row], product, shipping })
  expect(root.querySelector("[data-trust-refresh] [data-trust-dynamic]")?.textContent).toContain("Dispatch")
  const duplicate = { ...row, origins: [...(row.origins ?? []), ...(row.origins ?? [])] }
  expect(
    (await renderBlock("trust-signals", { signals: [duplicate], product, shipping })).querySelector(".mk-trust__item")
  ).toBeNull()
})
it("never selects the first of several unassigned pickup locations", async () => {
  const row = signal({ kind: "pickup", text: "Pickup at {{ mk.pickup_name }}", detail: "" })
  const product = {
    id: 3,
    selected_or_first_available_variant: {
      available: true,
      requires_shipping: true,
      id: 351,
      store_availabilities: [1, 2].map((id) => ({
        pick_up_enabled: true,
        available: true,
        location: { id, name: "Store " + id }
      }))
    }
  }
  expect((await renderBlock("trust-signals", { signals: [row], product })).querySelector(".mk-trust__item")).toBeNull()
  expect(
    (await renderBlock("trust-signals", { signals: [{ ...row, pickupLocation: "2" }], product })).textContent
  ).toContain("Store 2")
})
it("suppresses rich values, blank fields and conflicting free shipping claims", async () => {
  const field = signal({ text: "{{ product.metafields.custom.info.value }}", detail: "" })
  for (const info of [
    { type: "rich_text_field", value: "<p>Example</p>" },
    { type: "single_line_text_field", value: "   " },
    null
  ]) {
    const product = { metafields: { custom: { info } } }
    const zone = { minimum: 12, countries: ["US"] }
    const program = { freeShipping: { validUntil: 4102444800, minimums: [zone, { ...zone, minimum: 25 }] } }
    const root = await renderBlock("trust-signals", { signals: [field, signal({})], product, program })
    expect(root.querySelector(".mk-trust__item")).toBeNull()
  }
})
it("renders the selected variant's scalar in a regional translation and drops a deleted optional value", async () => {
  const path = "{{ product.selected_or_first_available_variant.metafields.custom.length.value }}"
  const row = signal({
    text: "Size",
    detail: "Length " + path,
    hideMissingDetail: true,
    translations: {
      fr: { text: "Taille", detail: "Longueur " + path, sourceText: "Size", sourceDetail: "Length " + path }
    }
  })
  const render = (field: unknown) =>
    renderBlock("trust-signals", {
      signals: [row],
      locale: "fr-CA",
      product: { id: 33, selected_or_first_available_variant: { id: 501, metafields: { custom: { length: field } } } }
    })
  const populated = await render({ type: "number_integer", value: 0 })
  expect(populated.querySelector("[data-trust-dynamic]")?.textContent).toContain("Longueur 0")
  expect((await render(null)).querySelector(".mk-trust__item")?.textContent?.trim()).toBe("Taille")
})
it("does not advertise a threshold limited by method, region or profile", async () => {
  for (const restriction of [
    { methods: ["Express"] },
    { regions: ["WA"] },
    { profileId: "custom" },
    { withheld: true }
  ]) {
    const program = {
      freeShipping: {
        validUntil: 4102444800,
        minimums: [
          { minimum: 1, countries: ["US"], ...restriction },
          { minimum: 3, countries: ["*"] }
        ]
      }
    }
    expect(
      (await renderBlock("trust-signals", { signals: [signal({})], program })).querySelector(".mk-trust__item")
    ).toBeNull()
  }
})
