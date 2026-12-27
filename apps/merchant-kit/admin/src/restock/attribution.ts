import { type AdminQuery, request } from "../../../shared/adminApi"
import { day, type Desk, type Entry } from "./model"

type Money = { shopMoney: { amount: string; currencyCode: string } }
type Line = {
  id: string
  variant: { id: string } | null
  quantity: number
  currentQuantity: number
  priceAfterAllDiscountsBeforeTaxesSet: Money
}
type Connection<T> = { nodes: T[]; pageInfo: { hasNextPage: boolean; endCursor?: string | null } }
type RefundedLine = { lineItem: { id: string }; subtotalSet: Money }
type Order = {
  id: string
  name: string
  createdAt: string
  email: string | null
  cancelledAt: string | null
  test: boolean
  displayFinancialStatus: string
  lineItems: Connection<Line>
  refunds: {
    createdAt: string
    id: string
    refundLineItems: Connection<RefundedLine>
  }[]
}
export type Sale = {
  id: string
  name: string
  date: string
  entry: Entry
  delivered: string
  units: number
  net: number
  refund: number
  refundedAt?: string
  quantity: number
}
export const total = (rows: Sale[]) => ({
  orders: new Set(rows.map((row) => row.id)).size,
  units: rows.reduce((sum, row) => sum + row.units, 0),
  net: rows.reduce((sum, row) => sum + row.net, 0),
  refund: rows.reduce((sum, row) => sum + row.refund, 0)
})
const calendars = new Map<string, Intl.DateTimeFormat>()
export function dateKey(time: number, zone: string) {
  const calendar = calendars.get(zone) ?? new Intl.DateTimeFormat("sv-SE", { timeZone: zone })
  calendars.set(zone, calendar)
  return calendar.format(time)
}
export function matches(orders: Order[], desk: Desk) {
  const sales = new Map<string, Sale>()
  const seen = new Set<string>()
  const entries = new Map(desk.entries.map((r) => [r.id, r]))
  const byCustomer = new Map<string, Desk["activity"]["evidence"]>()
  for (const event of desk.activity.evidence) {
    const entry = entries.get(event.id)
    if (!event.delivered || event.bounced || !entry) {
      continue
    }
    const key = entry.email + "|" + entry.variantId
    const history = byCustomer.get(key) ?? []
    history.push(event)
    byCustomer.set(key, history)
  }
  for (const history of byCustomer.values()) {
    history.sort((a, b) => Date.parse(b.delivered ?? "") - Date.parse(a.delivered ?? ""))
  }
  for (const order of orders) {
    if (
      order.cancelledAt ||
      order.test ||
      !order.email ||
      !["PAID", "PARTIALLY_REFUNDED", "REFUNDED"].includes(order.displayFinancialStatus)
    ) {
      continue
    }
    if (order.lineItems.pageInfo.hasNextPage || order.refunds.some((r) => r.refundLineItems.pageInfo.hasNextPage)) {
      throw new Error("Incomplete order")
    }
    for (const line of order.lineItems.nodes) {
      if (!line.variant || seen.has(line.id)) {
        continue
      }
      const key = order.email.trim().toLowerCase() + "|" + line.variant.id
      const alert = byCustomer.get(key)?.find((e) => {
        const elapsed = Date.parse(order.createdAt) - Date.parse(e.delivered ?? "")
        return elapsed >= 0 && elapsed <= 7 * day
      })
      const entry = alert && entries.get(alert.id)
      if (!entry || !alert?.delivered) {
        continue
      }
      const money = line.priceAfterAllDiscountsBeforeTaxesSet.shopMoney
      if (money.currencyCode !== desk.shop.currencyCode) {
        throw new Error("Shop currency changed")
      }
      const refunds = order.refunds.flatMap((r) =>
        r.refundLineItems.nodes
          .filter((x) => x.lineItem.id === line.id)
          .map((x) => ({ date: r.createdAt, amount: Number(x.subtotalSet.shopMoney.amount) }))
      )
      seen.add(line.id)
      const match = order.id + "|" + entry.id
      const existing = sales.get(match)
      const lastRefund = [existing?.refundedAt, ...refunds.map((r) => r.date)]
        .filter((d) => d !== undefined)
        .sort()
        .at(-1)
      sales.set(match, {
        id: order.id,
        name: order.name,
        date: order.createdAt,
        entry: { ...entry, requestedAt: alert.signup },
        delivered: alert.delivered,
        quantity: (existing?.quantity ?? 0) + line.quantity,
        units: (existing?.units ?? 0) + line.currentQuantity,
        net: (existing?.net ?? 0) + Number(money.amount),
        refund: refunds.reduce((n, r) => n + r.amount, existing?.refund ?? 0),
        refundedAt: lastRefund
      })
    }
  }
  return [...sales.values()]
}

const lineFields =
  "id variant{id} quantity currentQuantity priceAfterAllDiscountsBeforeTaxesSet{shopMoney{amount currencyCode}}"
const refundFields = "lineItem{id} subtotalSet{shopMoney{amount currencyCode}}"
async function complete<T>(query: AdminQuery, id: string, connection: Connection<T>, kind: "Order" | "Refund") {
  const field = kind === "Order" ? "lineItems" : "refundLineItems"
  const fields = kind === "Order" ? lineFields : refundFields
  const cursors = new Set<string>()
  while (connection.pageInfo.hasNextPage) {
    const after = connection.pageInfo.endCursor
    if (!after || cursors.has(after)) {
      throw new Error("Missing order cursor")
    }
    cursors.add(after)
    const { node } = await request<{ node: { items: Connection<T> } }>(
      query,
      `query AlertItems($id:ID!, $after:String!){node(id:$id){... on ${kind}{items:${field}(first:100,after:$after){pageInfo{hasNextPage endCursor} nodes{${fields}}}}}}`,
      { id, after }
    )
    connection.nodes.push(...node.items.nodes)
    connection.pageInfo = node.items.pageInfo
  }
}

// Read current paid quantities and discounted pre-tax totals. A refund updates its original order date.
export async function loadSales(query: AdminQuery, desk: Desk) {
  if (desk.activity.incompleteEvidence) {
    throw new Error("Incomplete delivery coverage")
  }
  if (
    !desk.activity.evidence.some((e) => e.delivered && !e.bounced && Date.parse(e.delivered) >= desk.now - 38 * day)
  ) {
    return []
  }
  let after: string | null = null
  const cursors = new Set<string>()
  const sales: Sale[] = []
  const seen = new Set<string>()
  do {
    const page: { orders: { nodes: Order[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } } } =
      await request(
        query,
        `#graphql
 query AlertOrders($after:String,$filter:String!){
 orders(first:15,after:$after,query:$filter,sortKey:CREATED_AT,reverse:true){
 pageInfo{hasNextPage endCursor}
 nodes{id name email createdAt cancelledAt test displayFinancialStatus
 lineItems(first:8){pageInfo{hasNextPage endCursor} nodes{${lineFields}}}
 refunds{id createdAt refundLineItems(first:5){pageInfo{hasNextPage endCursor} nodes{${refundFields}}}}
 }}}
 `,
        { after, filter: "created_at:>=" + new Date(desk.now - 31 * day).toISOString() }
      )
    const unique: Order[] = []
    for (const order of page.orders.nodes) {
      if (seen.has(order.id)) {
        continue
      }
      seen.add(order.id)
      unique.push(order)
      if (order.email === undefined) {
        throw new Error("Order email unavailable")
      }
      await complete(query, order.id, order.lineItems, "Order")
      for (const refund of order.refunds) {
        await complete(query, refund.id, refund.refundLineItems, "Refund")
      }
    }
    sales.push(...matches(unique, desk))
    if (!page.orders.pageInfo.hasNextPage) {
      break
    }
    after = page.orders.pageInfo.endCursor
    if (!after || cursors.has(after)) {
      throw new Error("Incomplete order page")
    }
    cursors.add(after)
  } while (after)
  return sales
}
