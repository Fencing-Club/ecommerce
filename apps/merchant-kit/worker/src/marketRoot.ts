import { request, type AdminQuery } from "../../shared/adminApi"

type Page<T> = { pageInfo: { hasNextPage: boolean; endCursor?: string | null }; nodes: T[] }
type Root = { locale: string; url: string }
type Market = {
  status: string
  conditions: { conditionTypes: string[]; regionsCondition: { regions: Page<{ code?: string }> } | null } | null
  webPresences: Page<{ rootUrls: Root[] }>
}

const query = `#graphql
  query RestockMarkets($after:String) {
    markets(first:4,after:$after,type:REGION,query:"status:ACTIVE"){
      pageInfo { hasNextPage endCursor }
      nodes {
        status
        conditions {
          conditionTypes
          regionsCondition {
            regions(first:100) {
              pageInfo { hasNextPage }
              nodes { ... on MarketRegionCountry { code } }
            }
          }
        }
        webPresences(first:10) { pageInfo { hasNextPage } nodes { rootUrls { locale url } } }
      }
    }
  }
`

/** Only complete, exclusively regional market assignments can prove an alternate storefront. */
export async function publishedMarkets(admin: AdminQuery) {
  const markets = new Map<string, Root[] | null>()
  let after: string | null = null
  for (let page = 0; page < 10; page++) {
    const data: { markets: Page<Market> } = await request(admin, query, { after })
    for (const market of data.markets.nodes) {
      if (market.status !== "ACTIVE") {
        continue
      }
      const regions = market.conditions?.regionsCondition?.regions
      if (!regions || regions.pageInfo.hasNextPage || regions.nodes.some((node) => !node.code)) {
        return null
      }
      const eligible =
        market.conditions?.conditionTypes.join(",") === "REGION" && !market.webPresences.pageInfo.hasNextPage
      for (const { code } of regions.nodes) {
        if (code) {
          markets.set(
            code,
            eligible && !markets.has(code) ? market.webPresences.nodes.flatMap((site) => site.rootUrls) : null
          )
        }
      }
    }
    const { pageInfo } = data.markets
    if (!pageInfo.hasNextPage) {
      return markets
    }
    if (!pageInfo.endCursor || pageInfo.endCursor === after) {
      return null
    }
    after = pageInfo.endCursor
  }
  return null
}

export function verifiedOrigin(
  roots: Root[] | null | undefined,
  storefront: { locale: string; root: string; host?: string }
) {
  if (!roots || !storefront.host) {
    return null
  }
  const locale = storefront.locale.toLowerCase()
  const exact = roots.filter((root) => root.locale.toLowerCase() === locale)
  const matches = exact.length ? exact : roots.filter((root) => root.locale.toLowerCase() === locale.split("-")[0])
  if (matches.length !== 1 || !URL.canParse(matches[0].url)) {
    return null
  }
  const url = new URL(matches[0].url)
  if (
    url.protocol !== "https:" ||
    url.hostname !== storefront.host ||
    url.port ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname.replace(/\/$/, "") !== storefront.root
  ) {
    return null
  }
  return url.origin
}
