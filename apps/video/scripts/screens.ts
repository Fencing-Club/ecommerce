// Photographs the pages the film shows: the app's own, from its stories, and the store's page and Amazon listing in
// scripts/pages. Run Copacker's Storybook first, then:
//
//   node scripts/screens.ts http://localhost:<port> [name…]
//
// Each picture goes to public/screens, and where its parts are goes to src/screens.json. The stories tell their own
// tale, so their fixtures are rewritten on the way to the browser to tell the film's: its brand, its two products, and
// its numbers, which the pages then add up themselves.
import { readFile, writeFile } from "node:fs/promises"
import { createServer } from "node:http"
import { chromium, type Locator, type Page } from "playwright"

const storybook = process.argv[2]
const wanted = process.argv.slice(3)
if (!storybook) {
  throw new Error("Say where Storybook is: node scripts/screens.ts http://localhost:<port>")
}
const view = { width: 1120, height: 700 }
const scale = 3

// ------------------------------------------------------------------------------------------------------ The film's data

const names: readonly [string, string][] = [
  ["Harbor Goods", "Ridgeline Goods"],
  ["Lotus Manufacturing", "Shenzhen Metalworks"],
  ["Northwind Textiles", "Shenzhen Metalworks"],
  ["Bayline Freight", "Pacific Link"],
  ["Lotus invoice 118", "Invoice 118"],
  ["harbor-goods", "ridgeline-goods"],
  ["harbor_goods", "ridgeline_goods"],
  ["Canvas tote bag", "Steel Bottle 32 oz"],
  ["Linen apron", "Trail Mug 12 oz"],
  ["Waffle bath towel", "Steel Bottle 32 oz"],
  ["Cotton tea towel (2 Pack)", "Trail Mug 12 oz"]
]

// Added to the end of a fixture, where its own helpers are in reach.
const added: Record<string, string> = {
  "stories/fixtures/catalog.ts": `
lotus.leadTimeDays = 60
northwind.name = "Yiwu Camp Supply"
const bottle = { product: "Steel Bottle 32 oz", imageUrl: "/film/bottle.png", sku: "SM-3201" }
const mug = { product: "Trail Mug 12 oz", imageUrl: "/film/mug.png", sku: "SM-1204" }
restockLines.splice(0, restockLines.length,
  restockLine({ ...bottle, status: "stockout", sold: 3660, leadTimeDays: 60, available: 1140, daysRemaining: 18,
    need: 2520, caseQuantity: 24, casePack: { name: "Standard case", units: 24, lengthCm: 56, widthCm: 38, heightCm: 28, weightKg: 11.6 },
    purchaseUnits: 2520, caseCount: 105, unitCostMinor: 450, estimatedCostMinor: 1134000, priceMinor: 3000,
    lostDays: 42, lostUnits: 2562, lostSalesMinor: 7686000 }),
  restockLine({ ...mug, status: "reorder", sold: 660, leadTimeDays: 60, available: 671, daysRemaining: 61,
    need: 660, targetStock: 660, targetWhere: "Amazon", caseQuantity: 12, casePack: { name: "Standard case", units: 12, lengthCm: 42, widthCm: 32, heightCm: 24, weightKg: 4.8 },
    purchaseUnits: 660, caseCount: 55, unitCostMinor: 350, estimatedCostMinor: 231000, priceMinor: 2200 }),
  restockLine({ product: "Camp Kettle", sku: "SM-2210", status: "stocked" }),
  restockLine({ product: "Enamel Bowl", sku: "SM-1108", status: "stocked" }))
listedProducts.splice(0, listedProducts.length,
  { ...product(501, "Steel Bottle 32 oz", [variant(1001, { sku: "SM-3201", available: 3702, onHand: 3702, supplierSku: "SZ-3201", fnsku: "X003K7Q2XD", barcode: uploadedBarcode })], productDefaults({ supplierId: lotus.id, caseQuantity: 24 })), imageUrl: "/film/bottle.png" },
  { ...product(502, "Trail Mug 12 oz", [variant(1002, { sku: "SM-1204", available: 1331, onHand: 1331, supplierSku: "SZ-1204", fnsku: "X003K7Q2XF", barcode: uploadedBarcode })], productDefaults({ supplierId: lotus.id, caseQuantity: 12 })), imageUrl: "/film/mug.png" })
withoutSupplier.length = 0
const listed = productsPage
productsPage = (overrides) => ({ ...listed(overrides), totalVariants: 2, missingBarcodes: 0, missingCountries: 0 })
const at = (minutes) => new Date(Date.now() - minutes * 60000).toISOString()
const sale = (number, source, channel, minutes, item, quantity, status) => {
  const minor = quantity * (item === mug ? 2200 : 3000)
  return salesOrder(number, { source, channel, orderedAt: at(minutes), units: quantity, status,
    items: [{ sku: item.sku, name: item.product, quantity }],
    sales: { minor, currency: "USD" }, fees: { minor: Math.round(minor * (source === "amazon" ? 0.15 : source === "ebay" ? 0.13 : 0.029)), currency: "USD" } })
}
salesOrders.splice(0, salesOrders.length,
  sale("113-8841207-5520341", "amazon", "Amazon.com", 2, bottle, 1, "Pending"),
  sale("#4821", "shopify", "Online Store", 6, bottle, 2, "Unfulfilled"),
  sale("21-12874-60915", "ebay", "eBay", 11, bottle, 1, "Unfulfilled"),
  sale("113-2904418-7716265", "amazon", "Amazon.com", 14, bottle, 1, "Shipped"),
  sale("113-6650932-1183478", "amazon", "Amazon.com", 23, mug, 2, "Shipped"),
  sale("#4820", "shopify", "Online Store", 31, bottle, 1, "Fulfilled"),
  sale("113-7719054-8842610", "amazon", "Amazon.com", 38, bottle, 3, "Shipped"),
  sale("21-12873-88204", "ebay", "eBay", 52, mug, 1, "Fulfilled"),
  sale("113-3358817-0097152", "amazon", "Amazon.com", 57, bottle, 1, "Shipped"))
`,
  "stories/fixtures/overview.ts": `
const grown = (days, scale) => days.forEach((day, i) => {
  const wave = Math.sin(i * 1.9) * 9 + Math.sin(i * 0.9) * 6 + i * 1.1
  const amazon = Math.round((112 + wave) * scale), shopify = Math.round((48 + wave * 0.5) * scale), ebay = Math.round((21 + wave * 0.2) * scale)
  day.amazon = { orders: amazon, units: amazon + 9, revenueMinor: amazon * 3000, unpriced: 0 }
  day.shopify = { orders: shopify, units: shopify + 5, revenueMinor: shopify * 3000, unpriced: 0 }
  day.ebay = { orders: ebay, units: ebay + 1, revenueMinor: ebay * 3000, unpriced: 0 }
})
grown(daily, 1); grown(previousDaily, 0.78)
const over = totals(daily).revenueMinor - 18492000
daily.forEach((day, i) => { day.amazon.revenueMinor -= Math.floor(over / 30) + (i === 0 ? over - Math.floor(over / 30) * 30 : 0) })
Object.assign(buyerOverview.sales.totals, totals(daily), { previous: totals(previousDaily) })
buyerOverview.sales.sources = buyerOverview.connected = ["amazon", "shopify", "ebay"]
Object.assign(buyerOverview.sales.profit, { revenueMinor: 18492000, costedRevenueMinor: 18492000, costMinor: 4921000, feesMinor: 3846000,
  charges: [
    { key: "amazon-ads", label: "Amazon ads", minor: -1608000, currency: "USD" },
    { key: "shopify-labels", label: "Freight and duty", minor: -983000, currency: "USD" }],
  chargesMinor: -2591000, profitMinor: 7134000, margin: 7134 / 18492 })
Object.assign(buyerOverview.restock, { lostValue: usd(0), expectedLost: usd(0), lostUnits: 0, lostDays: 0, expectedLostItems: 0, expectedLostUnits: 0, stockouts: 0, itemsOut: 0 })
buyerOverview.attention = []
`,
  "stories/fixtures/purchase-orders.ts": `
order.items.push({ ...order.items[1], id: order.items[1].id.replace(/.$/, "f") })
const film = [["Steel Bottle 32 oz", "SM-3201", 480, 450, "fba"], ["Trail Mug 12 oz", "SM-1204", 300, 350, "fba"], ["Steel Bottle 32 oz", "SM-3201", 2040, 450, "awd_us"], ["Trail Mug 12 oz", "SM-1204", 360, 350, "awd_us"]]
order.items.forEach((item, i) => {
  const [name, sku, pieces, unitPrice, receiver] = film[i]
  Object.assign(item, { name, variant: "", buyerSku: sku, supplierSku: "SZ-" + sku.slice(3), pieces, unitPrice, receiver, suffocationWarning: false })
})
delete order.deliveryId
order.paymentTerms = "30% deposit, 70% before shipping"
const event = (days, rest) => ({ ...history[1], id: "9f0a1b2c-3d4e-4f5a-8b6c-0000000001" + String(Math.round(days)).padStart(2, "0"), createdAt: new Date(Date.now() - days * 86400000), ...rest })
const said = (days, author, authorOrg, message) => event(days, { kind: "comment", messageKey: null, message, author, authorOrg })
history.splice(0, history.length,
  said(0.1, "Dana Ortiz", "Pacific Link", "Cleared customs in Long Beach. Out for delivery to Amazon tomorrow."),
  said(27, "Dana Ortiz", "Pacific Link", "Bill of lading added. The container sails tonight."),
  said(34, "Mei Chen", "Shenzhen Metalworks", "All 160 cartons are packed and labeled. Ready for pickup."),
  event(59.2, { messageKey: "submittedToSupplier" }))
revisions[0].createdAt = new Date(Date.now() - 59.22 * 86400000)
`,
  "stories/fixtures/packing.ts": `
towelOrder.reference = "PO-1042"
towelOrder.items.splice(2)
Object.assign(towelOrder.items[0], { name: "Steel Bottle 32 oz", variant: "", supplierSku: "SZ-3201", pieces: 2520, unitPrice: 450 })
Object.assign(towelOrder.items[1], { name: "Trail Mug 12 oz", variant: "", supplierSku: "SZ-1204", pieces: 660, unitPrice: 350 })
towelPacking = () => ({
  readyDate: "2026-10-20",
  origin: northwindFactory,
  cartons: [
    ...cartonRange("A", 105, [56, 38, 28], towelOrder.items[0].id, 24).map(weighing(11.6)),
    ...cartonRange("B", 55, [42, 32, 24], towelOrder.items[1].id, 12).map(weighing(4.8))
  ],
  changes: []
})
fbaBagOrder.reference = "PO-1042"
fbaBagOrder.items.splice(1)
Object.assign(fbaBagOrder.items[0], { name: "Steel Bottle 32 oz", variant: "", buyerSku: "SM-3201", supplierSku: "SZ-3201", pieces: 2520, unitPrice: 450 })
const cartonsOf = (count, size, weight, pieces) => ({
  cartonId: "A1", cartonIds: Array.from({ length: count }, (_, i) => "A" + (i + 1)), count,
  length: size[0], width: size[1], height: size[2], weight, items: [{ itemId: fbaBagOrder.items[0].id, pieces }]
})
errorCartons = () => [cartonsOf(42, [56, 47, 56], 28.4, 60), cartonsOf(105, [56, 38, 28], 11.6, 24), cartonsOf(105, [56, 38, 28], 11.6, 24)]
`,
  "stories/fixtures/shipping-documents.ts": `
const factory = { name: "Shenzhen Metalworks", address: ["88 Baoan Road", "Shenzhen, Guangdong 518000, China"] }
Object.assign(awd, {
  company: "Ridgeline Goods", order: "PO-1042", shipment: "FBA19K4TQ2X7", network: "fba", recipient: factory, origin: factory,
  destination: { name: "Amazon FBA / ONT8", address: ["24300 Nandina Avenue", "Moreno Valley, CA 92551, United States"] },
  transport: base.transport,
  products: [
    { id: "bottle", supplierSku: "SZ-3201", description: "Steel Bottle 32 oz", variant: "", piecesPerPack: 1, tasks: ["fnsku"] },
    { id: "mug", supplierSku: "SZ-1204", description: "Trail Mug 12 oz", variant: "", piecesPerPack: 1, tasks: ["fnsku"] }
  ],
  cartons: Array.from({ length: 45 }, (_, i) => ({
    id: i < 20 ? "A" + (i + 1) : i < 40 ? "B" + (i - 19) : "C" + (i - 39),
    dimensions: i < 20 ? [56, 38, 28] : [42, 32, 24],
    weight: i < 20 ? 11.6 : i < 40 ? 4.8 : 4.6,
    contents: [i < 20 ? { productId: "bottle", packs: 24 } : { productId: "mug", packs: 12 }],
    amazonLabel: "FBA19K4TQ2X7U" + String(i + 1).padStart(6, "0"),
    carrierLabel: "1Z999AA1" + String(i + 1).padStart(4, "0")
  }))
})
`
}
// Changed inside a file, for what's written into a story or a helper.
const changed: Record<string, readonly [RegExp, string][]> = {
  "app/(portal)/sales/page.stories.tsx": [
    [
      /sources: \[syncState\("shopify"\), syncState\("amazon"\)\]/,
      `sources: [syncState("amazon", { recent: { orders: 3420, units: 3691 } }), syncState("shopify", { recent: { orders: 1480, units: 1632 } }), syncState("ebay", { recent: { orders: 640, units: 671 } })]`
    ]
  ],
  "components/integrations.stories.tsx": [
    [/args: \{\s*shopify,\s*amazon\s*\}/, "args: { shopify, amazon, ebay }"],
    [/await expect\(canvas\.getAllByText\("Connected"\)\)\.toHaveLength\(2\)/, "return"]
  ],
  "components/carton-table.stories.tsx": [[/teaTowel\] = towelOrder\.items/, "teaTowel = sage] = towelOrder.items"]],
  "app/(portal)/orders/[id]/page.stories.tsx": [
    [/piecesPerSet: index === 0 \? 2 : item\.piecesPerSet/, "piecesPerSet: 1"],
    [/state: "missing"/, 'state: "uploaded", name: "mug.pdf"'],
    [/supplierSku: ""\s*\}/, 'supplierSku: "SZ-3201" }, orderData.items[3]'],
    [/receiver: index === 0 \? "awd_us" : "fba"/, "receiver: item.receiver"],
    [/remainingPieces: 160/, "remainingPieces: 0"]
  ]
}

const film = (path: string, code: string) => {
  const file = path.replace(/^\/src\//, "").replace(/\?.*$/, "")
  let next = code
  for (const [from, to] of changed[file] ?? []) {
    if (!from.test(next)) {
      throw new Error(`${file} no longer has ${from}`)
    }
    next = next.replace(from, to)
  }
  for (const [from, to] of names) {
    next = next.replaceAll(from, to)
  }
  return next + (added[file] ?? "")
}

// ------------------------------------------------------------------------------------------------------- The screens

type Screen = {
  name: string
  // A story's id, or a file in scripts/pages.
  story?: string
  page?: string
  // When it shows.
  on?: string
  // The size of its window, when it isn't the usual one.
  size?: { width: number; height: number }
  // The part of the page to keep, when it isn't all of it.
  clip?: (page: Page) => Promise<{ x: number; y: number; width: number; height: number }>
  // What to do on the page before the picture.
  ready?: (page: Page) => Promise<unknown>
  // The parts the film points at, by the selector or text that finds each.
  marks?: Record<string, (page: Page) => ReturnType<Page["locator"]>>
}

const screens: Screen[] = []
const add = (screen: Screen) => screens.push(screen)

const mark = (name: string) => (page: Page) => page.locator(`[data-mark=${name}]`)
const beside = { width: 760, height: 640 }
const sold = { photo: mark("photo"), stock: mark("stock"), button: mark("button") }
add({ name: "shop", page: "shop.html", size: beside, marks: sold })
add({ name: "listing", page: "listing.html", size: beside, marks: sold })
add({
  name: "sales",
  story: "pages-sales--default",
  // Tall enough for every order, which the film runs through one window.
  size: { width: 1120, height: 960 },
  on: "2026-09-25T10:30:00-07:00",
  marks: { first: (page) => page.getByText("113-8841207-5520341"), second: (page) => page.getByText("#4821") }
})
add({
  name: "stock",
  story: "pages-products-list--buyer",
  on: "2026-09-25T10:30:00-07:00",
  marks: { units: (page) => page.getByText("3,702").first() }
})
// The seller's stores, before they're connected and after.
for (const [name, story] of [
  ["stores", "nothing-connected"],
  ["connected", "connected"]
] as const) {
  add({
    name,
    story: `components-integrations-integrations--${story}`,
    on: "2026-09-25T10:30:00-07:00",
    size: { width: 1000, height: 640 },
    marks: Object.fromEntries(
      ["Amazon", "Shopify", "eBay"].map((store) => [
        store.toLowerCase(),
        (page: Page) => page.getByRole("article", { name: store, exact: true })
      ])
    )
  })
}
const hero = { width: 1000, height: 640 }
add({
  name: "restock",
  story: "pages-restock--default",
  on: "2026-11-06T09:00:00-08:00",
  size: hero,
  marks: {
    lost: (page) => page.getByText("in lost sales before reorders arrive"),
    reorder: (page) => page.getByRole("button", { name: "Reorder" })
  }
})
add({
  name: "draft",
  story: "pages-purchase-orders-detail--amazon-shipment-groups",
  on: "2026-09-25T10:32:00-07:00",
  size: hero,
  marks: { submit: (page) => page.getByRole("button", { name: "Submit to supplier" }) }
})
add({
  name: "sent",
  story: "pages-purchase-orders-detail--sent",
  on: "2026-09-25T10:33:00-07:00",
  size: hero
})
// From the top of one thing to the bottom of another, with a little room round them.
const between =
  (first: (page: Page) => Locator, last: (page: Page) => Locator, room = 12) =>
  async (page: Page) => {
    const [from, to] = await Promise.all([first(page).boundingBox(), last(page).boundingBox()])
    if (!from || !to) {
      throw new Error("The parts to keep aren't on the page")
    }
    const x = Math.min(from.x, to.x) - room
    return {
      x,
      y: from.y - room,
      width: Math.max(from.x + from.width, to.x + to.width) + room - x,
      height: to.y + to.height - from.y + room * 2
    }
  }
add({
  name: "cartons",
  story: "pages-shipments-detail--ready-to-finish-packing",
  on: "2026-10-20T10:00:00-07:00",
  size: { width: 1120, height: 1500 },
  clip: async (page) => {
    // The grid, below the section's own heading.
    const box = await page.getByRole("region", { name: "Cartons" }).boundingBox()
    const heading = 52
    if (!box) {
      throw new Error("The cartons aren't on the page")
    }
    return { ...box, y: box.y + heading, height: box.height - heading }
  }
})
// The packing check, on cartons packed too heavy and on the same bottles packed right.
const table = async (page: Page) => {
  const box = await page.locator("#storybook-root > *").first().boundingBox()
  if (!box) {
    throw new Error("The cartons aren't on the page")
  }
  return box
}
add({
  name: "refused",
  story: "components-shipments-carton-table--fba-limits",
  size: { width: 860, height: 700 },
  clip: table
})
add({
  name: "passed",
  story: "components-shipments-carton-table--fba-mixed-skus",
  size: { width: 860, height: 700 },
  clip: table
})
add({
  name: "packet",
  story: "pages-shipments-supplier-packet--packet-order",
  on: "2026-10-21T10:00:00-07:00",
  size: { width: 640, height: 760 },
  marks: {
    cartons: (page) => page.getByRole("button", { name: "Carton labels" }),
    carriers: (page) => page.getByRole("button", { name: "Carrier labels" })
  }
})
const said = (words: string) => (page: Page) =>
  page.locator("li, article, [data-slot]").filter({ hasText: words }).last()
add({
  name: "timeline",
  story: "pages-purchase-orders-detail--sent",
  on: "2026-11-23T15:00:00-08:00",
  size: { width: 560, height: 2600 },
  clip: between(said("Cleared customs"), said("All 160 cartons"))
})
add({
  name: "profit",
  story: "pages-overview-page--buyer",
  on: "2026-12-01T09:00:00-08:00",
  size: { width: 500, height: 3200 },
  clip: between(
    (page) => page.getByText("Cost of goods").locator("xpath=ancestor::*[@data-slot='card'][1]"),
    (page) => page.getByText("Cost of goods").locator("xpath=ancestor::*[@data-slot='card'][1]"),
    0
  )
})

// ---------------------------------------------------------------------------------------------------------- The shoot

// Storybook, with the film's data in its fixtures and the film's own pages and photographs beside it.
const server = createServer((request, response) => {
  const url = request.url ?? "/"
  const answer = async () => {
    if (url.startsWith("/film/")) {
      const file = url.slice(6)
      const html = file.endsWith(".html")
      response.writeHead(200, { "content-type": html ? "text/html" : "image/png" })
      response.end(await readFile(html ? `scripts/pages/${file}` : `public/screens/${file}`))
      return
    }
    const from = await fetch(new URL(url, storybook), {
      headers: { accept: request.headers.accept ?? "*/*", "sec-fetch-dest": String(request.headers["sec-fetch-dest"]) }
    })
    const type = from.headers.get("content-type") ?? ""
    const body = Buffer.from(await from.arrayBuffer())
    response.writeHead(from.status, { "content-type": type, "service-worker-allowed": "/" })
    const path = decodeURIComponent(url)
    const ours = /^\/src\/(stories|app|components)\/.*\.tsx?(\?|$)/.test(path) && type.includes("javascript")
    response.end(ours ? film(path, body.toString()) : body)
  }
  answer().catch((error: unknown) => {
    process.stderr.write(`${url}: ${String(error)}\n`)
    response.writeHead(500).end()
  })
})
await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
const address = server.address()
const origin = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`

const browser = await chromium.launch()
const known: Record<string, Record<string, unknown>> = JSON.parse(
  await readFile("src/screens.json", "utf8").catch(() => "{}")
)
const queue = screens.filter(({ name }) => !wanted.length || wanted.includes(name))
const work = async () => {
  for (let screen = queue.shift(); screen; screen = queue.shift()) {
    const { name, story, page: file, on, size = view, clip, ready, marks = {} } = screen
    const context = await browser.newContext({
      viewport: size,
      deviceScaleFactor: scale,
      reducedMotion: "reduce",
      timezoneId: "America/Los_Angeles"
    })
    const page = await context.newPage()
    page.setDefaultTimeout(8000)
    page.on("pageerror", (error) => process.stderr.write(`${name}: ${error.message}\n`))
    if (on) {
      await page.clock.setFixedTime(new Date(on))
    }
    if (file) {
      await page.goto(`${origin}/film/${file}`, { waitUntil: "networkidle" })
    } else {
      await page.goto(`${origin}/iframe.html?id=${story}&viewMode=story`)
      await page.waitForFunction(
        () => (document.querySelector("#storybook-root")?.textContent?.length ?? 0) > 90,
        undefined,
        { timeout: 25_000 }
      )
      await page.waitForTimeout(3500)
    }
    await ready?.(page)
    // No cursor, focus ring or scrollbar in the picture.
    await page.addStyleTag({
      content: "*{caret-color:transparent!important;scrollbar-width:none!important}*::-webkit-scrollbar{display:none}"
    })
    await page.evaluate(() =>
      document.activeElement instanceof HTMLElement ? document.activeElement.blur() : undefined
    )
    await page.waitForTimeout(300)
    const kept = await clip?.(page)
    await page.screenshot({ path: `public/screens/${name}.png`, clip: kept })
    const places: Record<string, unknown> = { size: kept ? { width: kept.width, height: kept.height } : size }
    for (const [key, find] of Object.entries(marks)) {
      const box = await find(page)
        .first()
        .boundingBox({ timeout: 4000 })
        .catch(() => null)
      if (!box) {
        process.stderr.write(`${name} doesn't show ${key}\n`)
        process.exitCode = 1
        continue
      }
      places[key] = Object.fromEntries(Object.entries(box).map(([side, value]) => [side, Math.round(value * 10) / 10]))
    }
    known[name] = places
    await context.close()
    process.stdout.write(`${name}\n`)
  }
}
await Promise.all([work(), work(), work(), work()])
await browser.close()
server.close()
await writeFile("src/screens.json", `${JSON.stringify(known, null, 2)}\n`)
