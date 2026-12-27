// @vitest-environment happy-dom
import { findByText, waitFor } from "@testing-library/dom"
import { h, render } from "preact"
import { afterEach, expect, it, vi } from "vitest"
import { PublicationSetup } from "../src/structured-data/PublicationSetup"
import setup, { TurnOn } from "../src/structured-data/PublicationSetup.stories"
import { exampleApi, FirstUse, openEditorSection } from "../src/structured-data/StructuredDataPage.stories"

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
  for (const root of document.body.children) {
    render(null, root)
  }
  document.body.replaceChildren()
})

function overview(extra = {}) {
  const writes: unknown[] = []
  vi.stubGlobal("fetch", async (path: string, init: RequestInit) => {
    if (path.endsWith("/facts")) {
      const body = JSON.parse(String(init.body))
      writes.push(body)
      return Response.json({ ...body.entered, publication: body.review ? { identity: body.review } : undefined })
    }
    if (path.endsWith("/storefront-check")) {
      return Response.json({
        status: "checked",
        active: true,
        productMarkup: true,
        origin: "https://example.com",
        home: null,
        product: null,
        embed: writes.length === 1 ? "{}" : undefined,
        ...extra
      })
    }
    return Response.json({ checked: 0, checkedAt: null, running: false })
  })
  const root = FirstUse.render()
  document.body.append(root)
  return { root, writes }
}

it(setup.title + " links to the embed, rechecks, skips and reopens review", async () => {
  const canvasElement = TurnOn.render()
  document.body.append(canvasElement)
  const retry = await findByText(canvasElement, "Check again")
  const editor = (await findByText(canvasElement, "Open theme editor")).closest("s-button")
  expect(retry.nextElementSibling).toBe(editor)
  expect(retry.querySelector('s-icon[type="refresh"]')).not.toBeNull()
  expect(editor?.querySelector('s-icon[type="arrow-up-right"]')).toBeTruthy()
  expect(editor?.getAttribute("href")).toContain("activateAppId=sample/structured-data")
  await TurnOn.play({ canvasElement })
})

it("keeps product markup active after skipping and requires consent to publish store details", async () => {
  const { root, writes } = overview()
  const skip = await findByText(root, "Skip for now")
  const review = await findByText(root, "Review details")
  expect(skip.nextElementSibling).toBe(review)
  skip.click()
  await findByText(root, "Not published")
  await openEditorSection(root, "Returns")
  await findByText(root, "Add return policy")
  expect(root.querySelector(".sd-publication-status")).toBeNull()
  await openEditorSection(root, "Overview")
  await findByText(root, "Not published")
  ;(await findByText(root, "Review details")).click()
  await findByText(root, "Needs review")
  ;(await findByText(root, "Review later")).click()
  await findByText(root, "Not published")
  ;(await findByText(root, "Review details")).click()
  const publish = await findByText(root, "Publish store details")
  expect(publish.previousElementSibling).toBe(await findByText(root, "Review later"))
  expect(publish.hasAttribute("disabled")).toBe(true)
  const checkbox = root.querySelector("s-checkbox")
  if (!checkbox) {
    throw new Error("Missing publication consent")
  }
  Object.assign(checkbox, { checked: true })
  checkbox.dispatchEvent(new Event("change", { bubbles: true }))
  await waitFor(() => expect(publish.hasAttribute("disabled")).toBe(false))
  expect(writes).toHaveLength(0)
  publish.click()
  const withdraw = await findByText(root, "Stop publishing store details")
  expect(writes).toMatchObject([{ review: { url: "https://example.com", name: "Example shop" } }])
  withdraw.click()
  await findByText(root, /Save to stop publishing/)
  root.querySelector<HTMLButtonElement>("ui-save-bar button[variant=primary]")?.click()
  await findByText(root, "Skip for now")
  expect(writes).toHaveLength(2)
  expect(writes[1]).not.toHaveProperty("review")
})

const home = { code: '{"@type":"Organization"}', returns: false, shipping: false }

it("checks the supplied description while the embed still needs activation", async () => {
  const root = document.createElement("div")
  document.body.append(root)
  const { i18n } = exampleApi()
  render(
    h(PublicationSetup, {
      t: (key, options) => i18n.translate("structuredData." + key, options),
      shopUrl: "https://example.com",
      embedLink: "#editor",
      active: false,
      blocked: "publish.provided",
      onReview: vi.fn<() => void>(),
      onRetry: vi.fn<() => void>()
    }),
    root
  )
  await findByText(root, "Already provided")
  await findByText(root, "Open theme editor")
  expect(root.querySelector('.sd-setup-review .sd-step-done s-icon[type="check"]')).toBeTruthy()
  expect(root.querySelector(".sd-setup-enable .sd-step-done")).toBeNull()
})

it("removes onboarding when product markup is active and the store description is supplied", async () => {
  const { root, writes } = overview({ home })
  await findByText(root, "Store details", { selector: ".sd-overview aside h2" })
  expect(root.querySelector(".sd-setup, .sd-publication-status, .sd-review, s-checkbox")).toBeNull()
  expect(root.querySelector("s-banner")).toBeNull()
  expect(root.textContent).not.toContain("Review details")
  expect(writes).toHaveLength(0)
})

it("warns when both Merchant Kit and another publisher describe the store", async () => {
  const { root } = overview({ home, embed: home.code })
  await findByText(root, "View its code")
  expect(root.querySelector("s-banner")?.getAttribute("heading")).toBe("Your store is described twice")
})

it("keeps a product policy warning separate from a single store description", async () => {
  const { root } = overview({ home, product: { ...home, shipping: true } })
  await findByText(root, "View its code")
  expect(root.querySelector("s-banner")?.getAttribute("heading")).toBe("A sampled offer has shipping details")
})

it("blocks approval when the checked store has a different origin", async () => {
  const { root, writes } = overview({ origin: "https://other.example.com" })
  await findByText(root, /Check that the app embed is on/)
  expect(root.textContent).not.toContain("Review details")
  expect(writes).toHaveLength(0)
})

it("does not claim product markup is active for a previous embed version", async () => {
  const { root } = overview({ productMarkup: false })
  await findByText(root, "Review public information")
  expect(root.textContent).not.toContain("Product markup")
})
