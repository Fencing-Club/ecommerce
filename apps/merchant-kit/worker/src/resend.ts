// Resend, which sends the app's email from each shop's own domain. One Resend account serves every shop: each shop
// adds and verifies its domain from the app's Settings page. See docs/emails.md.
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
  headers?: Record<string, string>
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

/** A domain already in the Resend account, found by name, or null. */
export async function findDomain(env: Env, name: string) {
  const { data } = await resend<{ data: { id: string; name: string }[] }>(env, "/domains", { method: "GET" })
  const found = data.find((domain) => domain.name === name)
  return found ? getDomain(env, found.id) : null
}

export const getDomain = (env: Env, id: string) =>
  resend<ResendDomain>(env, `/domains/${encodeURIComponent(id)}`, { method: "GET" })

/** Asks Resend to check the domain's DNS records again. The check runs in the background. */
export const verifyDomain = (env: Env, id: string) =>
  resend<unknown>(env, `/domains/${encodeURIComponent(id)}/verify`, { method: "POST" })

export const deleteDomain = (env: Env, id: string) =>
  resend<unknown>(env, `/domains/${encodeURIComponent(id)}`, { method: "DELETE" })

/** Resend takes up to this many messages in one batch. */
export const batchSize = 100

/**
 * Sends up to 100 messages in one request. The idempotency key makes a repeat of the same batch within a day, such as
 * a webhook Shopify sends twice, send nothing new.
 */
export async function sendBatch(env: Env, emails: readonly OutgoingEmail[], idempotencyKey: string) {
  await resend<unknown>(env, "/emails/batch", {
    method: "POST",
    headers: { "idempotency-key": idempotencyKey },
    body: emails.map(({ replyTo, ...email }) => ({ ...email, to: [email.to], reply_to: replyTo }))
  })
}
