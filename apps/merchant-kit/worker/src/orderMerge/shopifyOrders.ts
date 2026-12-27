import { request, type AdminQuery } from "../../../shared/adminApi"
import {
  normalize,
  originalTag,
  shippingTag,
  type Purchase,
  type Shipment,
  type ShippingSample
} from "../../../shared/orderMerge"
type Amount = { shopMoney: { amount: string; currencyCode: string } }
type Tax = { title: string; rate: number | null; priceSet: Amount }
type List<T> = { nodes: T[] }
type Id = { id: string }
type Route = Id & {
  status: string
  requestStatus: string
  deliveryMethod: { methodType: string } | null
  assignedLocation: {
    location:
      | (Id & { name: string; address: { countryCode: string }; fulfillmentService: { type: string } | null })
      | null
  }
  fulfillmentHolds: (Id & { handle: string; heldByRequestingApp: boolean })[]
  lineItems: List<{ remainingQuantity: number; lineItem: Id }>
}
export type Source = Id & {
  name: string
  closedAt?: string | null
  transactions?: { status: string; kind: string; processedAt: string; amountSet: Amount }[]
  test: boolean
  closed: boolean
  cancelledAt: string | null
  createdAt: string
  updatedAt: string
  presentmentCurrencyCode: string
  sourceName: string
  displayFinancialStatus: string
  displayFulfillmentStatus: string
  returnStatus: string
  tags: string[]
  note: string | null
  customer: (Id & { tags: string[] }) | null
  email: string | null
  statusPageUrl: string | null
  shippingAddress: Record<string, string | null> | null
  totalOutstandingSet: Amount
  netPaymentSet: Amount
  subtotalPriceSet: Amount
  totalRefundedSet: Amount
  taxesIncluded: boolean
  edited: boolean
  risk: { recommendation: string }
  originalTotalDutiesSet: Amount | null
  refunds: (Id & {
    note: string | null
    totalRefundedSet: Amount
    transactions: List<{ status: string; kind: string }>
  })[]
  shippingLines: List<{
    title: string
    code: string | null
    discountedPriceSet: Amount
    taxLines: Tax[]
  }>
  lineItems: List<
    Id & {
      name: string
      quantity: number
      currentQuantity: number
      originalUnitPriceSet: Amount
      taxable: boolean
      taxLines: Tax[]
      requiresShipping: boolean
      sku: string | null
      product: Id | null
      customAttributes: { key: string; value: string }[]
      sellingPlan: unknown
      variant: { id: string; inventoryItem: { measurement: { weight: { value: number; unit: string } | null } } } | null
    }
  >
  fulfillments: { id?: string; createdAt: string; status: string; trackingInfo: { number: string }[] }[]
  fulfillmentOrders: List<Route>
}
const fragment = `fragment Source on Order{
 id name test closed cancelledAt updatedAt createdAt sourceName presentmentCurrencyCode displayFinancialStatus displayFulfillmentStatus returnStatus tags note
 customer{id tags} email statusPageUrl closedAt transactions(first:50){status kind processedAt amountSet{shopMoney{amount currencyCode}}}
 shippingAddress{name firstName lastName phone company address1 address2 city provinceCode zip countryCodeV2}
 totalOutstandingSet{shopMoney{amount}} netPaymentSet{shopMoney{amount currencyCode}} subtotalPriceSet{shopMoney{amount}}
 totalRefundedSet{shopMoney{amount}} taxesIncluded edited risk{recommendation}
 originalTotalDutiesSet{shopMoney{amount}} refunds(first:5){id note totalRefundedSet{shopMoney{amount}} transactions(first:2){nodes{status kind}}}
 shippingLines(first:2){nodes{title code discountedPriceSet{shopMoney{amount}} taxLines{title rate priceSet{shopMoney{amount}}}}}
 lineItems(first:51){nodes{id name quantity currentQuantity originalUnitPriceSet{shopMoney{amount}} taxable taxLines{title rate priceSet{shopMoney{amount}}} requiresShipping sku product{id} customAttributes{key value} sellingPlan{name} variant{id inventoryItem{measurement{weight{value unit}}}}}}
 fulfillments(first:10){id createdAt status trackingInfo{number}}
 fulfillmentOrders(first:3){nodes{id status requestStatus deliveryMethod{methodType} assignedLocation{location{id name address{countryCode} fulfillmentService{type}}}
 fulfillmentHolds{id handle heldByRequestingApp} lineItems(first:51){nodes{remainingQuantity lineItem{id}}}}}
}`
const list = `query ListOrders($q:String!,$after:String){orders(first:250,after:$after,query:$q,sortKey:CREATED_AT,reverse:true){pageInfo{endCursor hasNextPage} nodes{id createdAt customer{id}}}}`
const selected = `query SelectedOrders($ids:[ID!]!){nodes(ids:$ids){...Source}}
 ${fragment}`
const grams: Record<string, number> = { KILOGRAMS: 1000, POUNDS: 453.592, OUNCES: 28.3495 }
export const cents = (m: Amount) => Math.round(Number(m.shopMoney.amount) * 100)
export async function digest(value: string) {
  const data = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))
  return Array.from(new Uint8Array(data), (i) => i.toString(16).padStart(2, "0")).join("")
}
export async function purchase(n: Source, handle?: string): Promise<Purchase> {
  const route = n.fulfillmentOrders.nodes[0],
    loc = route?.assignedLocation.location,
    addr = n.shippingAddress,
    shipping = n.shippingLines.nodes[0]
  const risks: string[] = []
  const flag = (v: unknown, r: string) => {
    if (v) {
      risks.push(r)
    }
  }
  flag(!n.customer, "has no customer account.")
  flag(!addr?.name || !addr.address1 || !addr.city || !addr.zip || !addr.countryCodeV2, "has an incomplete address.")
  const tags = new Set(n.tags.map(normalize))
  flag(n.test || tags.has(shippingTag) || tags.has("mk-shipping"), "is a test or merged order.")
  flag(
    !handle && (tags.has(originalTag) || tags.has("mk-combined-original")),
    "is already part of a combined shipment."
  )
  flag(n.cancelledAt || n.closed, "is canceled or archived.")
  flag(
    n.displayFinancialStatus !== "PAID" || cents(n.totalOutstandingSet) !== 0 || cents(n.netPaymentSet) <= 0,
    "is not fully paid."
  )
  flag(
    (n.displayFulfillmentStatus !== "UNFULFILLED" && !(handle && n.displayFulfillmentStatus === "ON_HOLD")) ||
      n.fulfillments.length > 0,
    "has fulfillment activity."
  )
  flag(
    n.returnStatus !== "NO_RETURN" ||
      n.transactions?.some((t) => t.kind === "REFUND") ||
      (n.transactions?.length ?? 0) >= 50 ||
      n.refunds.length ||
      cents(n.totalRefundedSet) !== 0,
    "has a return or refund."
  )
  // Marketplace Connect can route both Amazon- and merchant-fulfilled orders to the same Shopify location.
  flag(
    tags.has("fba") || (loc?.fulfillmentService && loc.fulfillmentService.type !== "MANUAL"),
    "is assigned to an external fulfillment service."
  )
  flag(
    /^amazon(?:-|$)/i.test(n.sourceName) && !tags.has("fbm") && !tags.has("fba"),
    "needs an FBM tag to confirm merchant fulfillment."
  )
  flag(n.edited || (n.originalTotalDutiesSet && cents(n.originalTotalDutiesSet) > 0), "has edits or duties.")
  flag(!["ACCEPT", "NONE"].includes(n.risk.recommendation), "needs a risk review.")
  flag(!route || !loc || n.fulfillmentOrders.nodes.length !== 1, "needs one routed location.")
  flag(
    route?.deliveryMethod?.methodType !== "SHIPPING" ||
      !shipping?.title ||
      n.shippingLines.nodes.length !== 1 ||
      !loc?.address.countryCode ||
      addr?.countryCodeV2 !== loc.address.countryCode,
    "requires domestic parcel shipping. Local delivery and pickup cannot merge."
  )
  flag(
    route?.requestStatus !== "UNSUBMITTED" ||
      (route.status !== "OPEN" && !(handle && route.status === "ON_HOLD")) ||
      route.fulfillmentHolds.some((h) => !handle || h.handle !== handle || !h.heldByRequestingApp),
    "has a hold or warehouse activity."
  )
  const lines = n.lineItems.nodes
  flag(
    !lines.length ||
      lines.length > 50 ||
      route?.lineItems.nodes.length !== lines.length ||
      lines.some(
        (l) =>
          !l.requiresShipping ||
          l.sellingPlan ||
          !l.variant?.id ||
          l.currentQuantity !== l.quantity ||
          !l.quantity ||
          !route?.lineItems.nodes.some((f) => f.lineItem.id === l.id && f.remainingQuantity === l.quantity)
      ),
    "has unsupported or partially shipped items."
  )
  const currency = n.netPaymentSet.shopMoney.currencyCode
  flag(currency !== n.presentmentCurrencyCode, "was paid in a different currency.")
  flag(
    new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits !== 2,
    "uses unsupported currency precision."
  )
  const address = [
    addr?.company,
    addr?.address1,
    addr?.address2,
    addr?.city,
    addr?.provinceCode,
    addr?.zip,
    addr?.countryCodeV2
  ]
    .filter(Boolean)
    .join(", ")
  return {
    id: n.id,
    name: n.name,
    created: Date.parse(n.createdAt),
    updated: n.updatedAt,
    account: n.customer?.id ?? "",
    recipient: addr?.name ?? "",
    address,
    destination: [addr?.city, addr?.provinceCode].filter(Boolean).join(", "),
    country: addr?.countryCodeV2 ?? "",
    location: loc?.id ?? "",
    service: shipping?.title ?? "",
    taxesIncluded: n.taxesIncluded,
    shippingTaxed: !!shipping?.taxLines.length,
    pricingKey: await digest(
      JSON.stringify([
        lines.map((l) => [l.originalUnitPriceSet, l.taxable, l.taxLines]),
        shipping?.discountedPriceSet,
        shipping?.taxLines
      ])
    ),
    currency,
    tags: n.tags,
    customerTags: n.customer?.tags ?? [],
    items: lines.map((l) => {
      const w = l.variant?.inventoryItem.measurement.weight
      return {
        id: l.id,
        variant: l.variant?.id,
        title: l.name,
        sku: l.sku ?? "",
        quantity: l.quantity,
        product: l.product?.id ?? "",
        details: l.customAttributes
          .filter((a) => !a.key.startsWith("_"))
          .map((a) => a.key + " " + a.value)
          .join(", "),
        grams: w ? Math.round(w.value * (grams[w.unit] ?? 1)) : 0
      }
    }),
    shipping: shipping
      ? cents(shipping.discountedPriceSet) +
        (n.taxesIncluded ? 0 : shipping.taxLines.reduce((a, t) => a + cents(t.priceSet), 0))
      : 0,
    paid: cents(n.netPaymentSet),
    refunded: cents(n.totalRefundedSet),
    subtotal: cents(n.subtotalPriceSet),
    risks,
    shippedAt: n.fulfillments.reduce((a, f) => Math.max(a, Date.parse(f.createdAt)), 0),
    emailKey: n.email ? await digest(normalize(n.email)) : "",
    note: n.note ?? "",
    locationName: loc?.name ?? "",
    serviceCode: shipping?.code ?? ""
  }
}

// A read can safely repeat on throttle. Never retry a write here.
async function scanPage<T>(admin: AdminQuery, document: string, variables: Record<string, unknown>) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await request<T>(admin, document, variables)
    } catch (error) {
      if (
        attempt >= 3 ||
        !(error instanceof Error) ||
        !/^(Throttled\b|The Admin API answered 429\b)/i.test(error.message)
      ) {
        throw error
      }
      await new Promise((resolve) => setTimeout(resolve, 1000 * 2 ** attempt))
    }
  }
}
export async function sources(admin: AdminQuery, ids: string[]) {
  const nodes: (Source | null)[] = []
  for (let offset = 0; offset < ids.length; offset += 10) {
    const batch = await scanPage<{ nodes: (Source | null)[] }>(admin, selected, { ids: ids.slice(offset, offset + 10) })
    nodes.push(...batch.nodes)
  }
  const found = nodes.filter((o) => o !== null)
  if (found.length !== ids.length || found.some((o, i) => o.id !== ids[i])) {
    throw new Error("selection")
  }
  return found
}
const warehouseQuery = `query MergeWarehouses($after:String){locations(first:100,after:$after){nodes{id name isActive fulfillsOnlineOrders fulfillmentService{type}} pageInfo{hasNextPage endCursor}}}`
type WarehousePage = {
  locations: List<
    Id & { name: string; isActive: boolean; fulfillsOnlineOrders: boolean; fulfillmentService: { type: string } | null }
  > & { pageInfo: { hasNextPage: boolean; endCursor: string | null } }
}
export async function warehouses(admin: AdminQuery) {
  let after: string | null = null
  const options: { id: string; name: string }[] = []
  for (;;) {
    const page: WarehousePage = await request<WarehousePage>(admin, warehouseQuery, { after })
    const locations: WarehousePage["locations"] = page.locations
    for (const location of locations.nodes) {
      if (
        location.isActive &&
        location.fulfillsOnlineOrders &&
        (!location.fulfillmentService || location.fulfillmentService.type === "MANUAL")
      ) {
        options.push({ id: location.id, name: location.name })
      }
    }
    if (!locations.pageInfo.hasNextPage) {
      return options
    }
    const cursor: string | null = locations.pageInfo.endCursor
    if (!cursor || cursor === after) {
      throw new Error("locations")
    }
    after = cursor
  }
}
const infoQuery = `query MergeShop {shop{ianaTimezone currencyCode} currentAppInstallation{accessScopes{handle} app{appStoreAppUrl}}}`
type Info = {
  shop: { ianaTimezone: string; currencyCode: string }
  currentAppInstallation: { accessScopes: { handle: string }[]; app: { appStoreAppUrl: string | null } }
}
export async function information(admin: AdminQuery) {
  const info = await request<Info>(admin, infoQuery)
  const scopes = info.currentAppInstallation.accessScopes.map((s) => s.handle)
  const listing = info.currentAppInstallation.app.appStoreAppUrl
  return {
    reviewUrl: listing?.startsWith("https://apps.shopify.com/")
      ? listing.split("#")[0] + "#modal-show=WriteReviewModal"
      : null,
    zone: info.shop.ianaTimezone,
    currency: info.shop.currencyCode,
    all: scopes.includes("read_all_orders"),
    canReadReturns: scopes.includes("read_returns") || scopes.includes("write_returns"),
    missing: ["read_customers", "read_locations", "write_merchant_managed_fulfillment_orders"].filter(
      (h) => !scopes.includes(h) && !scopes.includes(h.replace("read_", "write_"))
    )
  }
}
const sampleQuery = `query ShippingSample($after:String){
  orders(first:250,after:$after,sortKey:CREATED_AT,reverse:true,query:"test:false -status:cancelled -tag:merged -tag:merged-order"){
    nodes{id name currentShippingPriceSet{shopMoney{amount currencyCode}}}
    pageInfo{hasNextPage endCursor}
  }
}`
type ChargePage = {
  orders: List<Id & { name: string; currentShippingPriceSet: Amount }> & {
    pageInfo: { hasNextPage: boolean; endCursor: string | null }
  }
}
export async function shippingSample(
  admin: AdminQuery,
  currency: string,
  shipments: Shipment[]
): Promise<ShippingSample | null> {
  const merged = new Set(shipments.filter((j) => j.stage !== "undone").flatMap((j) => j.orders.map((o) => o.id)))
  const priorOrders = new Set<string>()
  let after: string | null = null
  let total = 0
  let count = 0
  // Bound the work for free-shipping stores. Never block order review on this optional estimate.
  for (let page = 0; page < 10; page++) {
    const { orders }: ChargePage = await scanPage(admin, sampleQuery, { after })
    for (const o of orders.nodes) {
      // TrioM names the copy after its originals, for example #1001_#1002_OM.
      if (/^#\d+(?:_#\d+)+_OM$/.test(o.name)) {
        for (const name of o.name.split("_").slice(0, -1)) {
          priorOrders.add(name)
        }
        continue
      }
      const price = cents(o.currentShippingPriceSet)
      if (
        merged.has(o.id) ||
        priorOrders.has(o.name) ||
        price <= 0 ||
        !Number.isSafeInteger(price) ||
        o.currentShippingPriceSet.shopMoney.currencyCode !== currency
      ) {
        continue
      }
      total += price
      if (++count === 200) {
        break
      }
    }
    if (count === 200 || !orders.pageInfo.hasNextPage || !orders.pageInfo.endCursor) {
      break
    }
    after = orders.pageInfo.endCursor
  }
  return count ? { count, average: Math.round(total / count) } : null
}
// Fetch a light index first. Only customers with multiple purchases need full records for scheduled runs and replay.
export async function orderIndex(admin: AdminQuery, q: string) {
  type IndexRow = Id & { customer: Id | null; createdAt: string }
  const index = new Map<string, IndexRow>()
  const seen = new Set<string>()
  let after: string | null = null
  for (;;) {
    const data: { orders: List<IndexRow> & { pageInfo: { hasNextPage: boolean; endCursor: string | null } } } =
      await scanPage(admin, list, { q, after })
    for (const row of data.orders.nodes) {
      if (index.has(row.id)) {
        return { rows: Array.from(index.values()), partial: true }
      }
      index.set(row.id, row)
    }
    const { hasNextPage, endCursor } = data.orders.pageInfo
    if (!hasNextPage) {
      return { rows: Array.from(index.values()), partial: false }
    }
    if (!endCursor || seen.has(endCursor) || !data.orders.nodes.length) {
      return { rows: Array.from(index.values()), partial: true }
    }
    seen.add(endCursor)
    after = endCursor
  }
}
export function repeatedAccounts(rows: Awaited<ReturnType<typeof orderIndex>>["rows"]) {
  const seen = new Set<string>(),
    repeated = new Set<string>()
  for (const { customer } of rows) {
    if (!customer) {
      continue
    }
    if (seen.has(customer.id)) {
      repeated.add(customer.id)
    }
    seen.add(customer.id)
  }
  return rows.filter((r) => r.customer && repeated.has(r.customer.id))
}
export async function collect(admin: AdminQuery, q: string, pairsOnly = false) {
  const { rows, partial } = await orderIndex(admin, q)
  const orders: Purchase[] = []
  const ids = (pairsOnly ? repeatedAccounts(rows) : rows).map((r) => r.id)
  for (let i = 0; i < ids.length; i += 10) {
    const batch = await sources(admin, ids.slice(i, i + 10))
    orders.push(...(await Promise.all(batch.map((n) => purchase(n)))))
  }
  return { orders, partial }
}
export async function snapshot(rows: Purchase[]) {
  return digest(
    JSON.stringify(
      rows.map((o) => [
        o.id,
        o.account,
        o.recipient,
        o.address,
        o.location,
        o.service,
        o.serviceCode,
        o.items,
        o.paid,
        o.shipping,
        o.subtotal,
        o.currency,
        o.pricingKey,
        o.taxesIncluded,
        o.emailKey
      ])
    )
  )
}
type ReturnsPage<T> = List<T> & { pageInfo: { hasNextPage: boolean } }
type ReturnUnit = { quantity: number; fulfillmentLineItem: { lineItem: Id } }
// A Shopify return can change outside this app. Only a complete response can indicate zero remaining units.
export async function remaining(admin: AdminQuery, o: Purchase) {
  try {
    const data = await request<{
      returnableFulfillments: ReturnsPage<{ returnableFulfillmentLineItems: ReturnsPage<ReturnUnit> }>
    }>(
      admin,
      `query MergeReturns($order:ID!){returnableFulfillments(orderId:$order,first:5){pageInfo{hasNextPage} nodes{returnableFulfillmentLineItems(first:50){pageInfo{hasNextPage} nodes{quantity fulfillmentLineItem{lineItem{id}}}}}}}`,
      { order: o.id }
    )
    const connection = data.returnableFulfillments
    if (
      connection.pageInfo.hasNextPage ||
      connection.nodes.some((n) => n.returnableFulfillmentLineItems.pageInfo.hasNextPage)
    ) {
      return o
    }
    const available = connection.nodes.flatMap((n) => n.returnableFulfillmentLineItems.nodes)
    return {
      ...o,
      items: o.items.map((i) => ({
        ...i,
        returnable: available
          .filter((a) => a.fulfillmentLineItem.lineItem.id === i.id)
          .reduce((n, a) => n + a.quantity, 0)
      }))
    }
  } catch {
    return o
  }
}
