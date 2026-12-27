import { assertNoUserErrors, request, type AdminQuery } from "../../../shared/adminApi"
import { tagsForShipping, type Shipment } from "../../../shared/orderMerge"
import { cents, type Source } from "./shopifyOrders"

type Reference = NonNullable<Shipment["shippingOrder"]>
type Identity = Reference & { sourceIdentifier: string | null; test: boolean }
type Parcel = {
  id: string
  status: string
  trackingInfo: { number: string | null }[]
  fulfillmentLineItems: {
    pageInfo: { hasNextPage: boolean }
    nodes: {
      quantity: number
      lineItem: { variant: { id: string } | null; customAttributes: { key: string; value: string }[] }
    }[]
  }
}
type ShippingOrder = Identity & {
  cancelledAt: string | null
  edited: boolean
  displayFulfillmentStatus: string
  fulfillmentOrders: { nodes: { assignedLocation: { location: { id: string } | null } }[] }
  fulfillments: Omit<Parcel, "fulfillmentLineItems">[]
}

const create = `mutation CreateShippingOrder($order:OrderCreateOrderInput!){
  orderCreate(order:$order,options:{inventoryBehaviour:BYPASS,sendReceipt:false,sendFulfillmentReceipt:false}){
    order{id name test sourceIdentifier}
    userErrors{message}
  }
}`
const recover = `query RecoverShippingOrder($filter:String!){
  orders(first:2,query:$filter){nodes{id name test sourceIdentifier}}
}`
const status = `query ShippingOrder($id:ID!){
  order(id:$id){
    id name test sourceIdentifier cancelledAt edited displayFulfillmentStatus
    fulfillmentOrders(first:21){nodes{assignedLocation{location{id}}}}
    fulfillments(first:21){id status trackingInfo{number}}
  }
}`
const items = `query ParcelLines($id:ID!){
  fulfillment(id:$id){
      fulfillmentLineItems(first:250){
        pageInfo{hasNextPage}
        nodes{quantity lineItem{variant{id} customAttributes{key value}}}
      }
  }
}`
const cancel = `mutation CancelShippingOrder($id:ID!){
  orderCancel(orderId:$id,reason:OTHER,notifyCustomer:false,restock:false,refundMethod:{originalPaymentMethodsRefund:false}){
    job{id done} orderCancelUserErrors{message}
  }
}`
function verify(order: Identity | null, job: Shipment) {
  if (!order?.test || order.sourceIdentifier !== job.id || !order.id || !order.name) {
    throw new Error("shippingOrder")
  }
  return { id: order.id, name: order.name }
}

export function shippingInput(job: Shipment, originals: Source[]) {
  const first = originals[0]
  const address = first?.shippingAddress
  const service = first?.shippingLines.nodes[0]
  if (!first || !address || !service) {
    throw new Error("selection")
  }
  const currency = first.presentmentCurrencyCode
  const money = (value: number) => {
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new Error("price")
    }
    return { shopMoney: { amount: (value / 100).toFixed(2), currencyCode: currency } }
  }
  type Tax = Source["shippingLines"]["nodes"][number]["taxLines"][number]
  const taxLine = (tax: Tax, amount = cents(tax.priceSet)) => {
    if (tax.rate === null) {
      throw new Error("tax")
    }
    return { title: tax.title, rate: tax.rate, priceSet: money(amount) }
  }
  const shippingTaxes = new Map<string, { tax: Tax; amount: number }>()
  let shipping = 0
  let discount = 0
  for (const [i, o] of originals.entries()) {
    const row = job.orders[i]
    const line = o.shippingLines.nodes[0]
    if (
      !row ||
      row.id !== o.id ||
      !line ||
      o.taxesIncluded !== first.taxesIncluded ||
      o.presentmentCurrencyCode !== currency
    ) {
      throw new Error("selection")
    }
    const gross = o.lineItems.nodes.reduce((n, l) => n + cents(l.originalUnitPriceSet) * l.quantity, 0)
    const reduction = gross - cents(o.subtotalPriceSet)
    if (reduction < 0) {
      throw new Error("price")
    }
    discount += reduction
    const charge = cents(line.discountedPriceSet)
    const total = charge + (o.taxesIncluded ? 0 : line.taxLines.reduce((n, t) => n + cents(t.priceSet), 0))
    if (row.refund === total) {
      continue
    }
    if (row.refund > total || (row.refund && line.taxLines.length)) {
      throw new Error("tax")
    }
    shipping += charge - row.refund
    for (const tax of line.taxLines) {
      const key = JSON.stringify([tax.title, tax.rate])
      const amount = (shippingTaxes.get(key)?.amount ?? 0) + cents(tax.priceSet)
      shippingTaxes.set(key, { tax, amount })
    }
  }
  return {
    test: true,
    currency,
    financialStatus: "PAID",
    taxesIncluded: first.taxesIncluded,
    // Shopify accepts one order discount. Keep the source prices and combine the merchandise reductions.
    discountCode: discount
      ? { itemFixedDiscountCode: { code: "MERGED-DISCOUNTS", amountSet: money(discount) } }
      : undefined,
    sourceIdentifier: job.id,
    tags: tagsForShipping(
      job.settings,
      originals.map((o) => ({ created: Date.parse(o.createdAt), tags: o.tags }))
    ),
    note:
      "Combined shipment for orders " +
      originals.map((o) => o.name).join(", ") +
      ". Please use the original orders for returns.",
    shippingAddress: {
      firstName: address.firstName,
      lastName: address.lastName || address.name,
      company: address.company,
      address1: address.address1,
      address2: address.address2,
      city: address.city,
      provinceCode: address.provinceCode,
      zip: address.zip,
      countryCode: address.countryCodeV2,
      phone: address.phone
    },
    shippingLines: [
      {
        title: service.title,
        code: service.code,
        priceSet: money(shipping),
        taxLines: Array.from(shippingTaxes.values(), ({ tax, amount }) => taxLine(tax, amount))
      }
    ],
    lineItems: originals.flatMap((o) =>
      o.lineItems.nodes.map((l) => ({
        variantId: l.variant?.id,
        quantity: l.quantity,
        requiresShipping: true,
        taxable: l.taxable,
        priceSet: money(cents(l.originalUnitPriceSet)),
        taxLines: l.taxLines.map((t) => taxLine(t)),
        properties: [
          ...l.customAttributes.filter((a) => !a.key.startsWith("_")).map((a) => ({ name: a.key, value: a.value })),
          { name: "_mk_line", value: l.id }
        ]
      }))
    )
  }
}

// The reservation is persisted before the API call. A lost response must never cause another orderCreate.
export async function createOrder(admin: AdminQuery, job: Shipment, order: ReturnType<typeof shippingInput>) {
  const { orderCreate } = await request<{ orderCreate: { order: Identity | null; userErrors: { message: string }[] } }>(
    admin,
    create,
    { order }
  )
  if (!orderCreate.order && orderCreate.userErrors.length) {
    job.creatingOrder = false
    assertNoUserErrors(orderCreate.userErrors)
  }
  job.shippingOrder = verify(orderCreate.order, job)
  job.creatingOrder = false
}
export async function recoverOrder(admin: AdminQuery, job: Shipment) {
  const { orders } = await request<{ orders: { nodes: Identity[] } }>(admin, recover, {
    filter: 'source_identifier:"' + job.id + '"'
  })
  if (orders.nodes.length !== 1) {
    throw new Error("shippingOrder")
  }
  job.shippingOrder = verify(orders.nodes[0] ?? null, job)
  job.creatingOrder = false
}

async function read(admin: AdminQuery, job: Shipment) {
  if (!job.shippingOrder) {
    throw new Error("shippingOrder")
  }
  const { order } = await request<{ order: ShippingOrder | null }>(admin, status, { id: job.shippingOrder.id })
  if (!order || verify(order, job).id !== job.shippingOrder.id) {
    throw new Error("shippingOrder")
  }
  return order
}

export async function cancelOrder(admin: AdminQuery, job: Shipment) {
  if (job.creatingOrder) {
    await recoverOrder(admin, job)
  }
  if (!job.shippingOrder) {
    return true
  }
  const order = await read(admin, job)
  if (order.cancelledAt) {
    return true
  }
  if (
    order.edited ||
    order.displayFulfillmentStatus !== "UNFULFILLED" ||
    order.fulfillments.some((f) => f.status !== "CANCELLED")
  ) {
    throw new Error("dispatched")
  }
  if (!job.cancelRequested) {
    const { orderCancel } = await request<{
      orderCancel: { job: { id: string } | null; orderCancelUserErrors: { message: string }[] }
    }>(admin, cancel, { id: order.id })
    assertNoUserErrors(orderCancel.orderCancelUserErrors)
    if (!orderCancel.job) {
      throw new Error("cancel")
    }
    job.cancelRequested = true
  }
  return Boolean((await read(admin, job)).cancelledAt)
}

export async function nextParcel(admin: AdminQuery, job: Shipment, loadOriginals: () => Promise<Source[]>) {
  const order = await read(admin, job)
  if (
    order.cancelledAt ||
    order.edited ||
    !order.fulfillmentOrders.nodes.length ||
    order.fulfillmentOrders.nodes.some((f) => f.assignedLocation.location?.id !== job.settings.verificationLocation)
  ) {
    throw new Error("changed")
  }
  // Match actual fulfilled quantities by original line, including repeated variants on different orders.
  const shipped = new Map<string, { quantity: number; tracking: string; variant: string; parcelId: string }>()
  for (const f of order.fulfillments) {
    if (f.status !== "SUCCESS") {
      continue
    }
    const tracking = f.trackingInfo[0]?.number?.trim()
    const { fulfillment } = await request<{ fulfillment: Pick<Parcel, "fulfillmentLineItems"> }>(admin, items, {
      id: f.id
    })
    if (!tracking || f.trackingInfo.length !== 1 || fulfillment.fulfillmentLineItems.pageInfo.hasNextPage) {
      throw new Error("tracking")
    }
    for (const { quantity, lineItem } of fulfillment.fulfillmentLineItems.nodes) {
      const id = lineItem.customAttributes.find((a) => a.key === "_mk_line")?.value
      if (!id || shipped.has(id) || !lineItem.variant) {
        throw new Error("tracking")
      }
      shipped.set(id, { quantity, tracking, variant: lineItem.variant.id, parcelId: f.id })
    }
  }
  if (!shipped.size && order.displayFulfillmentStatus !== "FULFILLED") {
    if (
      job.orders.some((row) => row.sent || row.pendingTracking) ||
      order.fulfillments.some((f) => f.status === "CANCELLED")
    ) {
      throw new Error("tracking")
    }
    return null
  }
  const originals = await loadOriginals()
  const ids: string[] = []
  let tracking = ""
  const corrections: { index: number; number: string }[] = []
  const parcels = new Map<string, string>()
  for (const [i, original] of originals.entries()) {
    const row = job.orders[i]
    if (!row) {
      throw new Error("tracking")
    }
    const lines = original.lineItems.nodes
    const first = shipped.get(lines[0]?.id ?? "")
    const number = first?.tracking
    if (
      !number ||
      !lines.every((l) => {
        const unit = shipped.get(l.id)
        return (
          unit?.tracking === number &&
          unit.parcelId === first.parcelId &&
          unit.variant === l.variant?.id &&
          unit.quantity === l.quantity
        )
      })
    ) {
      if (
        row.sent ||
        row.pendingTracking ||
        lines.some((l) => shipped.has(l.id)) ||
        order.displayFulfillmentStatus === "FULFILLED"
      ) {
        throw new Error("tracking")
      }
      continue
    }
    if (row.parcelId && row.parcelId !== first.parcelId) {
      throw new Error("tracking")
    }
    parcels.set(original.id, first.parcelId)
    if (row.sent) {
      corrections.push({ index: i, number })
      continue
    }
    if (row.pendingTracking && row.pendingTracking !== number) {
      throw new Error("tracking")
    }
    if (!tracking || tracking === number) {
      ids.push(original.id)
      tracking = number
    }
  }
  if (!ids.length && !corrections.length && order.displayFulfillmentStatus === "FULFILLED") {
    throw new Error("tracking")
  }
  return { tracking, ids, originals, corrections, parcels }
}
