import { afterEach, expect, it, vi } from "vitest"
import { organicPage, searchClient, type Market, type Ranking, type SearchPage } from "../src/blogWriter/dataForSeo"
import { contenderQueries, decisions, opportunityScore, relatedQuestion } from "../src/blogWriter/searchDecisions"
import { linkAudit } from "../src/blogWriter/storeResearch"

const market: Market = {
  domain: "store.example",
  competitors: ["journal.example"],
  locationCode: 2840,
  languageCode: "en"
}
const term = "pour over coffee ratios"
const baseline: Ranking = {
  term,
  domain: "journal.example",
  position: 3,
  url: "https://journal.example/blog/brew",
  title: "Brew",
  volume: 100
}
function result(keyword: string, pages: SearchPage[]) {
  return { term: keyword, pages, overview: false, questions: ["How do I measure water?"] }
}
const guides = Array.from({ length: 6 }, (_, i) => ({
  title: "Brewing method " + i,
  position: i + 1,
  domain: i ? "p" + i + ".example" : "journal.example",
  url: "https://" + (i ? "p" + i + ".example" : "journal.example") + "/blog/method"
}))
afterEach(() => vi.unstubAllGlobals())

it("ranks by attainable demand and keeps matching tracked URLs in one brief regardless of input order", () => {
  const secondary = "easy coffee ratios"
  const pool = contenderQueries(
    market,
    [
      { ...baseline, difficulty: 4 },
      { ...baseline, term: secondary, difficulty: 95 }
    ],
    ["pour over coffee ratios made easy"]
  )
  const tracked = guides.map((page) => ({ ...page, url: page.url + "/?utm_campaign=test#extra" }))
  const results = [result(secondary, tracked), result(term, guides)]
  const ranked = decisions(market, pool.toReversed(), results, [])
  expect(ranked.find((d) => d.term === secondary)).toMatchObject({ action: "combine", reason: term })
  const rows = decisions(market, pool, results, [{ title: secondary, text: "" }])
  expect(rows.map((r) => r.action)).toEqual(["refresh", "refresh"])
  expect(opportunityScore({ ...ranked[0], difficulty: 80 })).toBeLessThan(
    opportunityScore({ ...ranked[0], difficulty: 30 })
  )
})

it("skips unrelated senses and selects the closest verified reader question", () => {
  expect(relatedQuestion("bass strings", ["How do I catch bass?", "How often do I change bass strings?"], guides)).toBe(
    "How often do I change bass strings?"
  )
  expect(relatedQuestion("glass filter", ["Can I clean glass with a cloth?"], guides)).toBeUndefined()
  expect(relatedQuestion("bass shop", ["Which bass shop sells fishing rods?"], guides)).toBeUndefined()
  expect(
    relatedQuestion(
      "cafe grinders",
      ["Can I use a café grinder for espresso?"],
      [{ ...guides[0], title: "Espresso grinders" }]
    )
  ).toBe("Can I use a café grinder for espresso?")
})
it("moves through ranking pages by provider row count even when a result is discarded", async () => {
  const item = {
    keyword_data: { keyword: "milk foam", keyword_info: { search_volume: 20 } },
    ranked_serp_element: { serp_item: { type: "organic", url: baseline.url, rank_group: 3 } }
  }
  const offsets: number[] = []
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    offsets.push(JSON.parse(String(init.body))[0].offset)
    return Response.json({
      cost: 0.01,
      status_code: 20000,
      tasks: [{ status_code: 20000, result: [{ items: offsets.length === 1 ? [{}] : [item], total_count: 2 }] }]
    })
  })
  const page = await searchClient("sample", market, 1).rankings(market.competitors[0])
  expect(page).toMatchObject({ total: 2, fetched: 2, rows: [{ term: "milk foam", position: 3 }] })
  expect(offsets).toEqual([0, 1])
})

it("separates a shop gap, a shopping result, an existing guide and unconfirmed competition", () => {
  const candidates = contenderQueries(market, [baseline], ["Pour over coffee filters"])
  expect(Number.isFinite(candidates[0].priority)).toBe(true)
  const decide = (pages: SearchPage[]) => decisions(market, candidates, [result(term, pages)], [])[0].action
  expect(decide(guides)).toBe("consider")
  expect(decide(guides.slice(1))).toBe("hold")
  expect(decide(guides.slice(0, 2))).toBe("hold")
  expect(decide(guides.map((p) => ({ ...p, url: p.url.replace("/blog/", "/collections/") })))).toBe("shop")
  expect(
    decide([
      ...guides,
      { position: 7, title: "Our guide", domain: "store.example", url: "https://store.example/blogs/help/brew" }
    ])
  ).toBe("refresh")
  expect(
    decisions(
      market,
      candidates,
      [result(term, guides)],
      [{ title: "Water and scales", text: "Comparing pour over coffee ratios in grams." }]
    )[0].action
  ).toBe("refresh")
  expect(contenderQueries(market, [baseline], ["Camping chairs"])).toEqual([])
})
it("uses verified URL overlap to avoid assigning multiple articles to the same decision", () => {
  const keyword = "coffee ratios for a pour over"
  const contenders = contenderQueries(market, [baseline, { ...baseline, term: keyword, volume: 40 }], ["coffee"])
  const actions = decisions(market, contenders, [result(term, guides), result(keyword, guides)], [])
  expect(actions.map((d) => d.action)).toEqual(["consider", "combine"])
  expect(actions[1].reason).toBe(term)
  const competing = contenderQueries(
    market,
    [baseline, { ...baseline, domain: market.domain, url: "https://store.example/blogs/coffee", position: 16 }],
    ["coffee"]
  )
  expect(decisions(market, competing, [result(term, guides)], [])[0].action).toBe("refresh")
})
it("extracts the visible host from opaque redirects and never retains a tracking token", () => {
  const raw = {
    type: "organic",
    rank_group: 1,
    url: "https://google.com/goto?url=opaque&gsessionid=private",
    title: "Make tea"
  }
  expect(organicPage(raw)).toEqual([])
  expect(organicPage({ ...raw, breadcrumb: "https://www.tea.example › blog › brewing" })).toEqual([
    { title: "Make tea", position: 1, domain: "tea.example", trail: "blog/brewing" }
  ])
  expect(organicPage({ ...raw, url: "https://shop.example/blog?a=private" })[0].url).toBe("https://shop.example/blog")
  expect(organicPage({ ...raw, url: "javascript:secret" })).toEqual([])
})
it("caps billable calls before dispatch and rejects failed tasks without retrying", async () => {
  const send = vi.fn<() => Promise<Response>>(async () =>
    Response.json({ cost: 0.002, status_code: 20000, tasks: [{ status_code: 40000 }] })
  )
  vi.stubGlobal("fetch", send)
  const client = searchClient("local", market, 0.002)
  await expect(client.rankings("wrong.example")).rejects.toThrow("denied")
  await expect(client.verify(term)).rejects.toThrow("unavailable")
  expect(client.cost()).toBe(0.002)
  await expect(client.verify(term)).rejects.toThrow("budget")
  expect(send).toHaveBeenCalledTimes(1)
})
it("allows perfect restraint without rewarding imaginary anchors", () => {
  const skip = { score: "na", reason: "No placements" }
  const full = { score: "10", reason: "No relevant alternatives" }
  const audit = {
    relevance: skip,
    naturalness: skip,
    accuracy: skip,
    restraint: full,
    opportunities: full,
    independence: full
  }
  expect(linkAudit(audit, false).map((x) => x.value)).toEqual([10, 10, 10])
  expect(
    linkAudit({ ...audit, productCoverage: { score: "2", reason: "Missed the filters" } }, false).at(-1)
  ).toMatchObject({ name: "bw-links-product-coverage", value: 2 })
  expect(linkAudit({ ...audit, productCoverage: skip }, false)).toHaveLength(3)
  expect(() => linkAudit(audit, true)).toThrow("invalid")
  expect(() => linkAudit({ ...audit, restraint: { ...full, score: "11" } }, false)).toThrow("invalid")
})
