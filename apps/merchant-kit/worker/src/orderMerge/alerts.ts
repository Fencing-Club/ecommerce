import { and, eq, gte } from "drizzle-orm"
import {
  alertsEnabled,
  dayAt,
  defaults,
  needsAttention,
  scheduleTime,
  type StaffAlerts,
  validAlertEmail
} from "../../../shared/orderMerge"
import { database } from "../db"
import { mergePolicies, mergeShipments } from "../db/schema"
import { fromHeader, shopSender } from "../sender"
import { currentShopEvent, shopDomain, type Env } from "../shopify"
import { sendTracked } from "./delivery"
import { staffEmail } from "./staffEmail"

// A browser cannot choose a delivery window or turn on alerts for older orders.
export function staffPreferences(next: StaffAlerts, previous: StaffAlerts, now: number, zone: string): StaffAlerts {
  const { email, failures, successes, weekly } = next
  const choices = { email, failures, successes, weekly }
  if (!alertsEnabled(choices)) {
    return choices
  }
  const unchanged =
    previous.email === email &&
    previous.failures === failures &&
    previous.successes === successes &&
    previous.weekly === weekly
  return { ...choices, since: unchanged && previous.since ? previous.since : now, zone }
}

const hour = 3600000
type Message = { shipment?: string; key: string; subject: string; html: string }
export async function notifyStaff(env: Env, policy: typeof mergePolicies.$inferSelect, now: number) {
  const {
    shop,
    settings: { staff }
  } = policy
  const { since, zone } = staff
  if (!since || !zone || !shopDomain.test(shop) || !alertsEnabled(staff) || !validAlertEmail(staff)) {
    return
  }
  const monday =
    staff.weekly && scheduleTime({ ...defaults, timing: "weekly", hour: 9, day: 1 }, now, now, zone) !== null
  if (!monday && !staff.failures && !staff.successes) {
    return
  }
  const db = database(env)
  const cutoff = Math.max(since, now - 23 * hour)
  const rows = await db
    .select({ job: mergeShipments.record })
    .from(mergeShipments)
    .where(
      and(
        eq(mergeShipments.shop, shop),
        gte(mergeShipments.updated, monday ? Math.max(since, now - 8 * 24 * hour) : cutoff)
      )
    )
  const messages: Message[] = []
  const render = (alert: Parameters<typeof staffEmail>[4]) =>
    staffEmail(shop, env.SHOPIFY_CLIENT_ID, env.app?.origin ?? env.SERVICE_ORIGIN, now, alert)
  if (monday) {
    const end = dayAt(now, zone)
    const start = new Date(Date.parse(end) - 7 * 24 * hour).toISOString().slice(0, 10)
    const weekly = rows.filter(
      ({ job }) => job.created >= since && dayAt(job.created, zone) >= start && dayAt(job.created, zone) < end
    )
    const ready = weekly.filter(
      ({ job }) => job.shippingOrder && ["packing", "shipped"].includes(job.stage) && !needsAttention(job)
    )
    const attention = weekly.filter(({ job }) => needsAttention(job))
    messages.push({
      key: "week-" + end,
      ...render({ type: "weekly", ready: ready.length, attention: attention.length })
    })
  }
  for (const { job } of rows) {
    if (job.updated < cutoff || (job.busyUntil ?? 0) > now) {
      continue
    }
    if (needsAttention(job)) {
      if (staff.failures) {
        messages.push({
          shipment: job.id,
          key: "check-" + job.id + "-" + job.version,
          ...render({ type: "attention", job })
        })
      }
    } else if (
      staff.successes &&
      job.created >= cutoff &&
      job.shippingOrder &&
      ["packing", "shipped"].includes(job.stage)
    ) {
      messages.push({
        shipment: job.id,
        key: "ready-" + job.id,
        ...render({ type: "ready", job })
      })
    }
  }
  // Keep staff email separate from customer confirmations. No names, addresses or order data in receipt keys.
  let sender
  let sent = 0
  for (const message of messages) {
    const key = "merge-staff-" + shop + "-" + since + "-" + message.key
    if (await env.TOKENS.get(key, "json")) {
      continue
    }
    sender ??= await shopSender(env, shop)
    if (!sender?.verified || !(await currentShopEvent(env, shop, since))) {
      return
    }
    const current = await db
      .select({ revision: mergePolicies.revision })
      .from(mergePolicies)
      .where(eq(mergePolicies.shop, shop))
      .get()
    if (current?.revision !== policy.revision) {
      return
    }
    await sendTracked(
      env,
      shop,
      "Staff",
      {
        from: fromHeader(env, { ...sender, fromName: "Order Merge" }, "Order Merge"),
        to: staff.email,
        subject: message.subject,
        html: message.html
      },
      key,
      message.shipment
    )
    // The provider also deduplicates concurrent submissions and retries following an interrupted write.
    await env.TOKENS.put(key, "true", { expirationTtl: 48 * 3600 })
    if (++sent >= 10) {
      return
    }
  }
}
