// @vitest-environment happy-dom
import { readFileSync } from "node:fs"
import { Liquid } from "liquidjs"
import { afterEach, expect, it } from "vitest"

const engine = new Liquid()
engine.registerFilter("t", (key: string, amount?: [string, string]) =>
  amount?.[0] === "amount" ? key + amount[1] : key
)
engine.registerFilter("money", String)
const source = readFileSync("extensions/storefront/blocks/bundle-offers.liquid", "utf8").split("{% schema %}")[0] ?? ""
const script = "../extensions/storefront/assets/bundle-offers.js"
await import(script)
const offer = {
  include: { products: [], collections: ["12"] },
  exclude: { products: [], collections: [] },
  singleLabel: "Trial",
  packs: [
    { quantity: 2, percent: 10, label: "<Pair>" },
    { quantity: 4, percent: 15, label: "Family" }
  ]
}
const form =
  '<form action="/cart/add"><input name="product-id" value="20"><input name="id" value="25"><input type="number" name="quantity" value="1" min="1"></form>'
function mount({
  settings = {},
  extra = {},
  product = {},
  currency = "CAD",
  discounts = [],
  forms = form
}: {
  settings?: Record<string, unknown>
  extra?: Record<string, unknown>
  product?: Record<string, unknown>
  discounts?: { target_type: string; value_type: string; value: number }[]
  forms?: string
  currency?: string
} = {}) {
  const markup = engine.parseAndRenderSync(source, {
    product: {
      id: 20,
      price: 1200,
      price_varies: false,
      available: true,
      collections: [{ id: 12 }],
      selected_or_first_available_variant: { id: 25 },
      variants: [
        { id: 25, available: true },
        { id: 26, available: true },
        { id: 27, available: false }
      ],
      ...product
    },
    block: { id: "example", settings: { show_prices: true, link_quantity: true, ...settings } },
    shop: { currency: "USD", metafields: { $app: { "storefront-bundles": { value: [{ ...offer, ...extra }] } } } },
    cart: { currency: { iso_code: currency }, cart_level_discount_applications: discounts }
  })
  document.body.innerHTML = '<section class="shopify-section">' + forms + markup + "</section>"
  return document.body
}
afterEach(() => document.body.replaceChildren())
it("renders escaped labels and consistent prices, and lets merchants hide them", () => {
  const root = mount()
  expect([...root.querySelectorAll(".mk-bundle__label")].map((el) => el.textContent)).toEqual([
    "Trial",
    "<Pair>",
    "Family"
  ])
  expect(root.querySelector('[data-pack-quantity="2"] .mk-bundle__total')?.textContent).toBe("2160")
  expect(
    mount({ settings: { show_labels: false, show_prices: false } }).querySelector(".mk-bundle__label,.mk-bundle__total")
  ).toBeNull()
  expect(mount({ product: { price_varies: true } }).querySelector(".mk-bundle__each,.mk-bundle__total")).toBeNull()
})
it("defers to exclusions, schedules and presentment currency", () => {
  for (const extra of [
    { exclude: { products: ["20"] } },
    { exclude: { collections: ["12"] } },
    { startsAt: "2099-01-01" },
    { endsAt: "2001-01-01" },
    { packs: [{ quantity: 2, amount: 4 }] }
  ]) {
    expect(mount({ extra }).querySelector("mk-bundle-offers")).toBeNull()
  }
})
it("leaves missing, ambiguous, unrelated and opted-out controls alone", async () => {
  for (const options of [
    { forms: "" },
    { forms: form + form },
    { forms: form.replace('value="25"', 'value="999"') },
    { forms: form.replace('value="25"', 'value="27"') },
    { forms: form.replace('value="20"', 'value="23"') },
    { settings: { link_quantity: false } }
  ]) {
    const root = mount(options)
    await Promise.resolve()
    expect(root.querySelector(".mk-bundle__pack")).toBeTruthy()
    expect(root.querySelector("[data-pack-input]:not([hidden])")).toBeNull()
    expect(root.querySelector("[data-quantity-hint]:not([hidden])")).toBeTruthy()
  }
})
it("links an eligible form in both directions, honors changed limits and releases a replaced form", async () => {
  const root = mount()
  await Promise.resolve()
  const two = root.querySelector<HTMLInputElement>('[data-pack-input][value="2"]')
  const quantity = root.querySelector<HTMLInputElement>('[name="quantity"]')
  if (!two || !quantity) {
    throw new Error("Missing controls")
  }
  expect(two.hidden).toBe(false)
  two.click()
  expect(quantity.value).toBe("2")
  quantity.value = "1"
  quantity.max = "2"
  quantity.dispatchEvent(new Event("input", { bubbles: true }))
  expect(two.checked).toBe(false)
  expect(root.querySelector<HTMLInputElement>('[data-pack-input][value="4"]')?.disabled).toBe(true)
  root.querySelector("form")?.remove()
  await new Promise((resolve) => setTimeout(resolve, 5))
  expect(two.hidden).toBe(true)
})

it("caps fixed savings and qualifies them when prices vary", () => {
  const options = { currency: "USD", extra: { packs: [{ quantity: 2, amount: 25 }] } }
  expect(mount(options).querySelector(".mk-bundle__save")?.textContent).toBe("bundles.amount1200")
  expect(mount({ ...options, product: { price_varies: true } }).querySelector(".mk-bundle__save")?.textContent).toBe(
    "bundles.up_to_amount2500"
  )
})
it("yields to a native bundle only for this product and recovers if removed", async () => {
  const root = mount({
    forms: form + '<product-bundle data-mk-bundle-native="main" data-product="20"></product-bundle>'
  })
  const block = root.querySelector("mk-bundle-offers")
  await Promise.resolve()
  expect(block?.hasAttribute("hidden")).toBe(true)
  root.querySelector("product-bundle")?.remove()
  await new Promise((resolve) => setTimeout(resolve, 5))
  expect(block?.hasAttribute("hidden")).toBe(false)
  expect(
    mount({
      forms: form + '<product-bundle data-mk-bundle-native="main" data-product="42"></product-bundle>'
    }).querySelector("mk-bundle-offers[hidden]")
  ).toBeNull()
})

it("links a same-product variant switch without a product-id and unlinks a foreign or unavailable one", async () => {
  const root = mount({ forms: form.replace('<input name="product-id" value="20">', "") })
  await Promise.resolve()
  const variant = root.querySelector<HTMLInputElement>("[name=id]")
  if (!variant) {
    throw new Error("Missing variant")
  }
  for (const id of ["26", "999", "27", "25"]) {
    variant.value = id
    variant.dispatchEvent(new Event("change", { bubbles: true }))
    expect(root.querySelector("[data-linked]") !== null).toBe(id === "26" || id === "25")
  }
})
it("keeps the list for a different native slot and respects a custom stepper", async () => {
  const root = mount({
    forms:
      form.replace('type="number"', 'type="text" inputmode="numeric" step="2"').replace('min="1"', 'min="2"') +
      '<aside data-product="20" data-mk-bundle-native="sidebar"></aside>'
  })
  await Promise.resolve()
  expect(root.querySelector("mk-bundle-offers[hidden]")).toBeNull()
  expect(root.querySelector('[data-pack-input][value="1"]:disabled')).toBeTruthy()
  expect(root.querySelector<HTMLInputElement>('[data-pack-input][value="4"]')?.disabled).toBe(false)
})
it("preserves a shopper's quantity and applies an enabled default just once per instance", async () => {
  const options = { settings: { preselect: true }, extra: { defaultQuantity: 4 } }
  const selected = mount(options)
  await Promise.resolve()
  expect(selected.querySelector<HTMLInputElement>("[name=quantity]")?.value).toBe("4")
  const next = mount({ ...options, forms: form.replace('value="1"', 'value="2"') })
  await Promise.resolve()
  expect(next.querySelector<HTMLInputElement>("[name=quantity]")?.value).toBe("2")
})
it("suppresses uncertain prices, hidden exclusions, and unavailable products", () => {
  for (const product of [{ selling_plan_groups: [{}] }, { "quantity_price_breaks_configured?": true }]) {
    expect(mount({ product }).querySelector(".mk-bundle__total")).toBeNull()
  }
  expect(mount({ product: { available: false } }).querySelector("mk-bundle-offers")).toBeNull()
  expect(
    mount({ extra: { exclude: { collections: ["90"] }, exclusionHandles: { "90": "private" } } }).querySelector(
      "mk-bundle-offers"
    )
  ).toBeNull()
})

it("keeps non-combining packs available until an order discount saves at least as much", () => {
  const extra = { combinesWithOrderDiscounts: false }
  const discount = { target_type: "line_item", value_type: "percentage", value: 15 }
  expect(mount({ extra }).textContent).toContain("Family")
  expect(mount({ extra, discounts: [{ ...discount, value: 10 }] }).textContent).toContain("Family")
  expect(mount({ extra, discounts: [discount] }).textContent).not.toContain("Family")
  expect(mount({ extra, discounts: [discount], product: { price_varies: true } }).textContent).not.toContain("Family")
})
