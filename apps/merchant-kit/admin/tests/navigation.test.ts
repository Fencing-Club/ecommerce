// @vitest-environment happy-dom
import { findByText, waitFor } from "@testing-library/dom"
import { h, render } from "preact"
import { afterEach, expect, it, vi } from "vitest"
import { type AdminApi, createI18n } from "../src/adminApi"
import { deferredPage } from "../src/deferredPage"
import { usePath } from "../src/router"
import { SaveBar } from "../src/SaveBar"
import saveBarStories, { Retry } from "../src/SaveBar.stories"

const root = document.createElement("div")
document.body.append(root)

afterEach(() => {
  render(null, root)
  history.replaceState(null, "", "/")
})

function admin(): AdminApi {
  return {
    appId: "example",
    i18n: createI18n("en"),
    query: async () => {
      throw new Error("No page data requested")
    },
    idToken: async () => "fixture",
    intents: {},
    loading: vi.fn<() => void>(),
    toast: { show: () => undefined },
    saveBar: {
      show: vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
      hide: vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
      leaveConfirmation: vi.fn<() => Promise<void>>().mockResolvedValue(undefined)
    },
    pickVariant: async () => null,
    pickCollections: async () => null
  }
}

it("offers a page reload when the requested module is unavailable", async () => {
  const Page = deferredPage(async () => {
    throw new Error("chunk missing")
  })
  render(h(Page, { api: admin(), params: {} }), root)
  expect(await findByText(root, "Reload page")).toBeTruthy()
})

it("ignores a late module and uses fresh parameters when reopening it", async () => {
  const ready = Promise.withResolvers<void>()
  const Page = deferredPage(async () => {
    await ready.promise
    return ({ params }) => h("h1", null, params.kind)
  })
  const api = admin()
  render(h(Page, { api, params: { kind: "old" } }), root)
  render(h("h1", null, "home"), root)
  ready.resolve()
  await ready.promise
  await Promise.resolve()
  expect(root.textContent).toBe("home")
  render(h(Page, { api, params: { kind: "new" } }), root)
  expect(await findByText(root, "new")).toBeTruthy()
})

it("keeps the draft until leaving is confirmed and ignores stale navigation", async () => {
  const api = admin()
  const first = Promise.withResolvers<void>()
  const second = Promise.withResolvers<void>()
  api.saveBar.leaveConfirmation = vi
    .fn<() => Promise<void>>()
    .mockReturnValueOnce(first.promise)
    .mockReturnValueOnce(second.promise)
  function Editor() {
    const path = usePath(api.saveBar)
    return path === "/"
      ? h(SaveBar, {
          id: "test",
          api,
          dirty: true,
          saving: false,
          onSave: vi.fn<() => void>(),
          onDiscard: vi.fn<() => void>()
        })
      : h("h1", null, path)
  }
  function move(path: string) {
    history.pushState(null, "", path)
    dispatchEvent(new PopStateEvent("popstate"))
  }
  render(h(Editor, {}), root)
  move("/?tab=1")
  expect(api.saveBar.leaveConfirmation).not.toHaveBeenCalled()
  move("/rewards")
  move("/settings")
  first.resolve()
  await first.promise
  expect(api.saveBar.hide).not.toHaveBeenCalled()
  expect(root.textContent).toContain("Discard")
  second.resolve()
  await findByText(root, "/settings")
  expect(api.saveBar.show).toHaveBeenCalledTimes(1)
  expect(api.saveBar.hide).toHaveBeenCalledWith("test")
})

it(saveBarStories.title + " retries and closes after discarding", async () => {
  const canvasElement = Retry.render()
  document.body.append(canvasElement)
  try {
    await expect(Retry.play({ canvasElement })).resolves.toBeUndefined()
  } finally {
    render(null, canvasElement)
    canvasElement.remove()
  }
})

it("locks both buttons during a save without reopening the bar", async () => {
  const api = admin()
  const props = { id: "test", api, dirty: true, onSave: vi.fn<() => void>(), onDiscard: vi.fn<() => void>() }
  render(h(SaveBar, { ...props, saving: false }), root)
  render(h(SaveBar, { ...props, saving: true }), root)
  await waitFor(() => expect(root.querySelectorAll("button:disabled")).toHaveLength(2))
  expect(api.saveBar.show).toHaveBeenCalledTimes(1)
  render(null, root)
  expect(api.saveBar.hide).toHaveBeenCalledTimes(1)
})
