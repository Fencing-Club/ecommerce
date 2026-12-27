import { and, eq, sql } from "drizzle-orm"
// Each shop's sending address: a domain the shop adds and verifies from the Settings page, and the name and mailbox
// its email comes from, or the app's own address until then. A domain belongs to the shop that added it, so one shop
// can never send as another. See docs/emails.md.
import { isValidFromName, isValidMailbox, normalizeMailbox } from "../../shared/sender"
import { appKey, owns } from "./apps"
import { database } from "./db"
import { deliveryWindows, senders } from "./db/schema"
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

const sameClaim = (sender: Sender) =>
  and(
    eq(senders.shop, sender.shop),
    eq(senders.domain, sender.domain),
    eq(senders.resendDomainId, sender.resendDomainId),
    eq(senders.createdAt, sender.createdAt)
  )
export async function storedSender(env: Env, shop: string) {
  return (await database(env).select().from(senders).where(eq(senders.shop, shop)).get()) ?? null
}

/** A domain as staff type it, lowercased and checked, or null when it isn't a public domain name. */
export function normalizeDomain(value: unknown) {
  if (typeof value !== "string") {
    return null
  }
  const input = value
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/\/$/, "")
    .replace(/\.$/, "")
  if (!input || /[\s:/\\?#@%]/.test(input) || !URL.canParse("https://" + input)) {
    return null
  }
  const domain = new URL("https://" + input).hostname.toLowerCase().replace(/\.$/, "")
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
  const existing = await storedSender(env, shop)
  if (existing) {
    if (existing.domain === domain) {
      const current = await sendingDomainStatus(env, shop)
      if (current) {
        return current
      }
    } else {
      throw new SenderError("has-domain")
    }
  }
  const db = database(env)
  const prior = await db.select().from(senders).where(eq(senders.domain, domain)).get()
  if (prior) {
    // Never adopt another tenant's DNS proof. Only a provider-confirmed missing record can release a stale claim.
    if (prior.verified || now - prior.createdAt.getTime() < 30 * 86400000) {
      throw new SenderError("domain-taken")
    }
    const absent = await getDomain(env, prior.resendDomainId).then(
      () => false,
      (error: unknown) => error instanceof ResendError && error.status === 404
    )
    if (!absent) {
      throw new SenderError("domain-taken")
    }
    await db.delete(senders).where(and(sameClaim(prior), eq(senders.verified, false)))
  }
  const created = await createDomain(env, domain).catch((error: unknown) => {
    throw error instanceof ResendError && error.status < 500 && error.status !== 429
      ? new SenderError("domain-taken")
      : error
  })
  if (!created.id || created.name !== domain || created.status === "verified") {
    throw new SenderError("domain-taken")
  }
  const [saved] = await db
    .insert(senders)
    .values({
      shop,
      domain,
      resendDomainId: created.id,
      verified: false,
      createdAt: new Date(now)
    })
    .onConflictDoNothing()
    .returning()
  if (!saved) {
    // Another request for this shop or this domain got there first.
    const bound = await db.select().from(senders).where(eq(senders.resendDomainId, created.id)).get()
    if (!bound) {
      await deleteDomain(env, created.id)
    }
    throw new SenderError((await storedSender(env, shop)) ? "has-domain" : "domain-taken")
  }
  return { sender: saved, status: created.status, records: created.records }
}

/**
 * The shop's sending address with Resend's current word on its domain and DNS records, or null without one. A domain
 * Resend no longer has, as after it was removed there or the app moved to another Resend account, is forgotten, so the
 * shop can add it again.
 */
export async function sendingDomainStatus(env: Env, shop: string) {
  const sender = await storedSender(env, shop)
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
    await database(env).delete(senders).where(sameClaim(sender))
    return null
  }
  if (domain.id !== sender.resendDomainId || domain.name !== sender.domain) {
    await database(env).update(senders).set({ verified: false }).where(sameClaim(sender))
    throw new SenderError("domain-taken")
  }
  const verified = domain.status === "verified"
  if (verified !== sender.verified) {
    await database(env).update(senders).set({ verified }).where(sameClaim(sender))
  }
  const latest = await database(env).select().from(senders).where(sameClaim(sender)).get()
  if (!latest) {
    throw new SenderError("no-domain")
  }
  return { sender: latest, status: domain.status, records: domain.records }
}

/** Recheck the exact provider claim for every group. A provider outage must not silently switch senders. */
export async function shopSender(env: Env, shop: string) {
  return (await sendingDomainStatus(env, shop))?.sender ?? null
}

/** Asks Resend to check the domain's DNS records again, then gives where it stands. */
export async function verifySendingDomain(env: Env, shop: string, expected?: string) {
  const sender = await shopSender(env, shop)
  if (!sender) {
    throw new SenderError("no-domain")
  }
  if (expected && sender.resendDomainId !== expected) {
    throw new SenderError("no-domain")
  }
  await verifyDomain(env, sender.resendDomainId)
  return sendingDomainStatus(env, shop)
}

/** Removes the shop's sending domain, from Resend too, so its email stops until it adds one again. */
export async function removeSendingDomain(env: Env, shop: string, expected?: string) {
  const sender = await shopSender(env, shop)
  if (!sender) {
    return
  }
  if (expected && sender.resendDomainId !== expected) {
    throw new SenderError("no-domain")
  }
  await deleteDomain(env, sender.resendDomainId).catch((error: unknown) => {
    if (!(error instanceof ResendError && error.status === 404)) {
      throw error
    }
  })
  await database(env).delete(senders).where(sameClaim(sender))
}

/** Sets the name shoppers see and the mailbox on the shop's domain, such as alerts@. */
export async function saveSenderIdentity(
  env: Env,
  shop: string,
  input: { fromName?: unknown; mailbox?: unknown; resendDomainId?: unknown }
) {
  const fromName = typeof input.fromName === "string" ? input.fromName.trim() : ""
  const mailbox = typeof input.mailbox === "string" ? normalizeMailbox(input.mailbox) : ""
  if (!isValidFromName(fromName) || !isValidMailbox(mailbox)) {
    throw new SenderError("invalid-address")
  }
  const sender = await shopSender(env, shop)
  if (!sender || (input.resendDomainId !== undefined && input.resendDomainId !== sender.resendDomainId)) {
    throw new SenderError("no-domain")
  }
  const [saved] = await database(env).update(senders).set({ fromName, mailbox }).where(sameClaim(sender)).returning()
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
  const name = ((sender?.verified && sender.fromName) || shopName).replace(/["<>\r\n]/g, "")
  const address = sender?.verified ? `${sender.mailbox}@${sender.domain}` : env.DEFAULT_SENDER
  return name ? `"${name}" <${address}>` : address
}

export async function forgetDeliveryWindows(env: Env, shop: string) {
  const windows = database(env).delete(deliveryWindows)
  const owner = env.app
  await windows.where(
    and(
      eq(deliveryWindows.shop, shop),
      owner ? sql`substr(${deliveryWindows.feature},1,${appKey(env, "").length}) = ${appKey(env, "")}` : undefined
    )
  )
  if (owns(env, "back-in-stock")) {
    await env.TOKENS.delete("restock-cursor:" + shop)
  }
}
