// @vitest-environment happy-dom
import { findByText } from "@testing-library/dom"
import { render } from "preact"
import { describe, expect, it, vi } from "vitest"
import bindings, { BoundShipping } from "../src/trustSignals/Bindings.stories"
import fulfillment, { LocalDelivery } from "../src/trustSignals/Fulfillment.stories"
import meta, { FirstUse, AtCapacity } from "../src/trustSignals/TrustSignalsPage.stories"

describe("Trust signals stories", () => {
  for (const [name, story] of Object.entries({ FirstUse, AtCapacity, BoundShipping, LocalDelivery })) {
    let suite = meta
    if (name === "BoundShipping") {
      suite = bindings
    } else if (name === "LocalDelivery") {
      suite = fulfillment
    }
    it(`${suite.title} renders ${name}`, async () => {
      const canvasElement = story.render()
      document.body.append(canvasElement)
      try {
        await expect(story.play({ canvasElement })).resolves.toBeUndefined()
      } finally {
        render(null, canvasElement)
        canvasElement.remove()
      }
    })
  }
})

it.each([
  { status: 502, message: /Your changes are still here/ },
  { status: 413, message: /The list is too large to save/ }
])("keeps the draft and IDs intact after a $status response", async ({ status, message }) => {
  const root = FirstUse.render()
  document.body.append(root)
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockResolvedValueOnce(Response.json({ error: "save" }, { status }))
    .mockResolvedValueOnce(Response.json({ digest: "saved" }))
  vi.stubGlobal("fetch", fetch)
  try {
    const add = await findByText(root, "Add 2 signals")
    add.click()
    await findByText(root, message)
    add.click()
    await findByText(root, "Signals (2)")
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(fetch.mock.calls[1][1]?.body).toBe(fetch.mock.calls[0][1]?.body)
  } finally {
    vi.unstubAllGlobals()
    render(null, root)
    root.remove()
  }
})
