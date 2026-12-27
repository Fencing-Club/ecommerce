// @vitest-environment happy-dom
import { readFileSync } from "node:fs"
import { Liquid } from "liquidjs"
import { afterEach, expect, it, vi } from "vitest"
import { shopifyParsing } from "./shopifyLiquid"

const engine = new Liquid()
shopifyParsing(engine)
engine.registerFilter("t", (key: string, pair?: [string, string]) =>
  key === "restock.heading" ? "Notify me for " + pair?.[1] : key
)
const file = readFileSync("extensions/storefront/blocks/back-in-stock.liquid", "utf8")
const source = file.split("{% schema %}")[0].replace(/{%-?\s*(?:end)?paginate[^%]*%}/g, "")
const script = "../extensions/storefront/assets/back-in-stock.js"
await import(script)
const sold = {
  id: 102,
  title: "Rose & gold",
  inventory_management: "shopify",
  inventory_policy: "deny",
  available: false
}
const available = { ...sold, id: 101, available: true, title: "Black" }
const markup = (current: Record<string, unknown> | null = sold, id = 1, editor = false) =>
  engine.parseAndRenderSync(source, {
    product: {
      id,
      title: "Band",
      selected_or_first_available_variant: current,
      variants: [available, sold],
      has_only_default_variant: false
    },
    customer: { email: "shopper@example.com" },
    routes: { root_url: "/fr/" },
    localization: { country: { iso_code: "CA" } },
    block: { settings: { proxy_path: "/tools/waitlist" } },
    request: { design_mode: editor }
  })
const section = (body: string) => '<section class="shopify-section">' + body + "</section>"
const get = (root: ParentNode = document) => ({
  host: root.querySelector<HTMLElement>("mk-restock")!,
  form: root.querySelector<HTMLFormElement>("[data-signup]")!,
  field: root.querySelector<HTMLInputElement>("[data-email]")!,
  picker: root.querySelector<HTMLSelectElement>("[data-picker]")!,
  button: root.querySelector<HTMLButtonElement>("[data-submit]")!,
  feedback: root.querySelector<HTMLElement>("[data-feedback]")!
})
async function mount(html = markup()) {
  document.body.innerHTML = section(html)
  await Promise.resolve()
  return get()
}
function choose(element: Element, promise: Promise<unknown>, product = 1) {
  element.dispatchEvent(
    Object.assign(new Event("shopify:product:select", { bubbles: true }), {
      product: { id: "gid://shopify/Product/" + product },
      promise
    })
  )
}
const selected = (id: number) => ({
  variant: { id: "gid://shopify/ProductVariant/" + id, title: "Choice " + id, availableForSale: false }
})
afterEach(() => {
  document.body.replaceChildren()
  vi.unstubAllGlobals()
  history.replaceState(null, "", "/")
})

it.each(["before", "after"])(
  "allows merchant styles %s defaults and hides the entire form on success",
  async (order) => {
    const styles = "<style>" + readFileSync("extensions/storefront/assets/back-in-stock.css", "utf8") + "</style>"
    const override = "<style>.mk-restock__button { color: rgb(1, 2, 3); }</style>"
    const view = await mount((order === "before" ? override + styles : styles + override) + markup())
    expect(getComputedStyle(view.button).color).toBe("rgb(1, 2, 3)")
    vi.stubGlobal("fetch", async () => Response.json({ ok: true }))
    choose(view.host, Promise.resolve(selected(102)))
    await Promise.resolve()
    view.button.click()
    await vi.waitFor(() => expect(view.feedback.textContent).toBe("restock.success"))
    expect(getComputedStyle(view.form).display).toBe("none")
    expect(document.activeElement).toBe(view.feedback)
  }
)

it("keeps an inert template outside the purchase flow and a harmless editor preview", async () => {
  const nested = await mount('<form action="/cart/add">' + markup() + "</form>")
  expect(nested.host.hidden).toBe(true)
  expect(nested.field).toBeNull()
  expect(document.forms).toHaveLength(1)
  const preview = await mount(markup(null, 1, true))
  expect(preview.host.hidden).toBe(false)
  expect(preview.field.value).toBe("")
  expect(preview.button.disabled).toBe(true)
  expect((await mount(markup(available))).host.hidden).toBe(true)
  expect((await mount(markup({ ...sold, inventory_management: null }))).host.hidden).toBe(true)
  expect((await mount(markup({ ...sold, inventory_policy: "continue" }))).host.hidden).toBe(true)
  expect((await mount(markup(null))).host.hidden).toBe(true)
})
it("requires explicit fallback, handles an ID-only cart picker and never submits its parent form", async () => {
  const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json({ ok: true }))
  vi.stubGlobal("fetch", fetch)
  const view = await mount('<form action="/fr/cart/add"><input name="id" value="101"></form>' + markup(available))
  const id = document.querySelector<HTMLInputElement>('[name="id"]')!
  id.value = "102"
  id.dispatchEvent(new Event("change", { bubbles: true }))
  expect(view.host.hidden).toBe(false)
  expect(view.picker.value).toBe("102")
  expect(view.field.value).toBe("shopper@example.com")
  view.button.click()
  view.button.click()
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(fetch).toHaveBeenCalledWith(
    "/fr/tools/waitlist/restock",
    expect.objectContaining({ method: "POST", redirect: "error" })
  )
  expect(JSON.parse(String(fetch.mock.calls[0][1]?.body))).toEqual({
    email: "shopper@example.com",
    country: "CA",
    host: location.hostname,
    root: "/fr",
    product_id: "1",
    variant_id: "102"
  })
  await vi.waitFor(() => expect(view.feedback.textContent).toBe("restock.success"))
  document.body.dispatchEvent(new Event("shopify:section:load", { bubbles: true }))
  expect(view.form.hidden).toBe(true)
  const fallback = await mount()
  expect(fallback.button.disabled).toBe(true)
  fallback.picker.value = "102"
  fallback.picker.dispatchEvent(new Event("change"))
  expect(fallback.button.disabled).toBe(false)
})
it("scopes promised product selections to the section, including high IDs, null, rejected, stale and detached lookups", async () => {
  const view = await mount("<div data-picker-host></div>" + markup(available) + markup(available, 2))
  const other = get(document.querySelectorAll("mk-restock")[1])
  const target = document.querySelector("[data-picker-host]")!
  const pending = Promise.withResolvers<unknown>()
  choose(target, pending.promise)
  choose(target, Promise.resolve(selected(999999)))
  await Promise.resolve()
  expect(view.host.hidden).toBe(false)
  expect(other.form.closest("mk-restock")?.hasAttribute("hidden")).toBe(true)
  choose(target, Promise.resolve(selected(222)), 2)
  pending.resolve(selected(123))
  await Promise.resolve()
  expect(view.host.textContent).toContain("Choice 999999")
  expect(view.feedback.id).not.toBe(other.feedback.id)
  choose(target, Promise.resolve({ variant: null }))
  await Promise.resolve()
  expect(view.host.hidden).toBe(true)
  choose(target, Promise.reject(new Error("offline")))
  await Promise.resolve()
  expect(view.host.hidden).toBe(true)
  const last = Promise.withResolvers<unknown>()
  choose(target, last.promise)
  view.host.remove()
  last.resolve(selected(333))
  await Promise.resolve()
  expect(view.host.hidden).toBe(true)
})
it("hides only the native product and reconnects safely across editor replacements", async () => {
  const view = await mount(
    '<product-restock data-mk-restock-native="1"></product-restock>' + markup() + markup(sold, 2)
  )
  expect(view.host.hidden).toBe(true)
  expect(document.querySelectorAll("mk-restock")[1].hasAttribute("hidden")).toBe(false)
  document.querySelector("product-restock")?.remove()
  document.dispatchEvent(new CustomEvent("mk:restock-native", { detail: { product: 1 } }))
  expect(view.host.hidden).toBe(false)
  for (let i = 0; i < 3; i++) {
    document.querySelector("section")?.dispatchEvent(new Event("shopify:section:load", { bubbles: true }))
  }
  expect(view.host.querySelectorAll("form")).toHaveLength(1)
})
it("keeps a stale response away from replacement and newly selected forms", async () => {
  const pending = Promise.withResolvers<Response>()
  vi.stubGlobal("fetch", () => pending.promise)
  const first = await mount()
  choose(first.host, Promise.resolve(selected(102)))
  await Promise.resolve()
  first.button.click()
  expect(first.form.getAttribute("aria-busy")).toBe("true")
  choose(first.host, Promise.resolve(selected(103)))
  await Promise.resolve()
  first.button.click()
  const next = await mount()
  pending.resolve(Response.json({ ok: true }))
  await new Promise((resolve) => setTimeout(resolve, 0))
  expect(first.feedback.textContent).toBe("")
  expect(next.feedback.textContent).toBe("")
})
it.each([
  ["invalid-email", "restock.invalid"],
  ["unknown-variant", "restock.unavailable"],
  ["unavailable", "restock.error"],
  ["too-many", "restock.throttled"],
  ["offline", "restock.error"],
  ["html", "restock.error"]
])("makes %s recoverable without false success", async (error, expected) => {
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(Response.json({ ok: true }))
  if (error === "offline") {
    fetch.mockRejectedValueOnce(new Error("offline"))
  } else if (error === "html") {
    fetch.mockResolvedValueOnce(new Response("<html>Page</html>"))
  } else {
    fetch.mockResolvedValueOnce(Response.json({ error }, { status: 400 }))
  }
  vi.stubGlobal("fetch", fetch)
  const view = await mount()
  view.picker.value = "102"
  view.picker.dispatchEvent(new Event("change"))
  view.field.value = "broken"
  view.button.click()
  expect(document.activeElement).toBe(view.field)
  expect(fetch).not.toHaveBeenCalled()
  view.field.value = "shopper@example.com"
  view.button.click()
  await vi.waitFor(() => expect(view.feedback.textContent).toBe(expected))
  expect(view.button.disabled).toBe(false)
  view.button.click()
  await vi.waitFor(() => expect(view.feedback.textContent).toBe("restock.success"))
})
