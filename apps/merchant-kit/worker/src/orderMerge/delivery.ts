import type { MergeDelivery } from "../../../shared/orderMerge"
import { isRecord } from "../../../shared/valueGuards"
import { sendBatch, type OutgoingEmail } from "../resend"
import type { Env } from "../shopify"

const ttl = { expirationTtl: 30 * 86400 }
type Kind = MergeDelivery["kind"]
const prefix = (shop: string, kind: Kind) => "merge-mail:" + shop + ":" + kind + ":"

// Store no address, content or raw provider error. A logging outage must never turn
// an accepted message into a resend. Reverse timestamps let KV list the latest first.
export async function recordAttempt(
  env: Env,
  shop: string,
  kind: Kind,
  status: MergeDelivery["status"],
  shipment?: string,
  receipt?: string
) {
  const at = Date.now()
  const key = prefix(shop, kind) + (9999999999999 - at) + "-" + crypto.randomUUID()
  try {
    await env.TOKENS.put(key, JSON.stringify({ at, status, shipment, receipt }), ttl)
  } catch {
    console.warn("Order Merge could not record email activity")
  }
}
export async function sendTracked(
  env: Env,
  shop: string,
  kind: Kind,
  email: OutgoingEmail,
  key: string,
  shipment?: string
) {
  const feature = { Customer: "merge", Staff: "mergeStaff", Test: "test" } as const
  try {
    const [receipt] = await sendBatch(
      env,
      shop,
      feature[kind],
      [{ ...email, tags: [...(email.tags ?? []), { name: "order_merge", value: kind }] }],
      key
    )
    await recordAttempt(env, shop, kind, "Submitted", shipment, receipt?.id)
  } catch (error) {
    await recordAttempt(env, shop, kind, "Unconfirmed", shipment)
    throw error
  }
}

// Only called after signature verification. Separate keys preserve failures on late
// delivery or duplicate events, even if a receipt arrives before the API response.
export async function recordMergeReceipt(env: Env, receipt: string, type: string) {
  const failed = ["email.failed", "email.bounced", "email.complained"].includes(type)
  if (failed || type === "email.delivered") {
    await env.TOKENS.put("merge-status:" + receipt + (failed ? ":failed" : ":delivered"), "true", ttl)
  }
}

export async function deliveryHistory(env: Env, shop: string, kind: Kind) {
  const list = await env.TOKENS.list({ prefix: prefix(shop, kind), limit: 12 })
  const entries = await Promise.all(
    list.keys.slice(0, 12).map(async ({ name }): Promise<MergeDelivery | null> => {
      const item = await env.TOKENS.get(name, "json")
      if (!isRecord(item) || typeof item.at !== "number") {
        return null
      }
      const row: MergeDelivery = {
        at: item.at,
        kind,
        shipment: typeof item.shipment === "string" ? item.shipment : undefined,
        status: "Unconfirmed"
      }
      if (item.status === "Check recipient" || item.status === "Check sender" || item.status === "Submitted") {
        row.status = item.status
      }
      if (typeof item.receipt === "string") {
        const key = "merge-status:" + item.receipt
        if (await env.TOKENS.get(key + ":failed", "json")) {
          row.status = "Failed"
        } else if (await env.TOKENS.get(key + ":delivered", "json")) {
          row.status = "Delivered"
        }
      }
      return row
    })
  )
  return entries.filter((row) => row !== null).sort((a, b) => b.at - a.at)
}
