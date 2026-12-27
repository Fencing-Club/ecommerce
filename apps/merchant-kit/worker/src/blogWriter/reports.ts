import { request, type AdminQuery } from "../../../shared/adminApi"
import { calendarTime, type BlogReport, type SearchRow } from "../../../shared/blogWriter"
import { isRecord, isStringList } from "../../../shared/valueGuards"
import { googleRequest, sitesEndpoint } from "../google"
import { shopAccess, storefrontOrigin } from "../searchConsole"
import { type Research, tracking, currentMarket } from "./marketResearch"
import { day, ensure, read, type Context } from "./storage"

async function searchTraffic(ctx: Context, report: BlogReport, page: string | undefined, performance: boolean) {
  const { env, row } = ctx
  const access = await shopAccess(env, row.shop, Date.now())
  if (!access?.connection.siteUrl) {
    return
  }
  const scope = await storefrontOrigin(env, row.shop)
  if (!scope || scope !== access.connection.scope || (page && !page.startsWith(scope))) {
    return
  }
  const url = sitesEndpoint + "/" + encodeURIComponent(access.connection.siteUrl) + "/searchAnalytics/query"
  const token = access.accessToken
  const prefix = scope
  async function rows(dimensions: string[], exact = false) {
    const data = await googleRequest(token, url, {
      startDate: report.start,
      endDate: report.end,
      dimensions,
      rowLimit: 2500,
      dimensionFilterGroups: [
        {
          filters: [
            {
              dimension: "page",
              operator: exact ? "equals" : "includingRegex",
              expression: exact
                ? page
                : "^" + prefix.replace(/[^a-zA-Z0-9:/_-]/gu, "\\$&") + (performance ? "blogs/" : "")
            }
          ]
        }
      ]
    })
    ensure(isRecord(data))
    if (!Array.isArray(data.rows)) {
      return []
    }
    return data.rows.flatMap((v): SearchRow[] =>
      isRecord(v) &&
      isStringList(v.keys) &&
      v.keys.length === dimensions.length &&
      typeof v.clicks === "number" &&
      typeof v.impressions === "number" &&
      typeof v.position === "number"
        ? [{ keys: v.keys, clicks: v.clicks, impressions: v.impressions, position: v.position }]
        : []
    )
  }
  report.search = await rows(performance ? ["page"] : ["query"])
  if (page) {
    report.queries = await rows(["query"], true)
  }
  if (!performance) {
    report.queries = await rows(["query", "page"])
  }
}

type Result = { tableData: { rows: unknown[] } | null; parseErrors: string[] }
function rows(result: Result) {
  return result?.parseErrors?.length ? undefined : result?.tableData?.rows.filter(isRecord)
}
async function articleSales(query: AdminQuery, report: BlogReport) {
  const dates = " SINCE " + report.start + " UNTIL " + report.end + " LIMIT 5000"
  const data = await request<{ visits: Result; sales: Result; shop: { currencyCode: string } }>(
    query,
    `
    query WriterReport($visits:String!,$sales:String!){
      shop { currencyCode }
      visits:shopifyqlQuery(query:$visits){tableData{rows} parseErrors}
      sales:shopifyqlQuery(query:$sales){tableData{rows} parseErrors}
    }`,
    {
      visits:
        "FROM sessions SHOW sessions, products_viewed GROUP BY landing_page_path, referrer_source HAVING landing_page_path CONTAINS '/blogs/'" +
        dates,
      sales: "FROM sales SHOW orders, net_sales GROUP BY page_path HAVING page_path CONTAINS '/blogs/'" + dates
    }
  )
  report.currency = data.shop.currencyCode
  report.visits = rows(data.visits)?.flatMap((v) =>
    typeof v.landing_page_path === "string" &&
    Number.isFinite(Number(v.sessions)) &&
    Number.isFinite(Number(v.products_viewed))
      ? [
          {
            path: v.landing_page_path,
            source: typeof v.referrer_source === "string" ? v.referrer_source : "",
            visits: Number(v.sessions),
            products: Number(v.products_viewed)
          }
        ]
      : []
  )
  report.sales = rows(data.sales)?.flatMap((v) =>
    typeof v.page_path === "string" && Number.isFinite(Number(v.net_sales)) && Number.isFinite(Number(v.orders))
      ? [{ path: v.page_path, net: Number(v.net_sales), orders: Number(v.orders) }]
      : []
  )
}

export async function blogReport(
  ctx: Context,
  query: AdminQuery,
  performance: boolean,
  id: unknown,
  owner: boolean,
  feedback = false
) {
  const m = ctx.row.manifest
  const remote = m.articles.find((a) => a.id === id)?.remote
  ensure(!id || remote?.published, "changed")
  const stamp = (days: number) => calendarTime(Date.now() - days * day, "America/Los_Angeles").slice(0, 10)
  const report: BlogReport = { start: stamp(30), end: stamp(3), terms: [] }
  const snapshot = !performance && (await currentMarket(ctx))
  if (snapshot) {
    const saved = await read<Research>(ctx, snapshot)
    report.checked = saved.checked
    report.market = saved.market
    const peers = new Set(tracking(ctx))
    report.terms = saved.terms.map((t) => ({
      ...t,
      rankings: t.rankings.filter((r) => !r.domain || peers.has(r.domain))
    }))
  }
  // Search Console credentials belong to a shop, not to every staff session.
  await Promise.allSettled([
    owner ? searchTraffic(ctx, report, remote?.url, performance) : undefined,
    performance || (owner && feedback) ? articleSales(query, report) : undefined
  ])
  return report
}
