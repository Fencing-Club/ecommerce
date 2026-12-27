import { numericId, request, type AdminQuery } from "../../../shared/adminApi"
import { dayAt, type Shipment } from "../../../shared/orderMerge"
import { isRecord } from "../../../shared/valueGuards"

type Quote = NonNullable<NonNullable<Shipment["label"]>["quote"]>
type Event = { action?: string; message?: string; arguments?: unknown; additionalContent?: unknown }
type Labels = {
  shop: { currencyCode: string; shopAddress: { countryCodeV2: string } }
  order: {
    id: string
    cancelledAt: string | null
    edited: boolean
    displayFulfillmentStatus: string
    fulfillments: {
      id: string
      status: string
      trackingInfo: { number: string | null }[]
    }[]
    events: { pageInfo: { hasNextPage: boolean }; nodes: Event[] }
  } | null
}
const labelQuery = `query MergeLabelCost($id:ID!){
 shop{currencyCode shopAddress{countryCodeV2}}
 order(id:$id){
  id cancelledAt edited displayFulfillmentStatus
  fulfillments(first:21){id status trackingInfo{number}}
  events(first:60){pageInfo{hasNextPage} nodes{... on BasicEvent{action message arguments additionalContent}}}
 }
}`

const costs = `query MergeLabelReport($query:String!){
  shop{currencyCode}
  shopifyqlQuery(query:$query){parseErrors tableData{rows}}
}`

// JSON fields can arrive either as objects or as serialized JSON.
function decode(value: unknown): unknown {
  if (typeof value !== "string") {
    return value
  }
  try {
    return JSON.parse(value)
  } catch {
    return null
  }
}

function labelTracking(value: unknown) {
  const data = decode(value)
  if (!isRecord(data) || !isRecord(data.root_component) || !Array.isArray(data.root_component.content)) {
    return
  }
  const numbers: string[] = []
  for (const group of data.root_component.content) {
    if (!isRecord(group) || !Array.isArray(group.content)) {
      continue
    }
    for (const pair of group.content) {
      if (
        isRecord(pair) &&
        Array.isArray(pair.key) &&
        pair.key[0]?.content === "Tracking number" &&
        Array.isArray(pair.value) &&
        typeof pair.value[0]?.content === "string"
      ) {
        numbers.push(pair.value[0].content.trim())
      }
    }
  }
  if (numbers.length > 1) {
    throw new Error("label")
  }
  return numbers[0]
}
function cents(input: unknown) {
  if (typeof input !== "string" || !/^\d{1,10}(?:\.\d{1,2})?$/.test(input)) {
    return
  }
  const [whole, part = ""] = input.split(".")
  const value = Number(whole) * 100 + Number(part.padEnd(2, "0"))
  return value > 0 ? value : undefined
}

// Shopify exposes a localized sentence, not a Money field. Accept only a single,
// terminal amount in a known currency. Other formats must use Shopify's report.
function timelinePrice(event: Event, shop: Labels["shop"]) {
  const match = event.message?.match(
    /\bpurchased a shipping label for (?:([A-Z]{3}) |(\$))(\d{1,10}\.\d{2})(?: ([A-Z]{3}))?\.?$/
  )
  if (!match || (match[1] && match[4])) {
    return
  }
  const code = match[1] ?? match[4]
  if (code ? code !== shop.currencyCode : shop.currencyCode !== "USD" || shop.shopAddress.countryCodeV2 !== "US") {
    return
  }
  if (match[2] && !["USD", "AUD", "NZD", "CAD", "SGD", "HKD"].includes(shop.currencyCode)) {
    return
  }
  return cents(match[3])
}

async function reportedCost(admin: AdminQuery, job: Shipment, id: string, count: number) {
  const order = numericId(id)
  if (!/^\d+$/.test(order)) {
    throw new Error("label")
  }
  const since = dayAt(job.created - 86400000, "UTC")
  const result = await request<{
    shop: { currencyCode: string }
    shopifyqlQuery: { parseErrors: string[]; tableData: { rows: unknown } | null }
  }>(admin, costs, {
    query: `FROM shipping_labels SHOW shipping_labels, shipping_label_costs WHERE order_id = ${order} GROUP BY order_id SINCE ${since} UNTIL today`
  })
  const { tableData, parseErrors } = result.shopifyqlQuery
  if (parseErrors.length || result.shop.currencyCode !== job.label?.currency) {
    throw new Error("label")
  }
  const rows = tableData?.rows
  if (!Array.isArray(rows) || rows.length !== 1) {
    return
  }
  const row: unknown = rows[0]
  if (!isRecord(row) || row.order_id !== order || Number(row.shipping_labels) !== count) {
    return
  }
  return cents(row.shipping_label_costs)
}

// Only count each live parcel once, even if several paid orders share it.
// An order-level report cannot disambiguate a void, replacement or external label.
export async function labelQuote(admin: AdminQuery, job: Shipment): Promise<Quote | undefined> {
  const id = job.shippingOrder?.id
  if (!id || !job.label) {
    throw new Error("label")
  }
  const { shop, order } = await request<Labels>(admin, labelQuery, { id })
  if (
    !order ||
    order.id !== id ||
    order.cancelledAt ||
    order.edited ||
    order.displayFulfillmentStatus !== "FULFILLED" ||
    shop.currencyCode !== job.label.currency
  ) {
    throw new Error("tracking")
  }
  const parcels = new Map(job.orders.map((r) => [r.parcelId, r.sent]))
  const events = order.events.nodes.filter((e) => e.action?.includes("shipping_label"))
  if (
    !parcels.size ||
    parcels.size !== order.fulfillments.length ||
    order.events.pageInfo.hasNextPage ||
    events.some((e) => /void|cancel|refund|replac/i.test(e.action ?? ""))
  ) {
    throw new Error("label")
  }
  const purchases = events.filter((e) => e.action === "shipping_label_created_success")
  const numbers = new Set<string>()
  for (const f of order.fulfillments) {
    const tracking = parcels.get(f.id)
    if (
      f.status !== "SUCCESS" ||
      !tracking ||
      numbers.has(tracking) ||
      f.trackingInfo.length !== 1 ||
      f.trackingInfo[0]?.number?.trim() !== tracking
    ) {
      throw new Error("tracking")
    }
    numbers.add(tracking)
  }
  if (purchases.length > numbers.size) {
    throw new Error("label")
  }
  const labels = new Set<string>()
  const matched = new Set<string>()
  let total = 0,
    needReport = false
  for (const event of purchases) {
    const args = decode(event.arguments)
    const label = Array.isArray(args) ? String(args[0]) : ""
    if (!/^[1-9]\d*$/.test(label) || labels.has(label)) {
      throw new Error("label")
    }
    labels.add(label)
    const tracking = labelTracking(event.additionalContent)
    if (!tracking) {
      continue
    }
    if (!numbers.has(tracking) || matched.has(tracking)) {
      throw new Error("label")
    }
    matched.add(tracking)
    const price = timelinePrice(event, shop)
    if (price !== undefined) {
      total += price
    } else {
      needReport = true
    }
  }
  const unlinked = matched.size !== numbers.size
  const identity = { labels: [...labels].sort(), tracking: [...numbers].sort() }
  if (!unlinked && !needReport) {
    return { cost: total, source: "timeline", ...identity }
  }
  const cost = await reportedCost(admin, job, id, numbers.size)
  if (cost === undefined) {
    return
  }
  if (cost <= total) {
    throw new Error("label")
  }
  // A report with no matching purchase event identifies only the order. Require owner review.
  return { cost, source: "report", ...identity, unlinked }
}
