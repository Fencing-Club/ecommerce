// Resend, which sends the app's email from each shop's own domain. One Resend account serves every shop: each shop
// adds and verifies its domain from the app's Settings page. See docs/emails.md.
import { and, eq, gt, sql } from "drizzle-orm"
import { appKey } from "./apps"
import { database } from "./db"
import { deliveryWindows } from "./db/schema"
import type { Env } from "./shopify"

const resendApi = "https://api.resend.com"

/** A domain's state in Resend. Only a verified domain can send. */
export type DomainStatus = "not_started" | "pending" | "verified" | "failed" | "temporary_failure"

/** A DNS record the shop adds so Resend can verify the domain and sign its mail. */
export type DnsRecord = {
  record: string
  name: string
  type: string
  value: string
  priority?: number
  status: DomainStatus
}

export type ResendDomain = { id: string; name: string; status: DomainStatus; records: DnsRecord[] }

/** One message, sent from a shop's verified domain. */
export type OutgoingEmail = {
  from: string
  to: string
  replyTo?: string
  subject: string
  html: string
  text?: string
  headers?: Record<string, string>
  tags?: { name: string; value: string }[]
}

/** Resend refused a request; `status` is its HTTP status and the message is Resend's. */
export class ResendError extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message)
  }
}

/**
 * Whether Resend refused a message for good, such as a malformed address. Anything else, such as an outage, a rate
 * limit or a domain that lost its verification, can work later.
 */
export const isRefused = (error: unknown) =>
  error instanceof ResendError && (error.status === 400 || error.status === 422)

async function resend<Data>(env: Env, path: string, init: { method: string; body?: unknown; headers?: HeadersInit }) {
  const response = await fetch(`${resendApi}${path}`, {
    method: init.method,
    headers: {
      authorization: `Bearer ${env.RESEND_API_KEY}`,
      "content-type": "application/json",
      ...init.headers
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body)
  })
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null)
    const message =
      typeof body === "object" && body !== null && "message" in body && typeof body.message === "string"
        ? body.message
        : `Resend answered ${response.status}`
    throw new ResendError(response.status, message)
  }
  const data: Data = await response.json()
  return data
}

/** Adds a domain to the Resend account, with tracking off: alerts carry no tracking pixels or rewritten links. */
export const createDomain = (env: Env, name: string) =>
  resend<ResendDomain>(env, "/domains", { method: "POST", body: { name, open_tracking: false, click_tracking: false } })

export const getDomain = (env: Env, id: string) =>
  resend<ResendDomain>(env, `/domains/${encodeURIComponent(id)}`, { method: "GET" })

/** Asks Resend to check the domain's DNS records again. The check runs in the background. */
export const verifyDomain = (env: Env, id: string) =>
  resend<unknown>(env, `/domains/${encodeURIComponent(id)}/verify`, { method: "POST" })

export const deleteDomain = (env: Env, id: string) =>
  resend<unknown>(env, `/domains/${encodeURIComponent(id)}`, { method: "DELETE" })

/**
 * Sends up to 100 messages in one request. The idempotency key makes a repeat of the same batch within a day, such as
 * an event the queue delivers twice, send nothing new.
 */
async function submit(env: Env, emails: readonly OutgoingEmail[], idempotencyKey: string) {
  const result = await resend<{ data: { id: string }[] }>(env, "/emails/batch", {
    method: "POST",
    headers: { "idempotency-key": idempotencyKey },
    body: emails.map(({ replyTo, ...email }) => ({ ...email, to: [email.to], reply_to: replyTo }))
  })
  if (result.data?.length !== emails.length || !result.data.every((m) => m.id)) {
    throw new Error("Missing email submission receipts")
  }
  return result.data
}

// Separate allowances keep imports out of the order and issue-alert queues.
const limits = { restock: 1000, vacation: 500, issues: 20, test: 10, merge: 200, mergeStaff: 200 }
type Feature = keyof typeof limits
const windowMs = 60000
const maxFailures = 5
export async function delayedFeatures(env: Env, shop: string, now = Date.now()) {
  const rows = await database(env)
    .select()
    .from(deliveryWindows)
    .where(and(eq(deliveryWindows.shop, shop), gt(deliveryWindows.until, new Date(now))))
  return Object.entries(limits).flatMap(([feature, limit]) =>
    rows.some((row) => row.feature === appKey(env, feature) && (row.attempted >= limit || row.failures >= maxFailures))
      ? [feature]
      : []
  )
}

export async function sendBatch(
  env: Env,
  shop: string,
  feature: Feature,
  emails: readonly OutgoingEmail[],
  idempotencyKey: string
) {
  if (!emails.length || emails.length > Math.min(100, limits[feature])) {
    throw new ResendError(400, "Invalid batch size")
  }
  const db = database(env)
  const now = Date.now()
  const until = new Date(now + windowMs)
  const expired = sql`${deliveryWindows.until}<=${now}`
  const [reservation] = await db
    .insert(deliveryWindows)
    .values({ shop, feature: appKey(env, feature), attempted: emails.length, until })
    .onConflictDoUpdate({
      target: [deliveryWindows.shop, deliveryWindows.feature],
      set: {
        until: sql`case when ${expired} then ${until.getTime()} else ${deliveryWindows.until} end`,
        attempted: sql`case when ${expired} then 0 else ${deliveryWindows.attempted} end + ${emails.length}`,
        failures: sql`case when ${expired} then 0 else ${deliveryWindows.failures} end`
      },
      setWhere: sql`${expired} or (${deliveryWindows.attempted}+${emails.length}<=${limits[feature]} and ${deliveryWindows.failures}<${maxFailures})`
    })
    .returning()
  if (!reservation) {
    throw new ResendError(429, "Delivery delayed for this store")
  }
  try {
    return await submit(env, emails, appKey(env, idempotencyKey))
  } catch (error) {
    if (!isRefused(error)) {
      await db
        .update(deliveryWindows)
        .set({ failures: sql`${deliveryWindows.failures}+1` })
        .where(
          and(
            eq(deliveryWindows.shop, shop),
            eq(deliveryWindows.feature, appKey(env, feature)),
            eq(deliveryWindows.until, reservation.until)
          )
        )
    }
    throw error
  }
}

const key = "restock:resend"
const events = ["email.sent", "email.delivered", "email.bounced", "email.failed"]
type Hook = { id: string; endpoint: string; events: string[]; status: string; signing_secret: string }

export async function deliverySecret(env: Env) {
  if (env.RESEND_WEBHOOK_SECRET) {
    return env.RESEND_WEBHOOK_SECRET
  }
  if (env.RESTOCK_DELIVERY_EVENTS !== "enabled") {
    return null
  }
  const stored = await env.TOKENS.get(key, "json")
  return typeof stored === "string" ? stored : null
}

/** Only the scheduled production Worker manages this exact endpoint. Never replace an existing subscription. */
export async function connectDeliveryEvents(env: Env) {
  if (env.RESEND_WEBHOOK_SECRET || env.RESTOCK_DELIVERY_EVENTS !== "enabled") {
    return
  }
  const origin = env.SERVICE_ORIGIN
  if (!origin?.startsWith("https://") || new URL(origin).origin !== origin) {
    throw new Error("Configure the shared HTTPS delivery origin")
  }
  const endpoint = origin + "/webhooks/resend"
  let path = "/webhooks?limit=100"
  let match: Hook | undefined
  while (path) {
    const page: { data: Hook[]; has_more: boolean } = await resend(env, path, { method: "GET" })
    match = page.data.find((h) => h.endpoint === endpoint)
    if (match || !page.has_more) {
      break
    }
    const last = page.data.at(-1)
    if (!last) {
      throw new Error("Incomplete webhook list")
    }
    path = "/webhooks?limit=100&after=" + encodeURIComponent(last.id)
  }
  if (match && (match.status !== "enabled" || !events.every((event) => match.events.includes(event)))) {
    await env.TOKENS.delete(key)
    throw new Error("Check the existing restock webhook subscription")
  }
  const hook = match
    ? await resend<Hook>(env, "/webhooks/" + encodeURIComponent(match.id), { method: "GET" })
    : await resend<Hook>(env, "/webhooks", {
        method: "POST",
        body: { endpoint, events: [...events, "email.complained"] }
      })
  if (!hook.signing_secret?.startsWith("whsec_") || (match && hook.endpoint !== endpoint)) {
    throw new Error("Missing delivery signing secret")
  }
  await env.TOKENS.put(key, JSON.stringify(hook.signing_secret), { expirationTtl: 3 * 3600 })
}
