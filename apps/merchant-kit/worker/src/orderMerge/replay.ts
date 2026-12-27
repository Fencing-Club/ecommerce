import { groups, reasons, refundPlan, scheduleTime, type Settings, type Purchase } from "../../../shared/orderMerge"
import { purchase, cents, type Source } from "./shopifyOrders"

function paidAt(n: Source) {
  const charges = (n.transactions ?? [])
    .filter((t) => t.status === "SUCCESS" && ["CAPTURE", "SALE"].includes(t.kind))
    .sort((a, b) => Date.parse(a.processedAt) - Date.parse(b.processedAt))
  const total = cents(n.netPaymentSet) + cents(n.totalRefundedSet)
  let sum = 0
  for (const t of charges) {
    sum += cents(t.amountSet)
    if (total > 0 && sum >= total) {
      return Date.parse(t.processedAt)
    }
  }
  return null
}
function decisionTime(s: Settings, first: number, last: number, zone: string) {
  if (s.timing === "delay") {
    return Math.max(first + s.minutes * 60000, last)
  }
  if (s.timing === "immediate" || scheduleTime(s, first, last, zone) !== null) {
    return last
  }
  // Step through real instants so DST transitions and non-integral UTC offsets keep the store's wall clock.
  const clock = new Intl.DateTimeFormat("en-GB", { timeZone: zone, minute: "2-digit", second: "2-digit" })
  const parts = clock.formatToParts(last)
  const part = (unit: string) => Number(parts.find((p) => p.type === unit)?.value ?? 0)
  const next = last - (part("minute") * 60 + part("second")) * 1000 - (last % 1000) + 3600000
  for (let time = next; time < last + 64 * 86400000; time += 3600000) {
    if (scheduleTime(s, first, time, zone) !== null) {
      return time
    }
  }
  return last
}
function ended(n: Source) {
  return Math.min(
    ...[
      n.closedAt,
      n.cancelledAt,
      ...n.fulfillments.filter((f) => f.status !== "CANCELLED").map((f) => f.createdAt)
    ].flatMap((t) => (t ? [Date.parse(t)] : []))
  )
}
// Keep historical evidence separate from the live eligibility check. A later shipment doesn't prove when picking began.
export async function replay(records: Source[], s: Settings, zone: string) {
  const raw = new Map(records.map((n) => [n.id, n]))
  const orders = await Promise.all(records.map((n) => purchase(n)))
  const items = []
  for (const account of groups(orders, true)) {
    const compatible = groups(account)
    const included = new Set(compatible.flat().map((o) => o.id))
    const leftover = account.filter((o) => !included.has(o.id))
    if (leftover.length) {
      compatible.push(
        leftover.length === 1 && account[0]
          ? [account.find((o) => o !== leftover[0]) ?? account[0], ...leftover]
          : leftover
      )
    }
    for (const batch of compatible) {
      let pending: Purchase[] = []
      for (const [i, order] of batch.entries()) {
        pending.push(order)
        if (pending.length < 2) {
          continue
        }
        const originals = pending.flatMap((o) => raw.get(o.id) ?? [])
        const paid = originals.map(paidAt)
        const times = pending.map((o, j) => Math.max(o.created, paid[j] ?? 0))
        const at = decisionTime(s, Math.min(...times), Math.max(...times), zone)
        const next = batch[i + 1]
        const stopped = originals.map((n) => ended(n) <= at)
        if (next && next.created <= at && !stopped.some(Boolean) && pending.length < 20) {
          continue
        }
        const uncertain = new Set<string>()
        const projected = await Promise.all(
          originals.map(async (n, k) => {
            if (stopped[k]) {
              return purchase(n)
            }
            if (!paid[k]) {
              uncertain.add("Payment time unavailable.")
            }
            if (!n.fulfillments.length && !n.closedAt && !n.cancelledAt) {
              return purchase(n)
            }
            uncertain.add("Picking and routing times unavailable.")
            const restored = {
              ...n,
              closed: false,
              cancelledAt: null,
              displayFulfillmentStatus: "UNFULFILLED",
              fulfillments: [],
              fulfillmentOrders: {
                nodes: n.fulfillmentOrders.nodes.map((f) => ({
                  ...f,
                  status: f.status === "CLOSED" ? "OPEN" : f.status,
                  lineItems: {
                    nodes: f.lineItems.nodes.map((l) => ({
                      ...l,
                      remainingQuantity: n.lineItems.nodes.find((item) => item.id === l.lineItem.id)?.quantity ?? 0
                    }))
                  }
                }))
              }
            }
            return purchase(restored)
          })
        )
        const issues = reasons(projected, s, at, zone)
        if (stopped.some(Boolean)) {
          issues.unshift("An order had already closed, shipped or been canceled.")
        }
        if (refundPlan(projected, s).reduce((a, b) => a + b, 0) > s.autoCap) {
          uncertain.add("The refund needs approval.")
        }
        const outcome = uncertain.size ? "Needs review" : "Would merge"
        items.push({
          orders: pending.map(({ id, name }) => ({ id, name })),
          status: issues.length ? "Excluded" : outcome,
          reason:
            issues.join(" ") || Array.from(uncertain).join(" ") || "Passed the selected rules at the scheduled time."
        })
        pending = issues.length ? pending.filter((o, j) => !stopped[j] && o === order) : []
      }
    }
  }
  return items
}
