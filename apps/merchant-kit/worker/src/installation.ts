import { and, eq, exists, inArray, ne, notExists, sql } from "drizzle-orm"
import { defaultRestockSettings } from "../../shared/restockSettings"
import { owns } from "./apps"
import { pauseBlog } from "./blogWriter/storage"
import { database } from "./db"
import { appInstallations, mergePolicies } from "./db/schema"
import { restockRequests, restockSettings, rounds, structuredDataChecks, structuredDataSettings } from "./db/schema"
import type { Env } from "./shopify"

/** Stop outstanding work without deleting requests, results or a merchant's custom settings. */
export async function pauseInstallation(env: Env, shop: string) {
  const db = database(env)
  if (owns(env, "blog-writer")) {
    await pauseBlog(env, shop)
  }
  if (owns(env, "order-merge")) {
    await db.update(mergePolicies).set({ active: 0, preview: null, queue: {} }).where(eq(mergePolicies.shop, shop))
  }
  if (owns(env, "structured-data")) {
    await pauseChecks(env, shop)
  }
  if (!owns(env, "back-in-stock")) {
    return
  }
  const pending = await db
    .select({ id: restockRequests.id })
    .from(restockRequests)
    .where(and(eq(restockRequests.shop, shop), inArray(restockRequests.status, ["waiting", "sending"])))
    .limit(1)
  if (pending.length) {
    const pause = { enabled: false, review: true }
    await db
      .insert(restockSettings)
      .values({ shop, ...defaultRestockSettings, ...pause })
      .onConflictDoUpdate({ target: restockSettings.shop, set: pause })
  }
  await db.batch([
    db
      .update(rounds)
      .set({ status: "paused", approved: [] })
      .where(and(eq(rounds.shop, shop), eq(rounds.status, "ready"))),
    db
      .update(rounds)
      .set({ status: "uncertain" })
      .where(and(eq(rounds.shop, shop), eq(rounds.status, "sending")))
  ])
}

async function pauseChecks(env: Env, shop: string) {
  const db = database(env)
  await db.batch([
    db
      .update(structuredDataChecks)
      .set({ status: "interrupted", finishedAt: new Date() })
      .where(and(eq(structuredDataChecks.shop, shop), eq(structuredDataChecks.status, "running"))),
    db
      .update(structuredDataSettings)
      .set({ alerts: false, storefrontPassword: null, passwordOrigin: null })
      .where(eq(structuredDataSettings.shop, shop))
  ])
}

/** Keep membership until shop/redact, even after an uninstall or revoked token. A
 * final cleanup can outlive the database call while removing a sending domain. */
export async function registerInstallation(env: Env, shop: string, clientId: string) {
  const db = database(env)
  const members = appInstallations
  const blocked = db
    .select({ id: members.clientId })
    .from(members)
    .where(and(eq(members.shop, shop), eq(members.erasing, true)))
  await db.run(sql`insert into ${members} (shop,client_id) select ${shop},${clientId}
    where ${notExists(blocked)} on conflict do nothing`)
  const membership = await db
    .select()
    .from(members)
    .where(and(eq(members.shop, shop), eq(members.clientId, clientId)))
    .get()
  if (!membership || membership.erasing) {
    throw new Error("Shop cleanup in progress")
  }
}

/** In one transaction either leave the shared profile to a sibling or claim
 * final cleanup. A failed provider call keeps the claim for the same retry. */
export async function releaseInstallation(env: Env, shop: string, cleanup: () => Promise<void>) {
  if (!env.app) {
    return cleanup()
  }
  const db = database(env)
  const members = appInstallations
  const own = and(eq(members.shop, shop), eq(members.clientId, env.app.clientId))
  const others = db
    .select({ id: members.clientId })
    .from(members)
    .where(and(eq(members.shop, shop), ne(members.clientId, env.app.clientId)))
  const [, claimed] = await db.batch([
    db.delete(members).where(and(own, exists(others))),
    db.update(members).set({ erasing: true }).where(own).returning()
  ])
  if (!claimed.length) {
    return
  }
  await cleanup()
  await db.delete(members).where(own)
}
