// @vitest-environment happy-dom
import { within, waitFor, fireEvent } from "@testing-library/dom"
import { h, render } from "preact"
import { expect, it, vi } from "vitest"
import TemplateMeta, { PreviewReplacement } from "../src/emails/MergeTemplatePicker.stories"
import PausingMeta, { Pausing } from "../src/orderMerge/Automation.stories"
import { OrderMergePage, requestShipmentReview } from "../src/orderMerge/OrderMergePage"
import SuggestionsMeta, {
  FirstVisit,
  FirstMerge,
  SetupProgress,
  NeedsAttention,
  Suggestions
} from "../src/orderMerge/OrderMergePage.stories"
import RulesMeta, {
  ResetDraft,
  Rules,
  Verification,
  ReturnAccess,
  LabelRefundSettings,
  StaffAlerts
} from "../src/orderMerge/Settings.stories"
import ExclusionsMeta, {
  LabelApproval,
  Exclusions,
  MergedOrder,
  Pause,
  RuleBreakdown,
  RefundReview,
  TrackingReview
} from "../src/orderMerge/Shipment.stories"
import TagsMeta, { CustomTags } from "../src/orderMerge/TagFields.stories"
import { OrderLinks, OrderText } from "../src/orderMerge/ui"
import VariablesMeta, { Variables } from "../src/orderMerge/ui.stories"
import { exampleApi, exampleStore, exampleShipment } from "./orderMergeFixture"

for (const [name, story] of [
  [SuggestionsMeta.title, Suggestions],
  ["First visit", FirstVisit],
  ["Setup progress", SetupProgress],
  ["Warehouse verification", Verification],
  ["Shipment alert", NeedsAttention],
  ["First automatic merge", FirstMerge],
  [ExclusionsMeta.title, Exclusions],
  ["Merged shipping order", MergedOrder],
  ["Return permissions", ReturnAccess],
  ["Paused packing", Pause],
  ["Rule outcomes", RuleBreakdown],
  ["Tracking conflict after fulfillment", TrackingReview],
  ["Label cost approval", LabelApproval],
  ["Label refund settings", LabelRefundSettings],
  ["Review shipping refund", RefundReview],
  [VariablesMeta.title, Variables],
  [TagsMeta.title, CustomTags],
  ["Staff alerts", StaffAlerts],
  ["Restore and undo defaults", ResetDraft],
  [TemplateMeta.title, PreviewReplacement],
  [PausingMeta.title, Pausing],
  [RulesMeta.title, Rules]
] as const) {
  it("Order Merge " + name, async () => {
    const canvasElement = story.render()
    document.body.append(canvasElement)
    try {
      await story.play({ canvasElement })
      expect(canvasElement.childElementCount).toBeGreaterThan(0)
    } finally {
      render(null, canvasElement)
      canvasElement.remove()
    }
  })
}

it("retries the exact Shopify Orders selection even when neither order is in the open list", async () => {
  const data = exampleStore(Date.now())
  const selected = data.orders.splice(0, 2).reverse()
  const read = vi.fn<() => Promise<typeof data>>().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(data)
  const requests: unknown[] = []
  const handle: typeof fetch = async (_, init) => {
    requests.push(await new Response(init?.body).json())
    return Response.json(selected)
  }
  const canvas = document.createElement("div")
  const page = within(canvas)
  const previous = location.href
  document.body.append(canvas)
  vi.stubGlobal("fetch", handle)
  try {
    window.history.replaceState({}, "", "/order-merge?orders=1048,1041")
    render(h(OrderMergePage, { api: exampleApi, read }), canvas)
    const retry = await page.findByText("Retry")
    retry.click()
    await page.findByText("Continue")
    expect(read).toHaveBeenLastCalledWith(exampleApi, true)
    expect(requests).toEqual([{ action: "lookup", ids: selected.map((o) => o.id) }])
    expect(page.getAllByText("#1048").length).toBeGreaterThan(0)
    expect(page.getAllByText("#1041").length).toBeGreaterThan(0)
    expect(page.queryByText("Create merged order")).toBeNull()
  } finally {
    window.history.replaceState({}, "", previous)
    vi.unstubAllGlobals()
    render(null, canvas)
    canvas.remove()
  }
})

it("counts distinct tracking numbers on completed shipments and keeps refunds separate", async () => {
  const data = exampleStore(Date.now())
  data.shippingSample = null
  const job = exampleShipment(data)
  job.stage = "shipped"
  job.orders = job.orders.map((item) => ({ ...item, sent: "TRACK" }))
  data.shipments = [
    job,
    { ...job, id: "unshipped", stage: "packing" },
    {
      ...job,
      id: "voided",
      alert: "Check the label.",
      orders: job.orders.map((o, i) => (i ? { ...o, refund: 500, refundId: "confirmed" } : o))
    }
  ]
  const canvas = document.createElement("div")
  const page = within(canvas)
  document.body.append(canvas)
  try {
    render(h(OrderMergePage, { api: exampleApi, read: async () => data }), canvas)
    await page.findByText("1 parcel avoided")
    page.getByText("View history").click()
    await page.findByText("Orders shipped")
    expect(page.getByText("Orders shipped").parentElement?.querySelector("strong")?.textContent).toBe("2")
    expect(page.getByText("Parcels avoided").parentElement?.querySelector("strong")?.textContent).toBe("1")
    const refunded = page.getByText("Shipping refunded").parentElement
    expect(refunded?.querySelector("strong")?.textContent).toBe("$5.00")
    expect(refunded?.textContent).toContain("Confirmed on original orders")
    page.getByText("Completed", { selector: "s-button" }).click()
    await waitFor(() => expect(page.queryByText("Resolve")).toBeNull())
    expect(page.getByText("Completed", { selector: "s-badge" })).toBeTruthy()
    page.getByText("Needs attention", { selector: "s-button" }).click()
    await page.findByText("Resolve")
    expect(page.queryByText("Completed", { selector: "s-badge" })).toBeNull()
    expect(page.queryByText("Estimated savings")).toBeNull()
  } finally {
    render(null, canvas)
    canvas.remove()
  }
})

it.each([
  [null, "$5.00"],
  [0, "$0.00"],
  [655, "$6.55"]
] as const)("uses the shipping average or explicit label cost %s for completed parcels", async (labelCost, total) => {
  const data = exampleStore(Date.now())
  data.settings.labelCost = labelCost
  const job = exampleShipment(data)
  job.stage = "shipped"
  job.orders = job.orders.map((item) => ({ ...item, sent: "TRACK" }))
  data.shipments = [job]
  const canvas = document.createElement("div")
  const page = within(canvas)
  document.body.append(canvas)
  try {
    render(h(OrderMergePage, { api: exampleApi, read: async () => data }), canvas)
    await page.findByText("1 parcel avoided for an estimated " + total + " in savings")
    page.getByText("View history").click()
    const title = await page.findByText("Estimated savings")
    expect(title.parentElement?.querySelector("strong")?.textContent).toBe(total)
    expect(title.parentElement?.textContent).toContain(
      labelCost === null ? "average shipping charge" : "per label from Settings"
    )
  } finally {
    render(null, canvas)
    canvas.remove()
  }
})

it("recalculates the average on order refresh and keeps manual estimates fixed", async () => {
  const data = exampleStore(Date.now())
  delete data.shippingSample
  const job = exampleShipment(data)
  job.stage = "shipped"
  job.orders = job.orders.map((o) => ({ ...o, sent: "TRACK" }))
  data.shipments = [job]
  const canvas = document.createElement("div")
  document.body.append(canvas)
  const page = within(canvas)
  let average = 600
  const sample = vi.fn<typeof fetch>(async () => Response.json({ count: 200, average }))
  vi.stubGlobal("fetch", sample)
  try {
    render(h(OrderMergePage, { api: exampleApi, read: async () => ({ ...data, orders: [...data.orders] }) }), canvas)
    await page.findByText(/estimated \$6\.00 in savings/)
    average = 725
    page.getByText("Refresh").click()
    await page.findByText(/estimated \$7\.25 in savings/)
    data.settings = { ...data.settings, labelCost: 899 }
    page.getByText("Refresh").click()
    await page.findByText(/estimated \$8\.99 in savings/)
    await waitFor(() => expect(sample).toHaveBeenCalledTimes(3))
  } finally {
    render(null, canvas)
    vi.unstubAllGlobals()
    canvas.remove()
  }
})

it("opens the reporting check from the setup checklist and keeps unverified groups reviewable", async () => {
  const canvasElement = SetupProgress.render()
  document.body.append(canvasElement)
  try {
    const page = within(canvasElement)
    const steps = await page.findByRole("list")
    expect(page.getAllByText("Review").length).toBeGreaterThan(1)
    within(steps).getByText("Review").click()
    await page.findByText("Reporting checked")
  } finally {
    render(null, canvasElement)
    canvasElement.remove()
  }
})

it("shows the changed order after stale approval and requires a new packing confirmation", async () => {
  const data = exampleStore(Date.now())
  const canvas = document.createElement("div")
  const page = within(canvas)
  const handler: typeof fetch = async (_, init) => {
    const input = await new Response(init?.body).json()
    if (input.action === "create") {
      return Response.json({ error: "stale" }, { status: 409 })
    }
    return Response.json(data.orders.slice(0, 2).map((o, i) => (i ? { ...o, shipping: 755, updated: "2" } : o)))
  }
  vi.stubGlobal("fetch", handler)
  document.body.append(canvas)
  try {
    render(h(OrderMergePage, { api: exampleApi, read: async () => ({ ...data, now: Date.now() }) }), canvas)
    const [review] = await page.findAllByText("Review")
    review?.click()
    const next = await page.findByText("Continue")
    const approval = canvas.querySelector("s-checkbox")
    if (!approval) {
      throw new Error("Missing confirmation")
    }
    fireEvent.change(approval, { target: { checked: true } })
    await waitFor(() => expect(next.hasAttribute("disabled")).toBe(false))
    next.click()
    const create = await page.findByText("Create merged order")
    create.click()
    await page.findByText(/Changed fields include shipping charge/)
    expect(page.getByText("Continue").hasAttribute("disabled")).toBe(true)
    expect(page.queryByText("Create merged order")).toBeNull()
  } finally {
    vi.unstubAllGlobals()
    render(null, canvas)
    canvas.remove()
  }
})

it("offers a review immediately after the first merged order is created and respects a permanent opt-out", async () => {
  const data = exampleStore(Date.now())
  const shipment = exampleShipment(data)
  const canvas = document.createElement("div")
  const page = within(canvas)
  const actions: string[] = []
  const handle: typeof fetch = async (_, init) => {
    const input: { action: string } = await new Response(init?.body).json()
    actions.push(input.action)
    if (input.action === "create") {
      data.shipments = [shipment]
      return Response.json(shipment)
    }
    if (input.action === "details") {
      return Response.json(data.orders.slice(0, 2))
    }
    if (input.action === "reviewed") {
      data.reviewed = true
      return Response.json({ ok: true })
    }
    throw new Error(input.action)
  }
  vi.stubGlobal("fetch", handle)
  document.body.append(canvas)
  try {
    const open = () => render(h(OrderMergePage, { api: exampleApi, read: async () => data }), canvas)
    open()
    const [review] = await page.findAllByText("Review")
    review?.click()
    const next = await page.findByText("Continue")
    const approval = canvas.querySelector("s-checkbox")
    if (!approval) {
      throw new Error("Missing packing confirmation")
    }
    fireEvent.change(approval, { target: { checked: true } })
    await waitFor(() => expect(next.hasAttribute("disabled")).toBe(false))
    next.click()
    const create = await page.findByText("Create merged order")
    expect(page.queryByText("Leave a review")).toBeNull()
    create.click()
    await page.findByText("Leave a review")
    expect(page.getByText("Open merged order")).toBeTruthy()
    page.getByText("Don’t ask again").click()
    await waitFor(() => expect(data.reviewed).toBe(true))
    expect(actions).toEqual(["create", "details", "reviewed"])
    render(null, canvas)
    open()
    await page.findByText("Suggested shipments")
    expect(page.queryByText("Leave a review")).toBeNull()
  } finally {
    vi.unstubAllGlobals()
    render(null, canvas)
    canvas.remove()
  }
})

it("excludes incomplete, failed and reversed merges and defers until another successful merge", async () => {
  const data = exampleStore(Date.now())
  const job = exampleShipment(data)
  const canvas = document.createElement("div")
  const page = within(canvas)
  document.body.append(canvas)
  const open = async () => {
    render(null, canvas)
    render(h(OrderMergePage, { api: exampleApi, read: async () => data }), canvas)
    await page.findByText("Suggested shipments")
  }
  try {
    data.shipments = [
      { ...job, stage: "reserving" },
      { ...job, stage: "repair" },
      { ...job, stage: "undone" },
      { ...job, shippingOrder: undefined },
      { ...job, delivery: "failed" }
    ]
    await open()
    expect(page.queryByText("Leave a review")).toBeNull()
    data.shipments = [job]
    await open()
    page.getByText("Maybe later").click()
    await waitFor(() => expect(page.queryByText("Leave a review")).toBeNull())
    data.shipments = [{ ...job, stage: "shipped", updated: job.updated + 1000 }]
    await open()
    expect(page.queryByText("Leave a review")).toBeNull()
    data.shipments.push({ ...job, id: "om-new", created: job.created + 1 })
    await open()
    expect(page.getByText("Leave a review")).toBeTruthy()
  } finally {
    localStorage.removeItem("merchant-kit:order-merge:review-later:" + job.id)
    render(null, canvas)
    canvas.remove()
  }
})

it("links known order numbers to their Shopify IDs in lists and messages", () => {
  const canvas = document.createElement("div")
  const orders = [
    { name: "#10", id: "gid://shopify/Order/778811223344" },
    { name: "#101", id: "gid://shopify/Order/668811223344" }
  ]
  const links = () =>
    Array.from(canvas.querySelectorAll("s-link"), (link) => [link.textContent, link.getAttribute("href")])
  const first = ["#10", "shopify:admin/orders/778811223344"]
  const second = ["#101", "shopify:admin/orders/668811223344"]
  render(h(OrderLinks, { orders }), canvas)
  expect(links()).toEqual([first, second])
  const text = "Review #101, #10 and #101. Ignore #1010 and #10ABC."
  render(h(OrderText, { orders, text }), canvas)
  expect(canvas.textContent).toBe(text)
  expect(links()).toEqual([second, first, second])
  render(null, canvas)
})
it("allows a future review request when Shopify suppresses a prompt and isolates failures from dispatch", async () => {
  let shown = 0
  const record = async () => {
    shown++
  }
  await requestShipmentReview(
    async () => ({ success: false, code: "recently-installed", message: "Too early" }),
    record
  )
  await requestShipmentReview(async () => {
    throw new Error("Unavailable")
  }, record)
  expect(shown).toBe(0)
  await requestShipmentReview(
    async () => ({ success: true, code: "success", message: "Review modal shown successfully" }),
    record
  )
  expect(shown).toBe(1)
  await requestShipmentReview(
    async () => ({ success: true, code: "success", message: "Review modal shown successfully" }),
    async () => {
      throw new Error("Offline")
    }
  )
})
