import { readFileSync } from "node:fs"
// @vitest-environment happy-dom
import { resolve } from "node:path"
import { runInNewContext } from "node:vm"
import { afterEach, describe, expect, it, vi } from "vitest"

const app = readFileSync(resolve(import.meta.dirname, "../extensions/storefront/assets/trust-signals.js"), "utf8")
const request = vi.fn<(url: URL, options: RequestInit) => Promise<Response>>()
function block(id: string, dynamic = true) {
  return `<mk-trust-signals data-product-id="1" data-block="a" data-section="main" data-product="/products/socks" data-variant="${id}" ${dynamic ? "data-trust-refresh" : ""}><span>Secure checkout</span><span data-trust-dynamic>Pickup ${id}</span></mk-trust-signals>`
}
const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0))
function mount(dynamic = true) {
  request.mockReset().mockImplementation(async (url) => new Response(block(url.searchParams.get("variant") ?? "")))
  runInNewContext(app, {
    window,
    document,
    customElements,
    HTMLElement,
    HTMLDialogElement,
    AbortController,
    MutationObserver,
    DOMParser,
    URL,
    location,
    fetch: request,
    setInterval: (...args: Parameters<typeof setInterval>) => setInterval(...args),
    clearInterval: (...args: Parameters<typeof clearInterval>) => clearInterval(...args),
    setTimeout: (...args: Parameters<typeof setTimeout>) => setTimeout(...args),
    clearTimeout: (...args: Parameters<typeof clearTimeout>) => clearTimeout(...args),
    queueMicrotask
  })
  document.body.innerHTML = `<div id="shopify-section-main"><form action="/cart/add"><input name="id" value="101"></form><button>Sizes</button>${block("101", dynamic)}<form action="/cart/add"><input name="product-id" value="2"><input name="id" value="201"></form></div>`
  const select = (promise: Promise<unknown>, product = 1) => {
    document.querySelector("button")?.dispatchEvent(
      Object.assign(new Event("shopify:product:select", { bubbles: true }), {
        product: { id: "gid://shopify/Product/" + product },
        promise
      })
    )
  }
  const form = (index: number, id: string) => {
    const input = document.querySelectorAll<HTMLInputElement>("input[name=id]")[index]
    input.value = id
    input.dispatchEvent(new Event("change", { bubbles: true }))
  }
  return { select, form }
}
const choice = (id: number) => ({ variant: { id: "gid://shopify/ProductVariant/" + id, availableForSale: true } })
const current = () => document.querySelector("mk-trust-signals")?.getAttribute("data-variant")
const hidden = () => !document.querySelector("[data-trust-dynamic]")
afterEach(() => {
  document.body.replaceChildren()
  vi.useRealTimers()
  vi.restoreAllMocks()
})
describe("trust signal product selection", () => {
  it("ignores a hat form, another product picker and an unrelated history change", async () => {
    const { select, form } = mount()
    form(1, "202")
    select(Promise.resolve(choice(203)), 2)
    window.history.pushState({}, "", "/products/hats?variant=204")
    window.dispatchEvent(new Event("popstate"))
    await tick()
    expect(request).not.toHaveBeenCalled()
    expect(hidden()).toBe(false)
    form(0, "102")
    await tick()
    expect(current()).toBe("102")
    expect(request.mock.calls[0][0].pathname).toBe("/products/socks")
  })
  it("follows a picker without a form and suspends unverified rows on null, rejection and unavailable options", async () => {
    const { select } = mount()
    for (const outcome of [null, "error", false]) {
      select(Promise.resolve(choice(351)))
      await tick()
      expect(current()).toBe("351")
      expect(hidden()).toBe(false)
      select(
        outcome === "error"
          ? Promise.reject(new Error("offline"))
          : Promise.resolve({
              variant: outcome === null ? null : { id: "gid://shopify/ProductVariant/4", availableForSale: false }
            })
      )
      await tick()
      expect(hidden()).toBe(true)
      expect(document.body.textContent).toContain("Secure checkout")
    }
  })
  it("ignores late selections, aborts a stale request and cleans up when replaced", async () => {
    const { select } = mount()
    const first = Promise.withResolvers<unknown>()
    const pending = Promise.withResolvers<Response>()
    request.mockImplementationOnce(() => pending.promise)
    select(first.promise)
    select(Promise.resolve(choice(102)))
    await tick()
    select(Promise.resolve(choice(103)))
    first.resolve(choice(999))
    pending.resolve(new Response(block("102")))
    await tick()
    expect(request.mock.calls[0][1].signal?.aborted).toBe(true)
    expect(current()).toBe("103")
    const last = Promise.withResolvers<unknown>()
    select(last.promise)
    document.body.replaceChildren()
    last.resolve(choice(109))
    await tick()
    expect(request).toHaveBeenCalledTimes(2)
  })
  it("rejects a mismatched section, retries only once and leaves static content visible", async () => {
    vi.useFakeTimers()
    const { form } = mount()
    request.mockImplementation(
      async () => new Response(block("102").replace('data-section="main"', 'data-section="wrong"'))
    )
    form(0, "102")
    await vi.advanceTimersByTimeAsync(30000)
    expect(request).toHaveBeenCalledTimes(2)
    expect(hidden()).toBe(true)
    expect(document.querySelector<HTMLElement>("mk-trust-signals")?.hidden).toBe(false)
    expect(document.body.textContent).toContain("Secure checkout")
  })
  it("ignores the same product in a different quick view and recovers after section replacement", async () => {
    const { form } = mount()
    const scope = document.getElementById("shopify-section-main")
    const dialog = document.createElement("dialog")
    const picker = document.createElement("button")
    dialog.append(picker)
    scope?.append(dialog)
    picker.dispatchEvent(
      Object.assign(new Event("shopify:product:select", { bubbles: true }), {
        product: { id: "gid://shopify/Product/1" },
        promise: Promise.resolve(choice(205))
      })
    )
    await tick()
    expect(request).not.toHaveBeenCalled()
    const replacement = scope?.cloneNode(true)
    if (!scope || !(replacement instanceof HTMLElement)) {
      throw new Error("Missing section")
    }
    scope.replaceWith(replacement)
    form(0, "102")
    await tick()
    expect(current()).toBe("102")
    expect(request).toHaveBeenCalledTimes(1)
  })
  it("never polls a static block", async () => {
    vi.useFakeTimers()
    const interval = vi.spyOn(globalThis, "setInterval")
    const { form } = mount(false)
    form(0, "200")
    await vi.advanceTimersByTimeAsync(900000)
    expect(interval).not.toHaveBeenCalled()
    expect(request).not.toHaveBeenCalled()
  })
})
