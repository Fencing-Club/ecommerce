import { and, asc, eq, isNull, lte, or, sql } from "drizzle-orm"
import {
  listingPageSize,
  properties,
  type ListingPage,
  type MerchantView,
  type ProductComparison
} from "../../shared/googleComparisons"
import { database } from "./db"
import { merchantAccounts as accounts, merchantListings as listings, merchantCursors as cursors } from "./db/schema"
import { accessFor, GoogleError, GoogleAccessLostError, randomToken } from "./google"
import { releaseGrant } from "./googleGrants"
import { merchantClient, readProducts, checkAccount } from "./merchantApi"
import { compareProducts } from "./merchantComparison"
import { storefrontOrigin } from "./searchConsole"
import type { Env } from "./shopify"

type Connection = typeof accounts.$inferSelect
export const merchantAccount = (env: Env, shop: string) =>
  database(env).select().from(accounts).where(eq(accounts.shop, shop)).get()

export async function forgetMerchant(env: Env, shop: string) {
  const [prior] = await database(env).delete(accounts).where(eq(accounts.shop, shop)).returning()
  await releaseGrant(env, "merchant", prior)
}
export function merchantRefresh(now: number) {
  return { job: randomToken(), due: now, cursor: null, lease: null, attempts: 0, failure: null }
}
export async function startMerchantRefresh(env: Env, shop: string) {
  const now = Date.now()
  await database(env)
    .update(accounts)
    .set(merchantRefresh(now))
    .where(
      and(
        eq(accounts.shop, shop),
        isNull(accounts.job),
        sql`${accounts.refreshToken} is not null`,
        or(isNull(accounts.updatedAt), lte(accounts.updatedAt, now - 60000))
      )
    )
}

/** A timed claim prevents concurrent cron ticks from committing different pages. A failed read never replaces the last complete set. */
export async function advanceMerchant(env: Env, generation: string, now: number) {
  const client = merchantClient(env)
  if (!client) {
    return
  }
  const lease = randomToken()
  const db = database(env)
  const [state] = await db
    .update(accounts)
    .set({ lease, due: now + 300000 })
    .where(and(eq(accounts.generation, generation), lte(accounts.due, now)))
    .returning()
  if (!state?.job || !state.refreshToken) {
    return
  }
  const { shop, job, account, scope, market } = state
  const guard = and(eq(accounts.generation, generation), eq(accounts.lease, lease), eq(accounts.job, job))
  try {
    if ((await storefrontOrigin(env, shop)) !== scope) {
      throw new Error("Storefront changed")
    }
    const token = await accessFor(client, state.refreshToken)
    if (!(await checkAccount(token, scope, account, state.name)).matches) {
      throw new Error("Website changed")
    }
    const { rows, next } = await readProducts(token, scope, account, market, state.cursor)
    if (
      next &&
      (await db
        .select()
        .from(cursors)
        .where(and(eq(cursors.generation, generation), eq(cursors.job, job), eq(cursors.cursor, next)))
        .get())
    ) {
      throw new Error("Repeated cursor")
    }
    const data = await compareProducts(env, shop, scope, market, rows)

    const statements = data.map((row) =>
      env.DATA.prepare(`insert into merchant_listings (generation,job,offer,variant,data)
 select ?,?,?,?,? where exists(select 1 from merchant_accounts where generation=? and lease=? and job=?)`).bind(
        generation,
        job,
        row.offer,
        row.variant ?? null,
        JSON.stringify(row),
        generation,
        lease,
        job
      )
    )
    if (next) {
      statements.push(
        env.DATA.prepare(`insert into merchant_cursors (generation,job,cursor)
 select ?,?,? where exists(select 1 from merchant_accounts where generation=? and lease=? and job=?)`).bind(
          generation,
          job,
          next,
          generation,
          lease,
          job
        )
      )
    }
    statements.push(
      env.DATA.prepare(`update merchant_accounts set cursor=?, job=?, due=?, lease=null, attempts=0, failure=null,
 active=coalesce(?,active), updated_at=coalesce(?,updated_at) where generation=? and lease=? and job=?`).bind(
        next ?? null,
        next ? job : null,
        next ? now : null,
        next ? null : job,
        next ? null : Date.now(),
        generation,
        lease,
        job
      )
    )
    await env.DATA.batch(statements)
    if (!next) {
      await clearInactive(env, generation)
    }
  } catch (error) {
    const lost = error instanceof GoogleAccessLostError
    const retry = !lost && state.attempts < 3
    await db
      .update(accounts)
      .set({
        failure: error instanceof GoogleError && error.status === 429 ? "limited" : "failed",
        ...(lost ? { refreshToken: null, subjectHash: null } : {}),
        attempts: state.attempts + 1,
        lease: null,
        job: retry ? job : null,
        due: retry ? now + 60000 * 4 ** state.attempts : null
      })
      .where(guard)
    if (!retry) {
      await clearInactive(env, generation)
    }
    console.warn("Merchant Center refresh interrupted", { retry, lost })
  }
}
async function clearInactive(env: Env, generation: string) {
  const db = database(env)
  for (const table of [listings, cursors]) {
    await db
      .delete(table)
      .where(
        and(
          eq(table.generation, generation),
          sql`not exists (select 1 from merchant_accounts a where a.generation=${generation} and (a.job=${table.job} or a.active=${table.job}))`
        )
      )
  }
}
export async function merchantTick(env: Env, now: number) {
  if (!merchantClient(env)) {
    return
  }
  const due = await database(env)
    .select({ generation: accounts.generation })
    .from(accounts)
    .where(lte(accounts.due, now))
    .orderBy(asc(accounts.due))
    .limit(3)
    .all()
  await Promise.all(due.map((row) => advanceMerchant(env, row.generation, now)))
}

const visible = (state: Connection) =>
  and(eq(listings.generation, state.generation), eq(listings.job, state.active ?? ""))
const repeated = sql`(${listings.variant} is not null and exists (select 1 from merchant_listings other where other.generation=${listings.generation} and other.job=${listings.job} and other.variant=${listings.variant} and other.offer!=${listings.offer}))`
const filters = {
  differences: sql`(json_array_length(${listings.data},'$.differences')>0 and not ${repeated})`,
  disapproved: sql`json_extract(${listings.data},'$.approval')='disapproved'`,
  unverified: sql`(json_extract(${listings.data},'$.reason') is not null or ${repeated})`,
  all: sql`1`
}
export async function merchantView(env: Env, shop: string): Promise<MerchantView> {
  if (!merchantClient(env)) {
    return { status: "disabled" }
  }
  const state = await merchantAccount(env, shop)
  if (!state) {
    return { status: "off" }
  }
  if (state.scope !== (await storefrontOrigin(env, shop))) {
    return { status: "changed" }
  }
  const count = (expression: ReturnType<typeof sql>) => sql<number>`count(case when ${expression} then 1 end)`
  const row = await database(env)
    .select({
      all: count(filters.all),
      differences: count(filters.differences),
      disapproved: count(filters.disapproved),
      unverified: count(filters.unverified),
      uncertain: count(
        sql`${listings.variant} is null or ${repeated} or json_extract(${listings.data},'$.reason')='link'`
      )
    })
    .from(listings)
    .where(visible(state))
    .get()
  const { uncertain, ...counts } = row ?? { all: 0, differences: 0, disapproved: 0, unverified: 0, uncertain: 0 }
  return {
    status: state.refreshToken ? "connected" : "lost",
    account: state.account,
    name: state.name,
    storefront: state.scope,
    market: state.market,
    updatedAt: state.updatedAt,
    syncing: !!state.job,
    failure: state.failure,
    counts,
    multiple: uncertain > 0
  }
}
export async function merchantPage(env: Env, shop: string, params: URLSearchParams): Promise<ListingPage | null> {
  const state = await merchantAccount(env, shop)
  if (
    !state?.active ||
    !state.updatedAt ||
    state.updatedAt !== Number(params.get("at")) ||
    state.scope !== (await storefrontOrigin(env, shop))
  ) {
    return null
  }
  const group = params.get("group")
  const field = params.get("field")
  const query = params.get("q")?.trim().slice(0, 200).toLowerCase()
  const skip = Number(params.get("start") ?? 0)
  if (!Number.isSafeInteger(skip) || skip < 0) {
    return null
  }
  const where = and(
    visible(state),
    filters[group === "differences" || group === "disapproved" || group === "unverified" ? group : "all"],
    properties.some((key) => key === field)
      ? sql`exists(select 1 from json_each(${listings.data},'$.differences') where value=${field}) and not ${repeated}`
      : undefined,
    query
      ? sql`instr(lower(json_extract(${listings.data},'$.title')||' '||coalesce(json_extract(${listings.data},'$.sku'),'')||' '||${listings.offer}),${query})>0`
      : undefined,
    params.get("variant") ? eq(listings.variant, params.get("variant") ?? "") : undefined,
    params.get("path") ? sql`json_extract(${listings.data},'$.path')=${params.get("path")}` : undefined
  )
  const db = database(env)
  const total = await db.$count(listings, where)
  const data = await db
    .select({ value: listings.data, duplicate: sql<number>`${repeated}` })
    .from(listings)
    .where(where)
    .orderBy(asc(listings.offer))
    .limit(listingPageSize)
    .offset(skip)
    .all()
  const rows = data.map(({ value, duplicate }): ProductComparison =>
    duplicate ? { ...value, differences: [], reason: "multiple" } : value
  )
  return { rows, total, updatedAt: state.updatedAt }
}
