import { and, eq, sql } from "drizzle-orm"
import { database } from "./db"
import { deliveries, restockChecks, restockRequests as requests, rounds, restockSettings } from "./db/schema"
import { recordMergeReceipt } from "./orderMerge/delivery"
import { deliverySecret } from "./resend"
import { reconcileRound, normalizeEmail, pauseRound, sendRestockAlerts, variantGid } from "./restock"
import { fetchVariants } from "./restockCatalog"
import { runRestockChecks } from "./restockChecks"
import { deliveryEvidence } from "./restockRequests"
import { roundCapacity } from "./restockRounds"
import { shopSender } from "./sender"
import type { Env } from "./shopify"

export async function restockActivity(env: Env, shop: string) {
  const db = database(env)
  const [checks, collection, secret, sender, settings, history, { evidence, incompleteEvidence }] = await Promise.all([
    db.select().from(restockChecks).where(eq(restockChecks.shop, shop)).get(),
    db
      .select({ id: requests.id })
      .from(requests)
      .where(eq(requests.shop, shop))
      .limit(1)
      .all()
      .then(() => true),
    deliverySecret(env),
    shopSender(env, shop),
    db.select({ shop: restockSettings.shop }).from(restockSettings).where(eq(restockSettings.shop, shop)).get(),
    db.select().from(rounds).where(eq(rounds.shop, shop)),
    deliveryEvidence(env, shop)
  ])
  return {
    sender: sender?.verified ? `${sender.mailbox}@${sender.domain}` : env.DEFAULT_SENDER,
    verified: sender?.verified ?? false,
    configured: !!settings,
    checks: checks?.history ?? [],
    collection,
    tracking: !!secret || evidence.some((e) => e.delivered || e.bounced),
    rounds: history,
    evidence,
    incompleteEvidence
  }
}

function importRow(input: unknown) {
  if (!input || typeof input !== "object") {
    return null
  }
  const email = normalizeEmail(Reflect.get(input, "email"))
  const variantId = variantGid(Reflect.get(input, "variantId"))
  const date = Reflect.get(input, "requestedAt")
  const country = Reflect.get(input, "country")
  if (
    !email ||
    !variantId ||
    typeof date !== "string" ||
    !Number.isFinite(Date.parse(date)) ||
    Date.parse(date) > Date.now() ||
    typeof country !== "string" ||
    !/^([A-Z]{2})?$/.test(country)
  ) {
    return null
  }
  return { email, variantId, country, requestedAt: new Date(date) }
}
export async function restockAction(env: Env, shop: string, action: string, input: Record<string, unknown>) {
  const db = database(env)
  const bad = () => Response.json({ error: "invalid-request" }, { status: 400 })
  const { stock, market, recipients, source, rows, run } = input
  const variantId = variantGid(input.variantId)
  if (action === "checks") {
    return Response.json(await runRestockChecks(env, shop, variantId))
  }
  if (
    action === "resolve" &&
    input.confirmed === true &&
    typeof run === "string" &&
    Array.isArray(recipients) &&
    recipients.length &&
    recipients.length <= roundCapacity &&
    recipients.every(Number.isSafeInteger)
  ) {
    const round = await db
      .select()
      .from(rounds)
      .where(and(eq(rounds.shop, shop), eq(rounds.run, run), eq(rounds.status, "uncertain")))
      .get()
    if (!round) {
      return bad()
    }
    const held = await db
      .select({ id: requests.id })
      .from(requests)
      .where(and(eq(requests.shop, shop), eq(requests.claim, run)))
    if (held.length !== recipients.length || !held.every((r) => recipients.includes(r.id))) {
      return bad()
    }
    // Close uncertain attempts without re-queuing anyone or claiming a delivery.
    await db
      .update(requests)
      .set({ status: "failed", claim: null, claimedAt: null, failure: "Delivery unconfirmed", reviewed: true })
      .where(
        and(
          eq(requests.shop, shop),
          eq(requests.claim, run),
          sql`not exists (select 1 from ${deliveries} where ${deliveries.requestId}=${requests.id} and ${deliveries.signup}=${requests.requestedAt})`
        )
      )
    await reconcileRound(env, run)
    return Response.json({ ok: true })
  }
  if (
    action === "send" &&
    variantId &&
    typeof market === "string" &&
    (stock === null || typeof stock === "number") &&
    Array.isArray(recipients) &&
    recipients.length &&
    recipients.length <= roundCapacity &&
    recipients.every(Number.isSafeInteger)
  ) {
    return Response.json(
      await sendRestockAlerts(env, shop, {
        variantIds: [variantId],
        approval: { stock, market, recipients, override: input.override === true }
      })
    )
  }
  if (action === "pause" && variantId && typeof market === "string" && typeof run === "string") {
    const changed = await pauseRound(env, shop, variantId, market, run)
    return Response.json({ paused: !!changed.length })
  }
  if (action === "review" && typeof input.id === "number") {
    await db
      .update(requests)
      .set({ reviewed: true })
      .where(and(eq(requests.shop, shop), eq(requests.id, input.id)))
    return Response.json({ ok: true })
  }
  if (typeof source !== "string" || !source || source.length > 250) {
    return bad()
  }
  if (action === "activate") {
    await db
      .update(requests)
      .set({ status: "waiting" })
      .where(and(eq(requests.shop, shop), eq(requests.source, source), eq(requests.status, "held")))
    return Response.json({ ok: true })
  }
  if (action !== "import" || !Array.isArray(rows) || !rows.length || rows.length > 1000) {
    return bad()
  }
  const parsed = rows.map(importRow).filter((row) => row !== null)
  if (parsed.length !== rows.length) {
    return bad()
  }
  const ids = [...new Set(parsed.map((row) => row.variantId))]
  const { variants } = await fetchVariants(env, shop, ids)
  const data = parsed.flatMap((row) => {
    const variant = variants.find((v) => v.id === row.variantId)
    return variant?.inventoryItem.id
      ? [
          {
            ...row,
            shop,
            source,
            productId: variant.product.id,
            inventoryItemId: variant.inventoryItem.id,
            status: "held" as const
          }
        ]
      : []
  })
  if (data.length !== parsed.length) {
    return bad()
  }
  const inserts = []
  for (let i = 0; i < data.length; i += 5) {
    inserts.push(
      db
        .insert(requests)
        .values(data.slice(i, i + 5))
        .onConflictDoNothing()
    )
  }
  const [first, ...rest] = inserts
  await db.batch([first, ...rest])
  return Response.json({ ok: true })
}

// Resend signs the original bytes. Verify the timestamp and any current v1 signature before reading the event.
export async function deliveryEvent(env: Env, request: Request) {
  const secret = await deliverySecret(env)
  const id = request.headers.get("svix-id")
  const time = request.headers.get("svix-timestamp")
  const signatures = request.headers.get("svix-signature")?.split(" ") ?? []
  const denied = () => new Response(null, { status: 401 })
  if (!secret || !id || !time || !/^\d+$/.test(time) || Math.abs(Date.now() / 1000 - Number(time)) > 300) {
    return denied()
  }
  const body = await request.text()
  const decode = (value: string) => Uint8Array.from(atob(value), (c) => c.charCodeAt(0))
  const key = await crypto.subtle.importKey(
    "raw",
    decode(secret.replace(/^whsec_/, "")),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"]
  )
  const bytes = new TextEncoder().encode(`${id}.${time}.${body}`)
  let valid = false
  for (const sig of signatures) {
    if (/^v1,[\w+/]{43}=$/.test(sig) && (await crypto.subtle.verify("HMAC", key, decode(sig.slice(3)), bytes))) {
      valid = true
      break
    }
  }
  if (!valid) {
    return denied()
  }
  const event: {
    type: string
    created_at: string
    data: { email_id: string; tags?: Record<string, string>; bounce?: { message?: string } }
  } = JSON.parse(body)
  const at = new Date(event.created_at)
  if (!Number.isFinite(at.getTime()) || !event.data?.email_id) {
    return new Response(null, { status: 400 })
  }
  if (event.data.tags?.order_merge) {
    await recordMergeReceipt(env, event.data.email_id, event.type)
    return new Response(null, { status: 204 })
  }
  const tag = /^(\d+)_([a-f0-9-]{36})$/.exec(event.data.tags?.restock ?? "")
  if (
    tag &&
    ["email.sent", "email.delivered", "email.bounced", "email.failed", "email.complained"].includes(event.type)
  ) {
    const db = database(env)
    const row = await db
      .select()
      .from(requests)
      .where(and(eq(requests.id, Number(tag[1])), eq(requests.claim, tag[2])))
      .get()
    if (row?.attemptedAt) {
      await db
        .insert(deliveries)
        .values({
          shop: row.shop,
          requestId: row.id,
          signup: row.requestedAt,
          submitted: row.attemptedAt,
          message: event.data.email_id
        })
        .onConflictDoNothing()
      await reconcileRound(env, tag[2])
    }
  }
  const complaint = event.type === "email.complained"
  const bounced = complaint || event.type === "email.bounced" || event.type === "email.failed"
  if (bounced || event.type === "email.delivered") {
    const updated = await database(env)
      .update(deliveries)
      .set(
        bounced
          ? { bounced: at, reason: complaint ? "Spam complaint" : (event.data.bounce?.message?.slice(0, 300) ?? null) }
          : { delivered: at }
      )
      .where(
        and(
          eq(deliveries.message, event.data.email_id),
          bounced ? sql`${deliveries.bounced} is null` : sql`${deliveries.delivered} is null`
        )
      )
      .returning()
    if (bounced && updated.length) {
      const receipt = updated[0]
      const original = await database(env)
        .select({ email: requests.email })
        .from(requests)
        .where(and(eq(requests.shop, receipt.shop), eq(requests.id, receipt.requestId)))
        .get()
      if (original) {
        await database(env)
          .update(requests)
          .set({ status: "failed", failure: receipt.reason ?? "Delivery failed", reviewed: false })
          .where(
            and(
              eq(requests.shop, receipt.shop),
              eq(requests.email, original.email),
              sql`${requests.status} in ('held','waiting')`
            )
          )
      }
    }
    if (
      !updated.length &&
      tag &&
      Date.now() - at.getTime() < 10000 &&
      !(await database(env)
        .select({ message: deliveries.message })
        .from(deliveries)
        .where(eq(deliveries.message, event.data.email_id))
        .get())
    ) {
      return new Response(null, { status: 503 })
    }
  }
  return new Response(null, { status: 204 })
}
