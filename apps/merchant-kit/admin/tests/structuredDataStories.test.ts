// @vitest-environment happy-dom
import { findByText, findAllByText, waitFor } from "@testing-library/dom"
import { render } from "preact"
import { afterEach, it, vi, expect } from "vitest"
import accordion, { PublicInformation } from "../src/structured-data/Accordion.stories"
import contactStories, { SupportAndVisits } from "../src/structured-data/ContactSection.stories"
import coverage, { Inspect } from "../src/structured-data/CoverageSection.stories"
import embedStories, { ProtectedStore, ReadyToPublish } from "../src/structured-data/EmbedCard.stories"
import { googleExample } from "../src/structured-data/googleExamples"
import googlePanel, { Connected } from "../src/structured-data/GooglePanel.stories"
import googleSetup, { Accounts, Blocked } from "../src/structured-data/GoogleSetup.stories"
import { issueThemeFiles, markedLines, scriptLines } from "../src/structured-data/issues/IssueDialogs"
import issues, { LongList } from "../src/structured-data/issues/IssuesPage.stories"
import merchantProducts, { Products } from "../src/structured-data/MerchantProducts.stories"
import productFeed, { Compare } from "../src/structured-data/ProductFeedPanel.stories"
import returnsStories, { NewPolicy } from "../src/structured-data/ReturnsSection.stories"
import searchPages, { Inspections } from "../src/structured-data/SearchPages.stories"
import shippingStories, {
  EmptyProfile,
  MissingLocations,
  ProductProfiles
} from "../src/structured-data/ShippingSection.stories"
import sourceReview, { Prices } from "../src/structured-data/SourceReview.stories"
import { structuredEmbedEnabled } from "../src/structured-data/structuredDataApi"
import overview, { FirstUse, openEditorSection } from "../src/structured-data/StructuredDataPage.stories"

class StoryModal extends HTMLElement {
  showOverlay() {
    this.hidden = false
  }
  hideOverlay() {
    this.hidden = true
  }
}
customElements.define("s-modal", StoryModal)
afterEach(() => vi.unstubAllGlobals())

for (const [{ title }, story] of [
  [googlePanel, Connected],
  [googleSetup, Blocked],
  [merchantProducts, Products],
  [searchPages, Inspections],
  [sourceReview, Prices]
] as const) {
  it(title + " plays the Google comparison", async () => {
    const { overview, row } = googleExample()
    vi.stubGlobal("fetch", async (input: string) =>
      Response.json(input.includes("/listings?") ? { rows: [row], total: 1, updatedAt: Date.now() } : overview)
    )
    const canvasElement = story.render()
    try {
      await story.play({ canvasElement })
      expect(canvasElement.textContent).not.toContain("structuredData.google.")
    } finally {
      render(null, canvasElement)
    }
  })
}

it(googleSetup.title + " chooses an eligible account before opening market settings", async () => {
  vi.stubGlobal("fetch", async (input: string) =>
    Response.json(
      input.endsWith("/begin")
        ? { session: "example" }
        : {
            status: "ready",
            service: "merchant",
            accounts: [
              { id: "1", name: "Sample store", homepage: "store.example", matches: true },
              { id: "2", name: "Outlet", homepage: "outlet.example", matches: false }
            ]
          }
    )
  )
  const canvasElement = Accounts.render()
  try {
    await Accounts.play({ canvasElement })
    expect(canvasElement.textContent).toContain("Sample store (1)")
  } finally {
    render(null, canvasElement)
  }
})

it("plays " + accordion.title, async () => {
  const canvasElement = PublicInformation.render()
  try {
    await PublicInformation.play({ canvasElement })
    expect(canvasElement.querySelector("details")?.open).toBe(false)
    expect(canvasElement.querySelector('summary s-icon[type="chevron-down"]')).not.toBeNull()
  } finally {
    render(null, canvasElement)
  }
})

it("plays " + productFeed.title, async () => {
  const root = Compare.render()
  try {
    await Compare.play({ canvasElement: root })
    expect(root.querySelector("s-drop-zone")?.getAttribute("accept")).toBe(".tsv,.txt")
  } finally {
    render(null, root)
  }
})

it("compares only the latest file in memory without uploading a feed", async () => {
  const url = "https://shop.example/products/shirt"
  const feed = { url, offers: [{ variant: "42", price: "12", currency: "USD", availability: "InStock" }] }
  const request = vi.fn<() => Promise<Response>>(async () =>
    Response.json({ path: "/products/shirt", entities: [], notices: [], incomplete: false, feed })
  )
  vi.stubGlobal("fetch", request)
  const root = Inspect.render()
  document.body.append(root)
  try {
    ;(await findByText(root, "Compare a product feed")).click()
    const input = root.querySelector("s-drop-zone")
    if (!input) {
      throw new Error("Missing feed input")
    }
    const choose = (text: () => Promise<string>, size = 100, name = "feed.tsv") => {
      Object.defineProperty(input, "files", { configurable: true, value: [{ name, text, size }] })
      input.dispatchEvent(new Event("input", { bubbles: true }))
    }
    const deferred = Promise.withResolvers<string>()
    const file = "id\tlink\tprice\tavailability\nblue\t" + url + "?variant=42\t12.00 USD\tin_stock"
    choose(() => deferred.promise)
    choose(async () => file)
    await findByText(root, "Compared values match")
    deferred.resolve("invalid")
    await deferred.promise
    await Promise.resolve()
    expect(root.textContent).toContain("Compared values match")
    const read = vi.fn<() => Promise<string>>(async () => file)
    choose(read, 5_000_001)
    await waitFor(() => expect(input.getAttribute("error")).toContain("5 MB"))
    expect(root.textContent).not.toContain("Compared values match")
    choose(read, 10, "invalid.csv")
    await waitFor(() => expect(input.getAttribute("error")).toContain(".tsv"))
    expect(read).not.toHaveBeenCalled()
    choose(async () => {
      throw new Error("private file path")
    })
    await waitFor(() => expect(input.getAttribute("error")).toContain("couldn’t read"))
    choose(async () => "malformed")
    await waitFor(() => expect(input.getAttribute("error")).toContain("required columns"))
    choose(async () => file.replace("12.00", "13.00"), 100, "new.txt")
    await findByText(root, "Differences in price")
    await findByText(root, "new.txt")
    ;(await findByText(root, "Remove file")).click()
    await waitFor(() => expect(root.textContent).not.toContain("new.txt"))
    expect(root.textContent).not.toContain("Differences in price")
    const pending = Promise.withResolvers<string>()
    choose(() => pending.promise)
    ;(await findByText(root, "Remove file")).click()
    pending.resolve(file)
    await pending.promise
    await Promise.resolve()
    expect(root.textContent).not.toContain("Compared values match")
    expect(request).toHaveBeenCalledTimes(1)
  } finally {
    render(null, root)
    root.remove()
  }
})

it(coverage.title + " asks for a browser comparison only on submit", async () => {
  const calls: unknown[] = []
  vi.stubGlobal("fetch", async (_path: string, options: RequestInit) => {
    const input = JSON.parse(String(options.body))
    calls.push(input)
    const fields = [
      { property: "image", values: [], status: input.render ? "filled" : "missing", scripts: [], overlap: false }
    ]
    return Response.json({
      path: "/",
      entities: [{ types: ["Product"], id: "", fields }],
      notices: [],
      comparisons: [
        [
          { script: 1, property: "price", value: "8", currency: "USD" },
          { script: 2, property: "price", value: "10", currency: "USD" }
        ]
      ],
      incomplete: false,
      rendered: input.render || undefined
    })
  })
  const root = Inspect.render()
  try {
    await findByText(root, "Missing", { selector: "s-badge" })
    expect((await findByText(root, "Review price sources")).parentElement?.textContent).toMatch(/8\.00.*10\.00/)
    expect(root.textContent).not.toContain("Script 1")
    root.querySelector("form")?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }))
    await findByText(root, "Filled by Structured Data", { selector: "s-badge" })
    expect(calls).toEqual([
      { path: "/", render: false },
      { path: "/", render: true }
    ])
  } finally {
    render(null, root)
  }
})

it(coverage.title + " paginates and resets the range on filtering", async () => {
  const fields = Array.from({ length: 31 }, (_, i) => ({
    property: "field" + i,
    values: ["value" + i],
    scripts: [1],
    status: "provided",
    overlap: false
  }))
  vi.stubGlobal("fetch", async () =>
    Response.json({ path: "/", entities: [{ types: ["Product"], fields, id: "" }], notices: [], incomplete: false })
  )
  const root = Inspect.render()
  try {
    await Inspect.play({ canvasElement: root })
    for (let i = 0; i < 3; i++) {
      ;(await findByText(root, "Next")).click()
      await findByText(root, "field" + 8 * (i + 1))
    }
    await findByText(root, "field30")
    const filter = root.querySelector('s-text-field[label="Filter by type, property or value"]')
    if (!filter) {
      throw new Error("Missing coverage filter")
    }
    Object.assign(filter, { value: "value12" })
    filter.dispatchEvent(new Event("input", { bubbles: true }))
    await findByText(root, "field12")
    expect(root.textContent).not.toContain("field30")
  } finally {
    render(null, root)
  }
})

it("keeps both values visible and marks both occurrences of a repeated key", () => {
  const body = '{\n"price": 29,\n"price": 39\n}'
  const lines = scriptLines(body)
  expect(lines.join("\n")).toBe(body)
  expect([...markedLines({ rule: "duplicate-key" }, body, lines, "price")]).toEqual([2, 3])
})
const pages = Array.from({ length: 251 }, (_, i) => ({
  pageId: i + 1,
  findingId: i + 1,
  kind: "product",
  title: `Socks ${i + 1}`,
  path: `/products/socks-${i + 1}`,
  resourceId: `gid://shopify/Product/${i + 1}`,
  sources: []
}))
const report = {
  issues: [
    {
      rule: "no-barcode",
      key: "theme",
      severity: "warning",
      firstFoundAt: Date.now(),
      sources: [{ kind: "theme" }],
      files: [],
      pages
    }
  ],
  origin: "https://example.com",
  pageCount: 251,
  coverage: {
    oldest: Date.now(),
    outstanding: 0,
    complete: true,
    skipped: 1,
    unknown: 1,
    templates: [{ name: "product.alt", count: 250 }]
  },
  pagesByKind: { product: 251 },
  timeZone: "UTC",
  summary: { checked: 251, clean: 0, errors: { pages: 0, issues: 0 }, warnings: { pages: 251, issues: 1 } },
  nextCheckAt: Date.now(),
  chart: { daysWithResults: 1 },
  searchConsole: { status: "off" },
  settings: { alerts: false, frequency: "weekly", hasPassword: true, canManage: true },
  fixed: [],
  ignored: []
}
for (const [title, story] of [
  [overview.title, FirstUse],
  [issues.title, LongList]
] as const) {
  it(`plays ${title}`, async () => {
    vi.stubGlobal("fetch", async (path: string) => {
      if (path.includes("issues?")) {
        return Response.json(report)
      }
      return initialResponse(path)
    })
    const canvasElement = story.render()
    document.body.append(canvasElement)
    try {
      await story.play({ canvasElement })
      expect(canvasElement.textContent).not.toContain("structuredData.google.")
      const columns = canvasElement.querySelector(".sd-columns")
      expect(columns?.children.length).toBe(2)
      expect(canvasElement.querySelector(".sd-header h1")?.textContent).toMatch(/Structured data/)
      expect(columns?.querySelector("section.sd-card h2")).not.toBeNull()
      const icons = canvasElement.querySelectorAll("s-icon[type]")
      expect(icons.length).toBeGreaterThan(0)
      expect(canvasElement.querySelectorAll('s-icon[type="alert-circle"][tone="critical"]').length).toBe(
        story === LongList ? 1 : 0
      )
      expect(canvasElement.querySelector(".sd-summary h3 s-icon")?.getAttribute("type")).toBe(
        story === FirstUse ? "store" : undefined
      )
      const selected = canvasElement.querySelector('s-button[aria-pressed="true"]')
      expect(selected?.textContent?.trim()).toBe(story === FirstUse ? "Returns" : undefined)
      const iconButtons = Array.from(canvasElement.querySelectorAll("s-button, s-press-button")).filter(
        (button) => button.hasAttribute("icon") && !button.textContent?.trim()
      )
      expect(iconButtons.every((button) => button.getAttribute("accessibilityLabel")?.trim())).toBe(true)
      const scopedLink = canvasElement.querySelector('s-button[href*="variants.barcode"]')?.getAttribute("href")
      expect(scopedLink?.split("ids=")[1]).toBe(story === LongList ? "11,12,13,14,15,16,17,18,19,20" : undefined)
    } finally {
      render(null, canvasElement)
      canvasElement.remove()
    }
  })
}

it.each([{ status: "off" }, { status: "lost", lostAt: Date.now() }, { status: "missing", host: "example.com" }])(
  "keeps Search Console actions in the header for $status",
  async (searchConsole) => {
    vi.stubGlobal("fetch", async () => Response.json({ ...report, searchConsole }))
    const root = LongList.render()
    document.body.append(root)
    try {
      await findAllByText(root, "Google Search Console", { selector: "h2" })
      const disconnect = root.querySelector(".sd-card-header #search-console-menu s-button[tone=critical]")
      expect(disconnect?.textContent).toBe(searchConsole.status === "off" ? undefined : "Disconnect")
      expect(root.textContent).not.toContain("Read-only access")
    } finally {
      render(null, root)
      root.remove()
    }
  }
)

it("opens only the selected property’s inspection for a fixed issue and labels the fallback accurately", async () => {
  const { search } = googleExample()
  const property = "https://search.google.com/search-console?resource_id=" + encodeURIComponent(search.siteUrl)
  const link = property.replace("console?", "console/inspect?") + "&id=fixed"
  const fixed = [{ rule: "no-brand", key: "theme", foundAt: Date.now(), fixedAt: Date.now(), pages: pages.slice(0, 2) }]
  vi.stubGlobal("fetch", async () =>
    Response.json({
      ...report,
      fixed,
      searchConsole: { ...search, inspectionLinks: { 1: link, 2: link.replace("contosocamp", "other") } }
    })
  )
  const root = LongList.render()
  document.body.append(root)
  try {
    ;(await findByText(root, "Fixed in the last 30 days")).click()
    await waitFor(() => expect(root.querySelector('s-button[icon="chevron-down"]')).toBeTruthy())
    root.querySelector<HTMLElement>('s-button[icon="chevron-down"]')?.click()
    const direct = await findByText(root, "Open URL Inspection")
    expect(direct.getAttribute("href")).toBe(link)
    expect(
      [...root.querySelectorAll("s-link")].some(
        (item) => item.textContent === "Open Search Console" && item.getAttribute("href") === property
      )
    ).toBe(true)
    expect(root.innerHTML).not.toContain("other.myshopify.com")
  } finally {
    render(null, root)
    root.remove()
  }
})

it("keeps alerts editable after a rejected change and subsequent retries", async () => {
  let alerts = false
  let attempts = 0
  let reads = 0
  vi.stubGlobal("fetch", async (path: string) => {
    if (path.endsWith("/settings")) {
      attempts++
      if (attempts === 1) {
        return Response.json({ error: "unavailable" }, { status: 503 })
      }
      alerts = !alerts
      return new Response(null, { status: 204 })
    }
    reads++
    return Response.json({ ...report, settings: { ...report.settings, alerts } })
  })
  const root = LongList.render()
  document.body.append(root)
  try {
    await findAllByText(root, "Review pages", { selector: "s-button" })
    const toggle = root.querySelector("s-checkbox")
    if (!toggle) {
      throw new Error("No alert control")
    }
    expect(toggle.getAttribute("label")).toBe("Email me a summary of open issues")
    toggle.tabIndex = 0
    toggle.focus()
    for (const [index, value] of [true, true, false].entries()) {
      toggle.checked = value
      toggle.dispatchEvent(new Event("change", { bubbles: true }))
      await waitFor(() => {
        expect(attempts).toBe(index + 1)
        expect(reads).toBe(index + 2)
        expect(toggle.hasAttribute("disabled")).toBe(false)
        expect(toggle.disabled).toBeFalsy()
        expect(alerts).toBe(index === 1)
        expect(document.activeElement).toBe(toggle)
      })
    }
  } finally {
    render(null, root)
    root.remove()
  }
})

it.each([12, 999])("only opens a matching finding from an email link (%i)", async (id) => {
  vi.stubGlobal("fetch", async () => Response.json(report))
  const previous = location.href
  history.replaceState(null, "", "/structured-data/issues?finding=" + id)
  const root = LongList.render()
  document.body.append(root)
  try {
    await waitFor(() => expect(root.querySelector("h4")).not.toBeNull())
    const matches = id === 12
    await waitFor(() => expect(document.activeElement === root.querySelector("h4")).toBe(matches))
    expect(root.textContent?.includes("Socks 12")).toBe(matches)
    expect(root.textContent).not.toContain("/products/socks-10")
  } finally {
    render(null, root)
    root.remove()
    history.replaceState(null, "", previous)
  }
})

it("opens report settings once and restores the saved frequency on a failed update", async () => {
  const changes: unknown[] = []
  let frequency = "weekly"
  vi.stubGlobal("fetch", async (path: string, options: RequestInit) => {
    if (path.endsWith("/settings")) {
      changes.push(JSON.parse(String(options.body)))
      if (changes.length === 1) {
        return Response.json({ error: "unavailable" }, { status: 503 })
      }
      frequency = "monthly"
      return new Response(null, { status: 204 })
    }
    return Response.json({ ...report, settings: { ...report.settings, alerts: true, frequency } })
  })
  const previous = location.href
  history.replaceState(null, "", "/structured-data/issues?section=email-reports")
  const root = LongList.render()
  document.body.append(root)
  try {
    const heading = await findByText(root, "Email reports", { selector: "h2" })
    await waitFor(() => expect(document.activeElement).toBe(heading))
    const field = root.querySelector('s-select[label="Frequency"]')
    if (!(field instanceof HTMLElement)) {
      throw new Error("Missing frequency")
    }
    field.tabIndex = 0
    field.focus()
    for (const choice of ["daily", "monthly"]) {
      Object.assign(field, { value: choice })
      field.dispatchEvent(new Event("change", { bubbles: true }))
      await waitFor(() => {
        expect(changes.at(-1)).toEqual({ frequency: choice })
        expect(field).toHaveProperty("value", frequency)
        expect(document.activeElement).toBe(field)
      })
    }
    expect(changes).toEqual([{ frequency: "daily" }, { frequency: "monthly" }])
  } finally {
    render(null, root)
    root.remove()
    history.replaceState(null, "", previous)
  }
})

it.each([
  ["failed", "Structured Data couldn't finish the check"],
  ["timeout", "The storefront check timed out"],
  ["busy", "Shopify was busy during the check"],
  ["unreachable", "Structured Data couldn't reach your storefront"]
])("explains a %s check without counting it as a completed scan", async (status, heading) => {
  const resultsFrom = Date.now() - 3600000
  vi.stubGlobal("fetch", async () =>
    Response.json({
      ...report,
      resultsFrom,
      latest: { status, done: 0, planned: 0, finishedAt: Date.now(), unreachable: 0 }
    })
  )
  const root = LongList.render()
  document.body.append(root)
  try {
    await findAllByText(root, "Google Search Console", { selector: "h2" })
    const notice = root.querySelector("s-banner[tone=warning]")
    expect(notice?.getAttribute("heading")).toBe(heading)
    expect(notice?.textContent).toContain("Results were last updated")
    expect(root.textContent).not.toContain("Checked 0")
  } finally {
    render(null, root)
    root.remove()
  }
})

it("waits for the page list before reporting a total or an estimate", async () => {
  vi.stubGlobal("fetch", async () =>
    Response.json({
      ...report,
      latest: { status: "interrupted" },
      running: { id: 1, planned: 0, done: 0, status: "running" }
    })
  )
  const root = LongList.render()
  document.body.append(root)
  try {
    await findAllByText(root, "Preparing the page list. You can leave this page while the check runs.")
    expect(root.querySelector("s-banner[tone=warning]")).toBeNull()
    expect(root.querySelector("s-progress")).toBeNull()
    expect(root.textContent).not.toContain("0 of 0")
  } finally {
    render(null, root)
    root.remove()
  }
})

it("reads only the selected named theme preset and leaves missing settings unverified", () => {
  const type = "shopify://apps/merchant-kit/blocks/structured-data/id"
  const presets = {
    Active: { blocks: { embed: { type } } },
    Disabled: { blocks: { embed: { type, disabled: true } } }
  }
  const check = (current: string) => structuredEmbedEnabled(JSON.stringify({ current, presets }))
  expect(check("Active")).toBe(true)
  expect(check("Disabled")).toBe(false)
  expect(check("Removed")).toBeUndefined()
  expect(check("constructor")).toBeUndefined()
})

it("checks the published Merchant Kit setting independently of the rendered script", () => {
  const setting = (app: string, disabled: boolean) =>
    JSON.stringify({
      current: { blocks: { a: { type: "shopify://apps/" + app + "/blocks/structured-data/id", disabled } } }
    })
  expect(structuredEmbedEnabled(setting("another", false))).toBe(false)
  expect(structuredEmbedEnabled(setting("merchant-kit", true))).toBe(false)
  expect(structuredEmbedEnabled(setting("merchant-kit", false))).toBe(true)
  expect(structuredEmbedEnabled("invalid")).toBeUndefined()
})

it("reads at most 50 filenames in View code and rejects mixed theme revisions", async () => {
  const names = Array.from({ length: 105 }, (_, i) => "snippets/item-" + i + ".liquid")
  const sizes: number[] = []
  let change = false
  const query: Parameters<typeof issueThemeFiles>[0] = async (_, options) => {
    const files = options?.variables?.filenames
    if (!Array.isArray(files)) {
      throw new Error("Expected filenames")
    }
    sizes.push(files.length)
    return Response.json({
      data: {
        themes: {
          nodes: [
            {
              id: "gid://shopify/OnlineStoreTheme/42",
              role: "MAIN",
              processing: false,
              processingFailed: false,
              name: "Example",
              updatedAt: change && sizes.length > 1 ? "updated" : "original",
              files: {
                nodes: files.map((filename) => ({ filename, body: { content: "test" } })),
                pageInfo: { hasNextPage: false, endCursor: null }
              }
            }
          ]
        }
      }
    }).json()
  }
  const result = await issueThemeFiles(query, names, "42")
  expect(sizes).toEqual([50, 50, 5])
  expect(result.size).toBe(105)
  sizes.length = 0
  change = true
  await expect(issueThemeFiles(query, names, "42")).rejects.toThrow(/changed/)
  expect(sizes).toEqual([50, 50])
  await expect(issueThemeFiles(query, names, "41")).rejects.toThrow(/changed/)
})

it.each([
  [401, 2],
  [403, 1],
  [503, 1]
])("offers session recovery after %i without claiming that Themes access is missing", async (status, attempts) => {
  let reads = 0
  vi.stubGlobal("fetch", async () => {
    reads++
    return reads <= attempts ? Response.json({ error: "authorization" }, { status }) : Response.json(report)
  })
  const root = LongList.render()
  document.body.append(root)
  try {
    const retry = await findByText(root, "Try again", { selector: "s-button" })
    expect(reads).toBe(attempts)
    expect(root.textContent).not.toContain("access to Themes")
    expect(root.textContent).not.toContain("Review pages")
    retry.click()
    await findAllByText(root, "Review pages")
    expect(reads).toBe(attempts + 1)
  } finally {
    render(null, root)
    root.remove()
  }
})

it.each(["staff", "denied"])("keeps owner actions out of the %s view", async (role) => {
  vi.stubGlobal("fetch", async () =>
    role === "staff"
      ? Response.json({ ...report, settings: { ...report.settings, canManage: false } })
      : Response.json({ error: "permission" }, { status: 403 })
  )
  const root = LongList.render()
  document.body.append(root)
  try {
    await findAllByText(
      root,
      role === "staff"
        ? "Only the store owner can change email reports."
        : "Ask the store owner for access to Themes to view issues and check storefront pages."
    )
    expect(root.textContent).not.toContain("Change email")
    expect(root.textContent).not.toContain("Connect Search Console")
    expect(root.querySelector("s-button[icon='refresh']") !== null).toBe(role === "staff")
  } finally {
    render(null, root)
    root.remove()
  }
})

const initialResponse = (path: string) =>
  Response.json(path.endsWith("summary") ? { checkedAt: null, running: true } : { status: "password" })

for (const [meta, story] of [
  [returnsStories, NewPolicy],
  [shippingStories, EmptyProfile],
  [shippingStories, ProductProfiles],
  [shippingStories, MissingLocations],
  [contactStories, SupportAndVisits],
  [embedStories, ProtectedStore]
] as const) {
  it("plays " + meta.title, async () => {
    vi.stubGlobal("fetch", async (path: string) => initialResponse(path))
    const canvasElement = story.render()
    document.body.append(canvasElement)
    try {
      await story.play({ canvasElement })
      expect(canvasElement.textContent).not.toContain("structuredData.google.")
      expect(canvasElement.querySelectorAll('s-button[aria-pressed="true"]')).toHaveLength(1)
    } finally {
      render(null, canvasElement)
      canvasElement.remove()
    }
  })
}

it("returns to the first invalid editor across sections without sending the draft", async () => {
  const writes = vi.fn<() => void>()
  vi.stubGlobal("fetch", async (path: string) => {
    if (path.endsWith("/facts")) {
      writes()
    }
    return initialResponse(path)
  })
  const root = FirstUse.render()
  document.body.append(root)
  try {
    await openEditorSection(root, "Returns")
    const add = await findByText(root, "Add return policy")
    add.click()
    await findByText(root, "Remove return policy")
    await openEditorSection(root, "Shipping")
    await findByText(root, "Add closure", { selector: "s-button[commandFor]" })
    const save = await findByText(root, "Save", { selector: "ui-save-bar button" })
    save.click()
    await findByText(root, "Choose at least one country.", { selector: "s-text" })
    expect(root.querySelector('s-button[aria-pressed="true"]')?.textContent).toBe("Returns")
    expect(writes).not.toHaveBeenCalled()
  } finally {
    render(null, root)
    root.remove()
  }
})

it("retains the shipping draft after a lost save and retries the same changes without publishing", async () => {
  const writes: string[] = []
  vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
    if (!path.endsWith("/facts")) {
      return initialResponse(path)
    }
    const body = String(init?.body)
    writes.push(body)
    if (writes.length === 1) {
      throw new Error("Lost connection")
    }
    return Response.json(JSON.parse(body).entered)
  })
  const root = FirstUse.render()
  document.body.append(root)
  try {
    await openEditorSection(root, "Shipping")
    await findByText(root, "Add closure", { selector: "s-button[commandFor]" })
    const cutoff = root.querySelector('s-select[label="Order cutoff"]')
    if (!cutoff) {
      throw new Error("Missing order cutoff")
    }
    Object.assign(cutoff, { value: "13:00" })
    cutoff.dispatchEvent(new Event("change", { bubbles: true }))
    const save = await findByText(root, "Save", { selector: "ui-save-bar button" })
    save.click()
    const retry = await findByText(root, "Try again", { selector: "s-banner s-button" })
    expect(writes).toHaveLength(1)
    const payload = JSON.parse(writes[0] ?? "{}")
    expect(payload.entered.shipping.cutoff).toBe("13:00")
    expect(payload).not.toHaveProperty("review")
    await openEditorSection(root, "Contact and hours")
    await findByText(root, "Customer support", { selector: "h2" })
    await openEditorSection(root, "Shipping")
    await findByText(root, "Add closure", { selector: "s-button[commandFor]" })
    expect(root.querySelector('s-select[label="Order cutoff"]')?.getAttribute("value")).toBe("13:00")
    retry.click()
    await waitFor(() => expect(writes).toHaveLength(2))
    expect(writes[1]).toBe(writes[0])
    await waitFor(() => expect(root.querySelector('s-button[href="/structured-data/issues"]')).not.toBeNull())
  } finally {
    render(null, root)
    root.remove()
  }
})

it("plays the active embed before first publication without approving automatically", async () => {
  vi.stubGlobal("fetch", async (path: string) =>
    path.includes("storefront-check")
      ? Response.json({ status: "checked", active: true, origin: "https://example.com", home: null, product: null })
      : initialResponse(path)
  )
  const canvasElement = ReadyToPublish.render()
  document.body.append(canvasElement)
  try {
    await ReadyToPublish.play({ canvasElement })
    expect(canvasElement.querySelector("s-checkbox[checked]")).toBeNull()
  } finally {
    render(null, canvasElement)
    canvasElement.remove()
  }
})
