// @vitest-environment happy-dom
import { findByText, getByText, waitFor } from "@testing-library/dom"
import { h, render } from "preact"
import { act } from "preact/test-utils"
import { afterEach, expect, it, vi } from "vitest"
import { createI18n } from "../src/adminApi"
import { scoped } from "../src/trustSignals/copy"
import { PageBrowser } from "../src/trustSignals/PageBrowser"
import browser, { SelectPage } from "../src/trustSignals/PageBrowser.stories"
import * as sources from "../src/trustSignals/sources"
import translations, { TranslateSignal } from "../src/trustSignals/TranslationsSection.stories"

// Preact looks for an onhide property when binding the custom element's hide event.
customElements.define(
  "s-modal",
  class extends HTMLElement {
    onhide = null
    showOverlay() {
      this.hidden = false
    }
    hideOverlay() {
      this.hidden = true
      this.dispatchEvent(new Event("hide"))
    }
  }
)

function mount(root: HTMLElement) {
  document.body.append(root)
  return root
}
afterEach(() => {
  for (const root of Array.from(document.body.children)) {
    render(null, root)
    root.remove()
  }
  vi.restoreAllMocks()
})

for (const [meta, story] of [
  [browser, SelectPage],
  [translations, TranslateSignal]
] as const) {
  it(`${meta.title} edits the draft`, async () => {
    await expect(story.play({ canvasElement: mount(story.render()) })).resolves.toBeUndefined()
  })
}

function openBrowser() {
  const access = Promise.withResolvers<Awaited<ReturnType<typeof shopify.scopes.request>>>()
  const request = vi.fn<typeof shopify.scopes.request>(() => access.promise)
  const root = document.createElement("div")
  render(
    h(PageBrowser, {
      t: scoped(createI18n("en").translate),
      query: async () => ({}),
      scopes: { request },
      onSelect: vi.fn<(path: string) => void>()
    }),
    root
  )
  mount(root)
  getByText(root, "Browse pages").click()
  const search = (value: string) =>
    act(() => {
      const field = root.querySelector("s-search-field")
      if (!field) {
        throw new Error("Missing search field")
      }
      field.value = value
      field.dispatchEvent(new Event("input", { bubbles: true }))
    })
  return { root, search, access, request }
}
const page = (title: string) => ({
  nodes: [{ title, handle: title.toLowerCase(), isPublished: true }],
  pageInfo: { hasNextPage: false, endCursor: null }
})

it("clears selection immediately and ignores superseded searches and late failures", async () => {
  const slow = Promise.withResolvers<ReturnType<typeof page>>()
  const load = vi
    .spyOn(sources, "publishedPages")
    .mockResolvedValueOnce(page("First"))
    .mockReturnValueOnce(slow.promise)
    .mockResolvedValueOnce(page("Latest"))
  const { root, search } = openBrowser()
  await findByText(root, "First")
  search("slow")
  expect(root.querySelector(".trust-page-link")).toBeNull()
  await waitFor(() => expect(load).toHaveBeenCalledTimes(2))
  search("latest")
  await findByText(root, "Latest")
  await act(async () => {
    slow.reject(new Error("access denied"))
  })
  expect(root.querySelector("s-banner")).toBeNull()
  getByText(root, "Latest")
})

it("retries the same query after failure, then clears the filter on reopen", async () => {
  const load = vi
    .spyOn(sources, "publishedPages")
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce(page("Help"))
    .mockResolvedValueOnce(page("Home"))
  const { root, search } = openBrowser()
  search("help")
  const retry = await findByText(root, "Retry")
  retry.click()
  await findByText(root, "Help")
  expect(load.mock.calls[1]).toEqual(load.mock.calls[0])
  getByText(root, "Select").click()
  await waitFor(() => expect(root.querySelector(".trust-page-link")).toBeNull())
  getByText(root, "Browse pages").click()
  await findByText(root, "Home")
  expect(load.mock.calls[2].slice(1)).toEqual(["", null])
})

it("ignores a successful response from a previous dialog session", async () => {
  const slow = Promise.withResolvers<ReturnType<typeof page>>()
  const load = vi
    .spyOn(sources, "publishedPages")
    .mockReturnValueOnce(slow.promise)
    .mockResolvedValueOnce(page("Current"))
  const { root } = openBrowser()
  await waitFor(() => expect(load).toHaveBeenCalledTimes(1))
  act(() => {
    root.querySelector("s-modal")?.hideOverlay()
  })
  getByText(root, "Browse pages").click()
  await findByText(root, "Current")
  await act(async () => {
    slow.resolve(page("Old"))
  })
  expect(root.textContent).not.toContain("Old")
  getByText(root, "Current")
})

it("keeps manual entry and retry available after declining access", async () => {
  const load = vi.spyOn(sources, "publishedPages").mockRejectedValueOnce(new Error("Access denied"))
  const { root, access } = openBrowser()
  const button = await findByText(root, "Request access")
  button.click()
  await act(async () => {
    access.resolve({
      result: "declined-all",
      detail: { granted: [], optional: ["read_online_store_pages"], required: [] }
    })
  })
  expect(root.querySelector("s-banner")).not.toBeNull()
  getByText(root, "Retry")
  expect(load).toHaveBeenCalledTimes(1)
})

it("does not restore an old search after a late access grant", async () => {
  const load = vi
    .spyOn(sources, "publishedPages")
    .mockRejectedValueOnce(new Error("Access denied"))
    .mockResolvedValueOnce(page("New"))
  const { root, search, access, request } = openBrowser()
  const button = await findByText(root, "Request access")
  button.click()
  expect(request).toHaveBeenCalledWith(["read_online_store_pages"])
  search("new")
  await findByText(root, "New")
  await act(async () => {
    access.resolve({
      result: "granted-all",
      detail: { granted: ["read_online_store_pages"], optional: [], required: [] }
    })
  })
  getByText(root, "New")
  expect(load).toHaveBeenCalledTimes(2)
})
