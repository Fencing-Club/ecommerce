import { request, numericId } from "../../../shared/adminApi"
import { placementFor, signupTheme, type SignupProof } from "../../../shared/restockForm"
import { marketStock, roundLimit, type RestockSettings } from "../../../shared/restockSettings"
import type { AdminApi } from "../adminApi"
import { workerJson } from "../workerApi"
import {
  fetchItems,
  loadOverview,
  loadRequests,
  type Item,
  type Demand,
  type Overview,
  type RestockRequest
} from "./restockApi"

export type Evidence = {
  id: number
  signup: string
  submitted: string
  delivered: string | null
  bounced: string | null
  reason: string | null
}
type Round = {
  variantId: string
  market: string
  approved: number[]
  submitted: number
  stock: number | null
  status: "ready" | "sending" | "done" | "paused" | "uncertain"
  run: string
  started: string
  updated: string
  groups: { at: number; count: number }[]
}
type Activity = {
  totals?: Overview["stats"]
  checks?: {
    at: number
    inventory: boolean
    form: boolean
    sender: boolean
    sharedSender?: boolean
    proof?: SignupProof
  }[]
  collection?: boolean
  incompleteEvidence?: boolean
  tracking: boolean
  sender: string
  verified: boolean
  configured: boolean
  rounds: Round[]
  evidence: Evidence[]
}
type Site = { id: string; name: string; fulfillsOnlineOrders: boolean }
async function onlineLocations(api: AdminApi) {
  const sites: Site[] = []
  let after: string | null = null
  for (;;) {
    type Result = { locations: { nodes: Site[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } } }
    const { locations }: Result = await request<Result>(
      api.query,
      "query RestockLocations($after:String){locations(first:100,after:$after){nodes{id name fulfillsOnlineOrders} pageInfo{hasNextPage endCursor}}}",
      { after }
    )
    sites.push(...locations.nodes.filter((site) => site.fulfillsOnlineOrders))
    if (!locations.pageInfo.hasNextPage) {
      return sites
    }
    if (!locations.pageInfo.endCursor || locations.pageInfo.endCursor === after) {
      throw new Error("Missing locations")
    }
    after = locations.pageInfo.endCursor
  }
}
type Shop = {
  sites?: Site[]
  locations?: "enabled" | "available" | "unavailable"
  currencyCode: string
  ianaTimezone: string
  name: string
}
export type Entry = RestockRequest & { evidence?: Evidence }
export type List = {
  waiting: number
  since: string
  item: Item
  rows: Entry[]
  minimum: number
  markets: Market[]
  next: Market
  recent: number
}
export type Market = {
  waiting: number
  code: string
  locationId?: string
  location?: string
  rows: Entry[]
  stock: number | null
  limit: number
  round?: Round
  blocked: boolean
  due: number
}
export const day = 86400000
export const label = (item: Item) =>
  [item.productTitle, item.variantTitle === "Default Title" ? "" : item.variantTitle].filter(Boolean).join(", ")
export const subtitle = (item: Item) =>
  [item.variantTitle === "Default Title" ? "" : item.variantTitle, item.sku].filter(Boolean).join("   /   ")
export const issue = (r: Entry) => !r.reviewed && !!(r.failure || r.evidence?.bounced || r.status === "failed")
export const updated = (r: Entry) =>
  r.evidence?.bounced ?? r.evidence?.delivered ?? r.sentAt ?? r.attemptedAt ?? r.requestedAt
export function pendingGroup(round: Round) {
  return round.approved.slice(round.submitted, round.submitted + 50)
}

export function roundProgress(round: Round, entries: Entry[]) {
  const approved = new Set(round.approved)
  const inFlight = round.status === "uncertain" || round.status === "sending"
  const current = new Set(inFlight ? pendingGroup(round) : [])
  const pending: Entry[] = []
  let submitted = round.submitted
  let delivered = 0
  let bounced = 0
  for (const row of entries) {
    if (!approved.has(row.id) || row.variantId !== round.variantId) {
      continue
    }
    if (current.has(row.id)) {
      // Individual receipts can arrive before the worker closes this group.
      if (row.sentAt && row.sentAt >= round.started) {
        submitted++
      } else if (row.status === "sending") {
        pending.push(row)
      }
    }
    if (row.evidence && row.evidence.submitted >= round.started) {
      if (row.evidence.bounced) {
        bounced++
      } else if (row.evidence.delivered) {
        delivered++
      }
    }
  }
  submitted = Math.max(submitted, delivered + bounced)
  const accepted = submitted - delivered - bounced
  const remaining = round.approved.length - submitted
  return { submitted, delivered, bounced, accepted, pending, remaining }
}

export function listFor(
  item: Item,
  entries: Entry[],
  settings: RestockSettings,
  rounds: Round[],
  now: number,
  demand?: Demand
): List {
  const matches = entries.filter((r) => r.variantId === item.id)
  const rows = matches
    .filter((r) => r.status === "waiting" || r.status === "sending")
    .sort((a, b) => a.requestedAt.localeCompare(b.requestedAt) || a.id - b.id)
  const minimum = settings.minimums?.[item.id] ?? settings.minimumStock
  const codes = Object.keys(settings.markets ?? {})
  const markets = (
    codes.length
      ? [...new Set([...codes, ...Object.keys(demand?.byCountry ?? {}), ...rows.map((r) => r.country)])]
      : [""]
  ).map((code) => {
    const locationId = settings.markets?.[code]
    const location = locationId
      ? item.levels.find((level) => level.location.id === locationId)?.location.name
      : undefined
    const queue = codes.length ? rows.filter((r) => r.country === code) : rows
    let waiting = queue.length
    if (demand?.byCountry) {
      waiting = codes.length ? (demand.byCountry[code] ?? 0) : demand.waiting
    }
    const stock = codes.length && !locationId ? null : marketStock(item.stock, item.levels, locationId)
    const round = rounds.find((r) => r.variantId === item.id && r.market === code)
    const pausedWithStock = round?.status === "paused" && (round.stock === null || round.stock > 0)
    const due =
      round?.submitted && (settings.review || settings.alertsPerUnit !== null || pausedWithStock)
        ? Date.parse(round.updated) + settings.hoursBetweenRounds * 3600000
        : 0
    const blocked =
      !!(codes.length && (!location || stock === null)) ||
      !item.published ||
      !settings.enabled ||
      due > now ||
      !!(round && !["paused", "done"].includes(round.status))
    const limit = blocked ? 0 : Math.min(1000, roundLimit(stock, minimum, settings.alertsPerUnit, waiting))
    return { code, waiting, locationId, location, stock, rows: queue, limit, blocked, round, due }
  })
  const next =
    markets.find((m) => m.limit > 0) ||
    markets.find((m) => m.waiting && !m.blocked) ||
    markets.find((m) => m.waiting) ||
    markets[0]
  return {
    item,
    rows,
    minimum,
    markets,
    next,
    waiting: demand?.waiting ?? rows.length,
    since: demand?.since ?? rows[0]?.requestedAt ?? "",
    recent:
      demand?.recent ?? matches.filter((r) => r.status !== "held" && Date.parse(r.requestedAt) >= now - 30 * day).length
  }
}

export async function loadDesk(
  api: AdminApi,
  route: { view: string; id?: string; page?: number; market?: string; search?: string; sort?: string } = {
    view: "Overview"
  }
) {
  const params = new URLSearchParams()
  if (route.view === "Waitlists") {
    if (route.page) {
      params.set("page", String(route.page))
    }
    if (route.market) {
      params.set("country", route.market)
    }
    if (route.search) {
      params.set("q", route.search)
    }
    if (route.sort) {
      params.set("sort", route.sort)
    }
  }
  const [overview, activity, { shop }, theme, scopes] = await Promise.all([
    loadOverview(api, params),
    workerJson<Activity>(api, "/api/restock/activity"),
    request<{ shop: Shop }>(api.query, "query RestockShop {shop {name currencyCode ianaTimezone}}"),
    signupTheme(api.query),
    api.scopes?.query().catch(() => undefined)
  ])
  activity.totals = overview.stats
  const form = theme ? !!placementFor(theme)?.installed : null
  const entries: Entry[] = []
  const sent = new Map(activity.evidence.map((e) => [e.id + e.signup, e]))
  const detail = route.id?.startsWith("gid://shopify/ProductVariant/") ? route.id : undefined
  const visible = overview.variants.slice(0, route.view === "Overview" ? 5 : 20).map((row) => row.variantId)
  const read = async (filter: Parameters<typeof loadRequests>[1]) => {
    let before: number | undefined
    do {
      const page = await loadRequests(api, filter, before)
      entries.push(...page.requests.map((r) => ({ ...r, evidence: sent.get(r.id + r.requestedAt) })))
      const next = page.more ? page.requests.at(-1)?.id : undefined
      if (page.more && (!next || (before && next >= before))) {
        throw new Error("Incomplete requests")
      }
      before = next
    } while (before)
  }
  if (detail) {
    await read({ variantId: detail })
  } else if (overview.stats && ["Waitlists", "Overview"].includes(route.view)) {
    if (visible.length && overview.variants.some((v) => !v.byCountry)) {
      await read({ variants: visible })
    }
    if (route.view === "Overview") {
      await read({ view: "summary" })
      const unique = new Map(entries.map((row) => [row.id, row]))
      entries.splice(0, entries.length, ...unique.values())
    }
    if (overview.counts.held && !overview.stats.held) {
      await read({ status: "held" })
    }
  } else if (overview.stats && ["Sales", "order"].includes(route.view)) {
    await read({ view: "sales" })
  } else if (!["Settings", "checks", "setup"].includes(route.view)) {
    await read({})
  }
  const ids = [
    ...new Set(
      (() => {
        if (detail) {
          return [detail]
        }
        if (route.view === "Overview" && overview.stats) {
          return [
            ...visible,
            ...entries
              .filter((e) => e.sentAt || e.failure)
              .sort((a, b) => updated(b).localeCompare(updated(a)))
              .slice(0, 3)
              .map((e) => e.variantId)
          ]
        }
        if (route.view === "Settings" || route.view === "checks") {
          return [...visible.slice(0, 1), ...Object.keys(overview.settings.minimums ?? {})]
        }
        if (route.view === "Waitlists" && overview.stats) {
          return visible
        }
        return entries.map((e) => e.variantId)
      })()
    )
  ]
  shop.locations = "unavailable"
  if (scopes?.granted.includes("read_locations")) {
    shop.locations = "enabled"
    if (route.view === "Settings") {
      shop.sites = await onlineLocations(api).catch(() => undefined)
    }
  } else if (scopes?.optional.includes("read_locations")) {
    shop.locations = "available"
  }
  const items = await fetchItems(api, theme?.sample ? [...ids, theme.sample] : ids, shop.locations === "enabled")
  const now = Date.now()
  const lists = ids
    .map((id) =>
      listFor(
        items.get(id) ?? {
          id,
          sku: "",
          productId: "",
          published: false,
          url: null,
          levels: [],
          imageUrl: null,
          stock: 0,
          variantTitle: "",
          productTitle: "#" + numericId(id)
        },
        entries,
        overview.settings,
        activity.rounds,
        now,
        ["Overview", "Waitlists"].includes(route.view) ? overview.variants.find((v) => v.variantId === id) : undefined
      )
    )
    .sort((a, b) => b.waiting - a.waiting)
  return {
    settings: overview.settings,
    activity,
    shop,
    form,
    theme,
    sample: theme?.sample ? items.get(theme.sample) : undefined,
    entries,
    lists,
    now
  }
}
export type Desk = Awaited<ReturnType<typeof loadDesk>>
