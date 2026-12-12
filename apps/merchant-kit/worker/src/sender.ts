import { eq } from "drizzle-orm"
// Each shop's sending address: a domain the shop adds and verifies from the Settings page, and the name and mailbox
// its email comes from, or the app's own address until then. A domain belongs to the shop that added it, so one shop
// can never send as another. See docs/emails.md.
import { isValidFromName, isValidMailbox, normalizeMailbox } from "../../shared/sender"
import { database } from "./db"
import { senders } from "./db/schema"
import { createDomain, deleteDomain, getDomain, ResendError, verifyDomain } from "./resend"
import type { Env } from "./shopify"

export type Sender = typeof senders.$inferSelect

/** Why a sending address change was refused. The Settings page says each in its own words. */
export type SenderProblem = "invalid-domain" | "domain-taken" | "has-domain" | "no-domain" | "invalid-address"

export class SenderError extends Error {
  constructor(readonly problem: SenderProblem) {
    super(problem)
  }
}

export async function shopSender(env: Env, shop: string) {
  return (await database(env).select().from(senders).where(eq(senders.shop, shop)).get()) ?? null
}

/** A domain as staff type it, lowercased and checked, or null when it isn't a public domain name. */
export function normalizeDomain(value: unknown) {
  if (typeof value !== "string") {
    return null
  }
  const domain = value
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "")
    .replace(/\.$/, "")
  const labels = domain.split(".")
  const valid =
    domain.length <= 253 &&
    labels.length >= 2 &&
    labels.every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) &&
    !/^\d+$/.test(labels.at(-1) ?? "") &&
    !/(?:^|\.)(?:localhost|local|internal|myshopify\.com|workers\.dev)$/.test(domain)
  return valid ? domain : null
}

/**
 * Adds a sending domain for the shop to Resend, which gives the DNS records to add. A domain another shop holds is
 * refused, and so is one already in the Resend account that the app didn't add: adopting it would let a shop send as a
 * domain it never proved it controls.
 */
export async function addSendingDomain(env: Env, shop: string, value: unknown, now = Date.now()) {
  const domain = normalizeDomain(value)
  if (!domain) {
    throw new SenderError("invalid-domain")
  }
  if (await shopSender(env, shop)) {
    throw new SenderError("has-domain")
  }
  const db = database(env)
  if (await db.select().from(senders).where(eq(senders.domain, domain)).get()) {
    throw new SenderError("domain-taken")
  }
  const created = await createDomain(env, domain).catch((error: unknown) => {
    throw error instanceof ResendError && error.status < 500 && error.status !== 429
      ? new SenderError("domain-taken")
      : error
  })
  const [saved] = await db
    .insert(senders)
    .values({
      shop,
      domain,
      resendDomainId: created.id,
      verified: created.status === "verified",
      createdAt: new Date(now)
    })
    .onConflictDoNothing()
    .returning()
  if (!saved) {
    // Another request for this shop or this domain got there first.
    await deleteDomain(env, created.id)
    throw new SenderError((await shopSender(env, shop)) ? "has-domain" : "domain-taken")
  }
  return { sender: saved, status: created.status, records: created.records }
}

/**
 * The shop's sending address with Resend's current word on its domain and DNS records, or null without one. A domain
 * Resend no longer has, as after it was removed there or the app moved to another Resend account, is forgotten, so the
 * shop can add it again.
 */
export async function sendingDomainStatus(env: Env, shop: string) {
  const sender = await shopSender(env, shop)
  if (!sender) {
    return null
  }
  const domain = await getDomain(env, sender.resendDomainId).catch((error: unknown) => {
    if (error instanceof ResendError && error.status === 404) {
      return null
    }
    throw error
  })
  if (!domain) {
    await database(env).delete(senders).where(eq(senders.shop, shop))
    return null
  }
  const verified = domain.status === "verified"
  if (verified !== sender.verified) {
    await database(env).update(senders).set({ verified }).where(eq(senders.shop, shop))
  }
  return { sender: { ...sender, verified }, status: domain.status, records: domain.records }
}

/** Asks Resend to check the domain's DNS records again, then gives where it stands. */
export async function verifySendingDomain(env: Env, shop: string) {
  const sender = await shopSender(env, shop)
  if (!sender) {
    throw new SenderError("no-domain")
  }
  await verifyDomain(env, sender.resendDomainId)
  return sendingDomainStatus(env, shop)
}

/** Removes the shop's sending domain, from Resend too, so its email stops until it adds one again. */
export async function removeSendingDomain(env: Env, shop: string) {
  const sender = await shopSender(env, shop)
  if (!sender) {
    return
  }
  await deleteDomain(env, sender.resendDomainId).catch((error: unknown) => {
    if (!(error instanceof ResendError && error.status === 404)) {
      throw error
    }
  })
  await database(env).delete(senders).where(eq(senders.shop, shop))
}

/** Sets the name shoppers see and the mailbox on the shop's domain, such as alerts@. */
export async function saveSenderIdentity(env: Env, shop: string, input: { fromName?: unknown; mailbox?: unknown }) {
  const fromName = typeof input.fromName === "string" ? input.fromName.trim() : ""
  const mailbox = typeof input.mailbox === "string" ? normalizeMailbox(input.mailbox) : ""
  if (!isValidFromName(fromName) || !isValidMailbox(mailbox)) {
    throw new SenderError("invalid-address")
  }
  const [saved] = await database(env)
    .update(senders)
    .set({ fromName, mailbox })
    .where(eq(senders.shop, shop))
    .returning()
  if (!saved) {
    throw new SenderError("no-domain")
  }
  return saved
}

/**
 * The From header for the shop's email: its own domain once verified, else the app's address. The name is the one staff
 * set, else the shop's.
 */
export function fromHeader(env: Env, sender: Sender | null, shopName: string) {
  const name = (sender?.fromName || shopName).replace(/["<>\r\n]/g, "")
  const address = sender?.verified ? `${sender.mailbox}@${sender.domain}` : env.DEFAULT_SENDER
  return name ? `"${name}" <${address}>` : address
}
