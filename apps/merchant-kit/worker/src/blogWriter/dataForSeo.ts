import { isRecord } from "../../../shared/valueGuards"
import { ensure } from "./storage"

export type Market = { domain: string; competitors: string[]; locationCode: number; languageCode: string }
export type Ranking = {
  term: string
  domain: string
  position: number
  url: string
  title: string
  volume: number
  difficulty?: number
  intent?: string
}
export type SearchPage = { url?: string; domain: string; title: string; position: number; trail?: string }
export type Results = { term: string; pages: SearchPage[]; questions: string[]; overview: boolean }

function field(node: unknown, key: string): unknown {
  return isRecord(node) ? node[key] : undefined
}
function items(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}
function clean(value: unknown, limit: number) {
  return typeof value === "string" ? value.replace(/\s+/gu, " ").trim().slice(0, limit) : ""
}
export function organicPage(raw: unknown): SearchPage[] {
  if (
    !isRecord(raw) ||
    raw.type !== "organic" ||
    typeof raw.url !== "string" ||
    !URL.canParse(raw.url) ||
    typeof raw.rank_group !== "number" ||
    !Number.isInteger(raw.rank_group) ||
    raw.rank_group < 1 ||
    raw.rank_group > 100
  ) {
    return []
  }
  const url = new URL(raw.url)
  if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) {
    return []
  }
  const title = clean(raw.title, 160)
  const position = raw.rank_group
  if (/(^|\.)google\.[a-z.]+$/iu.test(url.hostname) && ["/goto", "/url"].includes(url.pathname)) {
    // Redirect tokens are opaque. Use the displayed host, never follow or store a redirect.
    const [address, ...parts] = clean(raw.breadcrumb, 350).split(/\s*›\s*/u)
    if (!URL.canParse(address)) {
      return []
    }
    const displayed = new URL(address)
    if (
      !["https:", "http:"].includes(displayed.protocol) ||
      displayed.username ||
      displayed.password ||
      !displayed.hostname.includes(".")
    ) {
      return []
    }
    return [{ domain: displayed.hostname.replace(/^www\./u, ""), title, position, trail: parts.join("/") }]
  }
  return [
    { url: url.origin + url.pathname.replace(/\/$/u, ""), domain: url.hostname.replace(/^www\./u, ""), title, position }
  ]
}

// One task per call. No paid retries, optional extras, follow-up requests or redirects.
export function searchClient(credential: string, market: Market, budget: number) {
  ensure(credential.trim() && budget > 0 && budget <= 5, "denied")
  let charged = 0
  let reserved = 0
  async function task(path: string, parameters: Record<string, unknown>, maximum: number) {
    ensure(reserved + maximum <= Math.round(budget * 1000000), "budget")
    reserved += maximum
    const response = await fetch("https://api.dataforseo.com/v3/" + path, {
      method: "POST",
      redirect: "manual",
      signal: AbortSignal.timeout(path.startsWith("serp/") ? 265000 : 25000),
      headers: { Authorization: "Basic " + credential.trim(), "Content-Type": "application/json" },
      body: JSON.stringify([{ location_code: market.locationCode, language_code: market.languageCode, ...parameters }])
    })
    ensure(response.ok, "unavailable")
    const data: unknown = await response.json()
    ensure(
      isRecord(data) && typeof data.cost === "number" && Number.isFinite(data.cost) && data.cost >= 0,
      "unavailable"
    )
    charged += Math.round(data.cost * 1000000)
    ensure(charged <= reserved, "budget")
    const job = items(data.tasks)[0]
    ensure(data.status_code === 20000 && isRecord(job) && job.status_code === 20000, "unavailable")
    // Keep failed and in-flight requests reserved. Release only confirmed unused capacity.
    const actual = Math.round(data.cost * 1000000)
    ensure(actual <= maximum, "budget")
    reserved -= maximum - actual
    const result = items(job.result)[0]
    const total = field(result, "total_count")
    return { rows: items(field(result, "items")), total: typeof total === "number" ? total : undefined }
  }
  async function rankings(domain: string) {
    ensure([market.domain, ...market.competitors].includes(domain), "denied")
    const rows: Ranking[] = []
    const limit = 500
    let total = 0
    let fetched = 0
    // Bound each response and let small domains finish early. Only keep organic
    // rank data and public URLs after parsing each page.
    do {
      const result = await task(
        "dataforseo_labs/google/ranked_keywords/live",
        {
          target: domain,
          limit,
          offset: fetched,
          item_types: ["organic"],
          ignore_synonyms: true,
          filters: [
            ["ranked_serp_element.serp_item.rank_group", "<=", domain === market.domain ? 100 : 10],
            "and",
            ["keyword_data.keyword_info.search_volume", ">", 0]
          ],
          order_by: ["keyword_data.keyword_info.search_volume,desc", "keyword_data.keyword,asc"]
        },
        100000
      )
      fetched += result.rows.length
      total = result.total ?? fetched
      if (!result.rows.length) {
        break
      }
      rows.push(
        ...result.rows.flatMap((item) => {
          const metrics = field(item, "keyword_data")
          const term = clean(field(metrics, "keyword"), 120)
          const volume = field(field(metrics, "keyword_info"), "search_volume")
          const difficulty = field(field(metrics, "keyword_properties"), "keyword_difficulty")
          const intent = clean(field(field(metrics, "search_intent_info"), "main_intent"), 32)
          const [hit] = organicPage(field(field(item, "ranked_serp_element"), "serp_item"))
          if (!term || !hit?.url || typeof volume !== "number" || volume <= 0) {
            return []
          }
          return [
            {
              ...hit,
              url: hit.url,
              term,
              domain,
              volume,
              intent,
              difficulty:
                typeof difficulty === "number" && difficulty >= 0 && difficulty <= 100 ? difficulty : undefined
            }
          ]
        })
      )
    } while (fetched < total && fetched < 4000)
    return { rows, total, fetched }
  }
  async function verify(term: string): Promise<Results> {
    ensure(term.trim() && term.length <= 120, "invalid")
    const { rows: result } = await task(
      "serp/google/organic/live/advanced",
      { keyword: term, depth: 10, device: "desktop", resolve_goto_urls: true },
      2000
    )
    return {
      term,
      pages: result.flatMap(organicPage).filter((p) => p.position <= 10),
      questions: result
        .flatMap((row) =>
          field(row, "type") === "people_also_ask"
            ? items(field(row, "items"))
                .map((q) => clean(field(q, "title"), 150))
                .filter(Boolean)
            : []
        )
        .slice(0, 3),
      overview: result.some((row) => field(row, "type") === "ai_overview")
    }
  }
  return { rankings, verify, cost: () => charged / 1000000 }
}
