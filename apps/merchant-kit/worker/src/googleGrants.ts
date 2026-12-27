import { and, eq, gt, inArray, isNotNull, isNull, lte, or, sql } from "drizzle-orm"
import type { Service } from "../../shared/googleComparisons"
import { database } from "./db"
import { googleSelections as pending, merchantAccounts, searchConsoleConnections } from "./db/schema"
import { randomToken, revokeToken } from "./google"
import type { Env } from "./shopify"

type Grant = { refreshToken: string | null; subjectHash: string | null }
const lifetime = 10 * 60_000

/** Google revokes a login across its entire project. A grant without identity might belong to any login. */
export async function releaseGrant(env: Env, service: Service, grant: Grant | undefined) {
  if (!grant?.refreshToken) {
    return
  }
  const db = database(env)
  const active = service === "search" ? searchConsoleConnections : merchantAccounts
  const matches = (table: typeof active | typeof pending) =>
    grant.subjectHash ? or(isNull(table.subjectHash), eq(table.subjectHash, grant.subjectHash)) : undefined
  try {
    // Read both sets atomically, including a callback still waiting for Google's identity response.
    const [connections, selections] = await db.batch([
      db
        .select({ shop: active.shop })
        .from(active)
        .where(and(isNotNull(active.refreshToken), matches(active)))
        .limit(1),
      db
        .select({ shop: pending.shop })
        .from(pending)
        .where(
          and(
            eq(pending.service, service),
            gt(pending.expires, Date.now()),
            inArray(pending.status, ["waiting", "ready"]),
            matches(pending)
          )
        )
        .limit(1)
    ])
    if (!connections.length && !selections.length) {
      await revokeToken(grant.refreshToken)
    }
  } catch {
    // Local erasure is final even if the provider is unavailable. Never log provider payloads.
    console.warn("Google revocation failed", service)
  }
}

/** Both connection entry points share the same pending slot, including the direct Issues flow. */
export async function openSelection(env: Env, shop: string, service: Service, prefix: string, reuse?: Grant) {
  const session = (reuse ? "market-" : "") + randomToken()
  const ticket = reuse ? null : prefix + randomToken()
  const row = {
    session,
    ticket,
    state: null,
    verifier: null,
    expires: Date.now() + lifetime,
    status: reuse ? ("ready" as const) : ("waiting" as const),
    refreshToken: reuse?.refreshToken ?? null,
    subjectHash: reuse?.subjectHash ?? null
  }
  await database(env)
    .insert(pending)
    .values({ shop, service, ...row })
    .onConflictDoUpdate({ target: [pending.shop, pending.service], set: row })
  return { session, ticket }
}

export async function redeemTicket(env: Env, ticket: string, prefix: string) {
  const [row] = await database(env)
    .update(pending)
    .set({ ticket: null, state: prefix + randomToken(), verifier: randomToken() })
    .where(and(eq(pending.ticket, ticket), gt(pending.expires, Date.now())))
    .returning()
  return row
}

export async function redeemState(env: Env, state: string) {
  const [row] = await database(env)
    .update(pending)
    .set({ state: null })
    .where(and(eq(pending.state, state), gt(pending.expires, Date.now())))
    .returning()
  return row
}

/** Guard every write in the connection batch. A cancelled or superseded selection can never be promoted. */
export function selectionGuard(session: string, now: number) {
  return sql`exists (select 1 from ${pending} where ${pending.session}=${session} and ${pending.expires}>${now})`
}

export function finishSelection(env: Env, session: string, now = Date.now()) {
  return database(env)
    .delete(pending)
    .where(and(eq(pending.session, session), gt(pending.expires, now)))
    .returning({ session: pending.session })
}

export async function cancelSelection(env: Env, shop: string, service?: Service, session?: string) {
  const removed = await database(env)
    .delete(pending)
    .where(
      and(
        eq(pending.shop, shop),
        service ? eq(pending.service, service) : undefined,
        session ? eq(pending.session, session) : undefined
      )
    )
    .returning()
  for (const row of removed) {
    await releaseGrant(env, row.service, row)
  }
}

export async function expiredSelections(env: Env, now: number) {
  const db = database(env)
  // Bound provider calls in one sweep. Expiry is enforced at every read independently of cleanup.
  await db.delete(pending).where(and(lte(pending.expires, now), isNull(pending.refreshToken)))
  const expired = db
    .select({ session: pending.session })
    .from(pending)
    .where(lte(pending.expires, now))
    .orderBy(pending.expires)
    .limit(20)
  const removed = await db.delete(pending).where(inArray(pending.session, expired)).returning()
  for (let index = 0; index < removed.length; index += 4) {
    await Promise.all(removed.slice(index, index + 4).map((row) => releaseGrant(env, row.service, row)))
  }
}
