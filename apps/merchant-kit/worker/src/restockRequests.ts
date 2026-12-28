import { and, asc, count, desc, eq, gt, gte, inArray, lt, min, or, type SQL, sql } from "drizzle-orm"
import { numericId, request } from "../../shared/adminApi"
import { database } from "./db"
import { deliveries, requestStatuses, restockRequests } from "./db/schema"
import { fetchVariants } from "./restockCatalog"
import { type Env, requireShopAdmin } from "./shopify"

/** Treat merchant input as literal prefixes, without Shopify search operators. */
async function searchVariants(env: Env, shop: string, term: string) {
  const admin = await requireShopAdmin(env, shop)
  const ids: string[] = []
  let after: string | null = null
  const words = term.slice(0, 128).match(/[\p{L}\p{N}_][\p{L}\p{M}\p{N}_.-]*/gu)
  if (!words) {
    return ids
  }
  const query = words.map((word) => word + "*").join(" ")
  type Hits = {
    productVariants: { nodes: { id: string }[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } }
  }
  for (let page = 0; page < 40; page++) {
    const data: Hits = await request<Hits>(
      admin,
      "query RestockSearch($query:String!, $after:String){productVariants(first:250,after:$after,query:$query){ nodes{id} pageInfo{hasNextPage endCursor}}}",
      { query, after }
    )
    const { nodes, pageInfo } = data.productVariants
    ids.push(...nodes.map((hit) => hit.id))
    if (!pageInfo.hasNextPage) {
      return ids
    }
    if (!pageInfo.endCursor || pageInfo.endCursor === after) {
      break
    }
    after = pageInfo.endCursor
  }
  throw new Error("Narrow the product search")
}

export async function restockSummary(env: Env, shop: string, query = new URLSearchParams()) {
  const db = database(env)
  const byStatus = await db
    .select({ status: restockRequests.status, total: count() })
    .from(restockRequests)
    .where(eq(restockRequests.shop, shop))
    .groupBy(restockRequests.status)
  const counts = { waiting: 0, sending: 0, sent: 0, failed: 0, held: 0 } satisfies Record<
    (typeof requestStatuses)[number],
    number
  >
  for (const { status, total } of byStatus) {
    counts[status] = total
  }
  const waiting = count()
  const page = Math.max(0, Math.min(1000000, Number.parseInt(query.get("page") ?? "0", 10) || 0))
  const market = query.get("country")
  const term = query.get("q")?.trim()
  const matches = term ? await searchVariants(env, shop, term) : undefined
  const countries = await db
    .selectDistinct({ code: restockRequests.country })
    .from(restockRequests)
    .where(and(eq(restockRequests.shop, shop), inArray(restockRequests.status, ["waiting", "sending"])))
  const recent = sql<number>`sum(case when ${restockRequests.requestedAt} >= ${Date.now() - 30 * 86400000} then 1 else 0 end)`
  const scope = and(
    eq(restockRequests.shop, shop),
    inArray(restockRequests.status, ["waiting", "sending"]),
    market ? eq(restockRequests.country, market) : undefined,
    matches ? sql`${restockRequests.variantId} in (select value from json_each(${JSON.stringify(matches)}))` : undefined
  )
  const [stats] = await db
    .select({ variants: sql<number>`count(distinct ${restockRequests.variantId})`, requests: count() })
    .from(restockRequests)
    .where(scope)
  const oldest = min(restockRequests.requestedAt)
  const byCount = query.get("sort") === "recent" ? desc(recent) : desc(waiting)
  const variants = await db
    .select({
      productId: restockRequests.productId,
      variantId: restockRequests.variantId,
      waiting,
      recent,
      since: oldest
    })
    .from(restockRequests)
    .where(scope)
    .groupBy(restockRequests.productId, restockRequests.variantId)
    .orderBy(query.get("sort") === "old" ? asc(oldest) : byCount, asc(restockRequests.variantId))
    .limit(20)
    .offset(page * 20)
  const groups = variants.length
    ? await db
        .select({ id: restockRequests.variantId, country: restockRequests.country, total: count() })
        .from(restockRequests)
        .where(
          and(
            scope,
            inArray(
              restockRequests.variantId,
              variants.map((row) => row.variantId)
            )
          )
        )
        .groupBy(restockRequests.variantId, restockRequests.country)
    : []
  const held = counts.held
    ? await db
        .select({ source: restockRequests.source, count: count() })
        .from(restockRequests)
        .where(and(eq(restockRequests.shop, shop), eq(restockRequests.status, "held")))
        .groupBy(restockRequests.source)
    : []
  return {
    counts,
    variants: variants.map((row) => ({
      ...row,
      byCountry: Object.fromEntries(groups.filter((g) => g.id === row.variantId).map((g) => [g.country, g.total]))
    })),
    stats: { ...stats, held, countries: countries.map((row) => row.code).filter(Boolean) },
    page
  }
}

const evidenceLimit = 5000
const evidenceWindow = 39 * 86_400_000

/** Keep the same receipts in Activity, Sales and Summary, even when a batch shares a timestamp. */
function recentDeliveries(shop: string) {
  return and(eq(deliveries.shop, shop), gte(deliveries.submitted, new Date(Date.now() - evidenceWindow)))
}
const deliveryOrder = [desc(deliveries.submitted), desc(deliveries.message)]

export async function deliveryEvidence(env: Env, shop: string) {
  const rows = await database(env)
    .select({
      id: deliveries.requestId,
      signup: deliveries.signup,
      submitted: deliveries.submitted,
      delivered: deliveries.delivered,
      bounced: deliveries.bounced,
      reason: deliveries.reason
    })
    .from(deliveries)
    .where(recentDeliveries(shop))
    .orderBy(...deliveryOrder)
    .limit(evidenceLimit + 1)
  return { evidence: rows.slice(0, evidenceLimit), incompleteEvidence: rows.length > evidenceLimit }
}

const requestColumns = {
  id: restockRequests.id,
  productId: restockRequests.productId,
  variantId: restockRequests.variantId,
  email: restockRequests.email,
  status: restockRequests.status,
  requestedAt: restockRequests.requestedAt,
  sentAt: restockRequests.sentAt,
  failure: restockRequests.failure,
  country: restockRequests.country,
  source: restockRequests.source,
  reviewed: restockRequests.reviewed,
  attemptedAt: restockRequests.attemptedAt
}

/** Requests shown a page at a time on the Back in stock page. */
const requestsPerPage = 50

/** A page of the shop's requests, newest first, optionally in one state or from addresses starting with `email`. */
export async function restockRequestPage(
  env: Env,
  shop: string,
  options: {
    view?: string
    variants?: string[]
    status?: string
    email?: string
    before?: number
    variantId?: string
    country?: string
  }
) {
  const filters: (SQL | undefined)[] = [eq(restockRequests.shop, shop)]
  if (options.variants?.length) {
    filters.push(inArray(restockRequests.variantId, options.variants.slice(0, 20)))
  }
  if (options.view === "sales" || options.view === "summary") {
    const receipts = database(env)
      .select({ id: deliveries.requestId })
      .from(deliveries)
      .where(recentDeliveries(shop))
      .orderBy(...deliveryOrder)
      .limit(evidenceLimit)
    const hasReceipt = inArray(restockRequests.id, receipts)
    filters.push(
      options.view === "sales"
        ? hasReceipt
        : or(
            hasReceipt,
            sql`${restockRequests.id} in (select id from restock_requests where shop=${shop} and (sent_at is not null or failure is not null) order by coalesce(sent_at,attempted_at,requested_at) desc limit 3)`,
            sql`${restockRequests.reviewed}=0 and (${restockRequests.failure} is not null or ${restockRequests.status}='failed' or exists(select 1 from restock_deliveries where shop=${shop} and request_id=${restockRequests.id} and signup=${restockRequests.requestedAt} and bounced is not null))`
          )
    )
  }
  if (options.variantId) {
    filters.push(eq(restockRequests.variantId, options.variantId))
  }
  if (options.country) {
    filters.push(eq(restockRequests.country, options.country))
  }
  const status = requestStatuses.find((known) => known === options.status)
  if (status) {
    filters.push(eq(restockRequests.status, status))
  }
  const email = options.email?.trim().toLowerCase()
  if (email) {
    // Addresses starting with what staff typed, with LIKE's own wildcards taken as plain characters.
    const prefix = `${email.replace(/[\\%_]/g, (character) => `\\${character}`)}%`
    filters.push(sql`${restockRequests.email} like ${prefix} escape '\\'`)
  }
  if (options.before) {
    filters.push(lt(restockRequests.id, options.before))
  }
  const rows = await database(env)
    .select(requestColumns)
    .from(restockRequests)
    .where(and(...filters))
    .orderBy(desc(restockRequests.id))
    .limit(requestsPerPage + 1)
  return { requests: rows.slice(0, requestsPerPage), more: rows.length > requestsPerPage }
}

export async function deleteRestockRequest(env: Env, shop: string, id: number) {
  await database(env)
    .delete(restockRequests)
    .where(and(eq(restockRequests.shop, shop), eq(restockRequests.id, id)))
}

/** A CSV field, quoted when it holds a comma, quote or line break, and kept from running as a spreadsheet formula. */
const csvField = (value: string) => {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

/** Every request at the shop as CSV, with each product's and variant's title as Shopify has them now. */
export function restockCsv(env: Env, shop: string) {
  const encoder = new TextEncoder()
  let after = 0
  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(
        encoder.encode("email,product,variant,variant_id,status,requested_at,sent_at,failure,country_code\r\n")
      )
    },
    async pull(controller) {
      const rows = await database(env)
        .select(requestColumns)
        .from(restockRequests)
        .where(and(eq(restockRequests.shop, shop), gt(restockRequests.id, after)))
        .orderBy(asc(restockRequests.id))
        .limit(100)
      if (rows.length) {
        const ids = [...new Set(rows.map((row) => row.variantId))]
        const { variants } = await fetchVariants(env, shop, ids)
        const titles = new Map(variants.map((variant) => [variant.id, variant]))
        const lines = rows.map((row) => {
          const variant = titles.get(row.variantId)
          return [
            row.email,
            variant?.product.title ?? "",
            variant?.title ?? "",
            numericId(row.variantId),
            row.status,
            row.requestedAt.toISOString(),
            row.sentAt?.toISOString() ?? "",
            row.failure ?? "",
            row.country
          ]
            .map(csvField)
            .join(",")
        })
        controller.enqueue(encoder.encode(lines.join("\r\n") + "\r\n"))
        after = rows[rows.length - 1].id
      }
      if (rows.length < 100) {
        controller.close()
      }
    }
  })
}
