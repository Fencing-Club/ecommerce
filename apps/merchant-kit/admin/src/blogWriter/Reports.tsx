import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks"
import { activeJob, type BlogReport, type BlogTerm, type SearchRow } from "../../../shared/blogWriter"
import { needsContentAccess, type Tools, when } from "./workspace"

export function Overview({ tools }: { tools: Tools }) {
  const { space, t, setTab, beginPublication } = tools
  const publications = space.sources.filter((s) => s.kind === "feed")
  const pending = space.articles.filter((a) => a.pending)
  const drafts = space.articles.filter((a) => !a.pending && !a.remote?.scheduledFor && !a.history[0].approved)
  const ideas = space.ideas.filter((i) => i.status === "proposed")
  const upcoming = [
    ...space.jobs
      .filter((j) => activeJob(j) && ["draft", "manual", "reminder"].includes(j.kind))
      .map((j) => ({
        due: j.due,
        title: j.title,
        kind: t("jobs." + j.kind),
        open: () => setTab("schedule", j.due)
      })),
    ...space.articles.flatMap((a) =>
      a.remote?.scheduledFor
        ? [
            {
              due: a.remote.scheduledFor,
              title: a.history[0].title,
              kind: t("scheduledShopify"),
              open: () => beginPublication(a.id)
            }
          ]
        : []
    )
  ].sort((x, y) => x.due - y.due)
  const tasks = [
    ...(pending.length
      ? [{ label: t("checkSchedule"), detail: pending[0].history[0].title, open: () => setTab("articles") }]
      : []),
    ...(drafts.length
      ? [{ label: t("review"), detail: drafts[0].history[0].title, open: () => setTab("articles") }]
      : []),
    ...(ideas.length
      ? [{ label: t("ideaCount", { count: ideas.length }), detail: ideas[0].title, open: () => setTab("ideas") }]
      : []),
    ...(needsContentAccess(space)
      ? [{ label: t("reviewAccess"), detail: t("contentAccess"), open: () => setTab("sources") }]
      : []),
    ...(space.features.owner && space.features.feeds && space.settings.sync && !publications.length
      ? [{ label: t("sources"), detail: t("connectSources"), open: () => setTab("sources") }]
      : []),
    ...(!space.competitors?.length
      ? [{ label: t("competitors"), detail: t("competitorHelp"), open: () => setTab("competitors") }]
      : [])
  ]
  return (
    <div className="bw-workspace">
      <div className="bw-list">
        <s-section>
          <div className="bw-list">
            <s-heading>{t("attention")}</s-heading>
            {tasks.length === 0 && <s-text>{t("caughtUp")}</s-text>}
            {tasks.map((x) => (
              <div className="bw-foot bw-task" key={x.label}>
                <strong>{x.detail}</strong>
                <s-button onClick={x.open}>{x.label}</s-button>
              </div>
            ))}
          </div>
        </s-section>
        <s-section>
          <div className="bw-list">
            <s-heading>{t("insights")}</s-heading>
            {space.jobs
              .filter((j) => j.recommendation && ideas.some((i) => i.id === j.recommendation?.id))
              .slice(0, 2)
              .map((j) => (
                <div key={j.id} className="bw-foot">
                  <span>{j.recommendation?.reason}</span>
                  <s-button onClick={() => setTab("ideas")}>{t("ideas")}</s-button>
                </div>
              ))}
            <div className="bw-foot">
              <s-text>{t("insightsHint")}</s-text>
              <s-button onClick={() => setTab("performance")}>{t("performance")}</s-button>
            </div>
          </div>
        </s-section>
      </div>
      <div className="bw-list">
        <s-section>
          <div className="bw-list">
            <s-heading>{t("upNext")}</s-heading>
            {!upcoming.length && <s-text>{t("noDates")}</s-text>}
            {upcoming.slice(0, 3).map((x) => (
              <div className="bw-line" key={x.title + x.due}>
                <s-button variant="tertiary" onClick={x.open}>
                  {x.title}
                </s-button>
                <span>{when(x.due, space.settings.zone)}</span>
                <span>
                  <s-badge tone="info">{x.kind}</s-badge>
                </span>
              </div>
            ))}
            <s-button onClick={() => setTab("schedule")}>{t("viewCalendar")}</s-button>
          </div>
        </s-section>
        <s-section>
          <div className="bw-list">
            <s-heading>{t("researchLinks")}</s-heading>
            {(["keywords", "competitors", "sources"] as const).map((k) => (
              <div key={k} className="bw-foot">
                <span>
                  {t(k)} ({k === "sources" ? publications.length : (space[k]?.length ?? 0)})
                </span>
                <s-button
                  accessibilityLabel={t("goTo", { page: t(k) })}
                  variant="tertiary"
                  icon="arrow-right"
                  onClick={() => setTab(k)}
                />
              </div>
            ))}
          </div>
        </s-section>
      </div>
    </div>
  )
}

function metric(row: SearchRow | undefined, t: Tools["t"]) {
  return row
    ? t("googleMetrics", { clicks: row.clicks, impressions: row.impressions, rank: row.position.toFixed(1) })
    : "—"
}
function Performance({ tools, report }: { tools: Tools; report: BlogReport }) {
  const { space, t, reportId, setTab, performance, startIdea } = tools
  const [term, search] = useState("")
  const [order, sort] = useState("trafficClicked")
  const live = space.articles.filter((a) => a.remote?.published && (!reportId || a.id === reportId))
  const rows = live.flatMap(({ id, history, remote }) => {
    if (!remote) {
      return []
    }
    const path = new URL(remote.url).pathname
    const google = report.search?.find((r) => r.keys[0] === remote.url)
    const traffic = report.visits?.filter((r) => r.path === path)
    const sales = report.sales?.find((r) => r.path === path)
    const visits = traffic?.length ? traffic.reduce((n, r) => n + r.visits, 0) : undefined
    const products = traffic?.length ? traffic.reduce((n, r) => n + r.products, 0) : undefined
    const money =
      sales && report.currency
        ? new Intl.NumberFormat(undefined, { style: "currency", currency: report.currency }).format(sales.net)
        : "—"

    const title = history.find((h) => h.id === remote.revision)?.title ?? history[0].title
    const metrics = new Map([
      ["trafficClicked", google?.clicks],
      ["trafficShown", google?.impressions],
      ["clickPercent", google?.impressions ? google.clicks / google.impressions : undefined],
      ["rankShort", google?.position],
      ["visits", visits],
      ["productsViewed", products],
      ["orders", sales?.orders],
      ["netSales", sales?.net]
    ])
    return [{ id, history, remote, google, traffic, visits, products, sales, money, title, metrics }]
  })
  const columns = [
    "trafficClicked",
    "trafficShown",
    "clickPercent",
    "rankShort",
    "visits",
    "productsViewed",
    "orders",
    "netSales"
  ]
  const direction = order === "rankShort" ? " ↑" : " ↓"
  const shown = rows
    .filter((r) => r.title.toLowerCase().includes(term.toLowerCase().trim()))
    .sort((a, b) => {
      const left = a.metrics.get(order),
        right = b.metrics.get(order)
      if (left === undefined || right === undefined) {
        return Number(left === undefined) - Number(right === undefined)
      }
      return order === "rankShort" ? left - right : right - left
    })
  function format(column: string, value: number | undefined) {
    if (value === undefined) {
      return "—"
    }
    if (column === "clickPercent") {
      return value.toLocaleString(undefined, { style: "percent", maximumFractionDigits: 1 })
    }
    if (column === "rankShort") {
      return value.toFixed(1)
    }
    return value.toLocaleString()
  }
  return (
    <div className="bw-list">
      {reportId && (
        <div>
          <s-button variant="tertiary" icon="arrow-left" onClick={() => setTab("performance")}>
            {t("performance")}
          </s-button>
        </div>
      )}
      <s-section>
        <div className="bw-list">
          <s-heading>{t("articleResults")}</s-heading>
          <s-text color="subdued">
            {report.start} – {report.end}. {t("attribution")}
          </s-text>
          {!report.search && <s-text>{t("searchUnavailable")}</s-text>}
          {(!report.visits || !report.sales) && <s-text>{t("salesUnavailable")}</s-text>}
          {!live.length && <s-button onClick={() => setTab("articles")}>{t("fromShopify")}</s-button>}
          {!reportId && !!rows.length && (
            <div className="bw-metrics">
              {["trafficClicked", "trafficShown", "productsViewed", "orders", "netSales"].map((k) => {
                const values = rows.flatMap((r) => r.metrics.get(k) ?? [])
                const sum = values.reduce((total, n) => total + n, 0)
                let label = values.length ? sum.toLocaleString() : "—"
                if (k === "netSales") {
                  label =
                    values.length && report.currency
                      ? new Intl.NumberFormat(undefined, { style: "currency", currency: report.currency }).format(sum)
                      : "—"
                }
                return (
                  <div key={k}>
                    <s-text color="subdued">{t(k)}</s-text>
                    <strong>{label}</strong>
                  </div>
                )
              })}
            </div>
          )}
          {reportId &&
            rows.map(({ id, history, remote, google, traffic, visits, products, sales, money, title }) => {
              return (
                <div className="bw-line" key={id}>
                  <div className="bw-foot">
                    <strong>{title}</strong>
                    <a href={remote.url} target="_blank" rel="noreferrer">
                      {t("visit")}
                    </a>
                  </div>
                  <span>{metric(google, t)}</span>
                  <div className="bw-metrics">
                    {[
                      ["visits", visits],
                      ["productsViewed", products],
                      ["orders", sales?.orders],
                      ["netSales", money]
                    ].map(([key, n]) => (
                      <div key={key}>
                        <s-text color="subdued">{t(String(key))}</s-text>
                        <strong>{n ?? "—"}</strong>
                      </div>
                    ))}
                  </div>
                  {reportId && (
                    <>
                      <s-heading>{t("referrers")}</s-heading>
                      {!traffic?.length && <s-text>{t("noResults")}</s-text>}
                      {traffic?.map((r) => (
                        <span key={r.source}>
                          {r.source || t("unknownSource")} ({r.visits})
                        </span>
                      ))}
                      <s-heading>{t("searchTerms")}</s-heading>
                      {!report.queries?.length && <s-text>{t("noResults")}</s-text>}
                      {report.queries?.map((r) => (
                        <div className="bw-foot" key={r.keys[0]}>
                          <span>
                            {r.keys[0]} / {metric(r, t)}
                          </span>
                          <s-button onClick={() => tools.compare("", r.keys[0])}>{t("viewKeyword")}</s-button>
                        </div>
                      ))}
                      <div>
                        <s-button onClick={() => startIdea(history[0].title)}>{t("newBrief")}</s-button>
                      </div>
                    </>
                  )}
                </div>
              )
            })}
        </div>
      </s-section>
      {!reportId && !!rows.length && (
        <s-section>
          <div className="bw-list">
            <div className="bw-between">
              <div className="bw-actions">
                <s-heading>{t("publishedList")}</s-heading>
                <s-badge>{shown.length}</s-badge>
              </div>
            </div>
            <div className="bw-report-tools">
              <div>
                <s-search-field
                  label={t("performanceSearch")}
                  placeholder={t("performanceSearch")}
                  labelAccessibilityVisibility="exclusive"
                  value={term}
                  onInput={(e) => search(e.currentTarget.value)}
                />
              </div>
              <div>
                <s-select
                  label={t("performanceSort")}
                  labelAccessibilityVisibility="exclusive"
                  value={order}
                  onChange={(e) => sort(e.currentTarget.value)}
                >
                  {columns.map((k) => (
                    <s-option value={k} key={k}>
                      {t(k)}
                    </s-option>
                  ))}
                </s-select>
              </div>
            </div>
            {!shown.length ? (
              <s-text>{t("noResults")}</s-text>
            ) : (
              <s-table>
                <s-table-header-row>
                  <s-table-header listSlot="primary">{t("performanceArticle")}</s-table-header>
                  {columns.map((k) => (
                    <s-table-header key={k} format="numeric">
                      {t(k)}
                      {order === k ? direction : ""}
                    </s-table-header>
                  ))}
                </s-table-header-row>
                <s-table-body>
                  {shown.map((row) => (
                    <s-table-row key={row.id}>
                      <s-table-cell>
                        <button
                          type="button"
                          className="bw-inline bw-report-title"
                          aria-label={t("openReport") + ", " + row.title}
                          onClick={() => performance(row.id)}
                        >
                          {row.title}
                        </button>
                      </s-table-cell>
                      {columns.map((k) => (
                        <s-table-cell key={k}>
                          {k === "netSales" ? row.money : format(k, row.metrics.get(k))}
                        </s-table-cell>
                      ))}
                    </s-table-row>
                  ))}
                </s-table-body>
              </s-table>
            )}
          </div>
        </s-section>
      )}
    </div>
  )
}

export function Reports({ tools }: { tools: Tools }) {
  const { call, tab, reportId, space, t, busy, compare, competitor, keyword, setTab } = tools
  const [report, display] = useState<BlogReport>()
  const [filter, filterBy] = useState("")
  const [term, inspect] = useState(keyword)
  const [peer, select] = useState(competitor)
  const [value, enter] = useState("")
  const [gap, filterGap] = useState("all")
  const competitors = space.competitors ?? []
  const keywords = space.keywords ?? []
  const sites = tab === "competitors"
  const kind = sites ? "competitor" : "keyword"
  async function track(input: string, remove = false) {
    if (await call({ action: "track", kind, value: input, remove })) {
      enter("")
    }
  }
  async function reload() {
    const next = await call({ action: "report", kind: tab, id: reportId })
    display(next?.report)
  }
  const loadReportRef = useRef(reload)
  useLayoutEffect(() => {
    loadReportRef.current = reload
  })
  useEffect(() => {
    display(undefined)
    void loadReportRef.current()
  }, [tab, reportId])
  if (tab === "performance") {
    return report ? (
      <Performance tools={tools} report={report} />
    ) : (
      <s-button loading={busy} onClick={reload}>
        {t("reload")}
      </s-button>
    )
  }
  const rows = new Map<string, BlogTerm>()
  for (const item of report?.terms ?? []) {
    rows.set(item.term, item)
  }
  const clicks = new Map(report?.search?.map((r) => [r.keys[0], r]))
  for (const k of [...keywords, ...clicks.keys()]) {
    if (!rows.has(k)) {
      rows.set(k, { term: k, volume: 0, rankings: [] })
    }
  }
  const data = [...rows.values()].map((r) => {
    const own = r.rankings.find((x) => !x.domain)
    const rivals = r.rankings.filter((x) => competitors.includes(x.domain)).toSorted((x, y) => x.position - y.position)
    const other = peer ? rivals.find((x) => x.domain === peer) : rivals[0]
    return { ...r, own, rivals, other }
  })
  if (term) {
    const item = data.find((d) => d.term === term)
    return (
      <div className="bw-list">
        <div>
          <s-button
            variant="tertiary"
            icon="arrow-left"
            onClick={() => {
              if (reportId) {
                tools.performance(reportId)
              } else {
                inspect("")
              }
            }}
          >
            {t(reportId ? "performance" : "keywords")}
          </s-button>
        </div>
        <s-section>
          <div className="bw-list">
            <s-heading>{term}</s-heading>
            <span>{metric(clicks.get(term), t)}</span>
            <s-heading>{t("yourPages")}</s-heading>
            {!report?.queries?.some((r) => r.keys[0] === term) && <s-text>{t("noResults")}</s-text>}
            {report?.queries
              ?.filter((r) => r.keys[0] === term)
              .map((r) => (
                <div className="bw-line" key={r.keys[1]}>
                  <span>{r.keys[1]}</span>
                  {metric(r, t)}
                </div>
              ))}
            <s-heading>{t("rankings")}</s-heading>
            <span>
              {t("sample")} {report?.checked ? when(report.checked, space.settings.zone) : t("noMarket")}
            </span>
            {["", ...competitors].map((domain) => {
              const rank = item?.rankings.find((r) => r.domain === domain)
              return (
                <div key={domain} className="bw-foot bw-task">
                  <strong>{domain || t("yourStore")}</strong>
                  {rank?.url && (
                    <a href={rank.url} target="_blank" rel="noreferrer">
                      {rank.title || domain}
                    </a>
                  )}
                  <span>{rank?.position ?? "—"}</span>
                </div>
              )
            })}
            <div>
              <s-button variant="primary" onClick={() => tools.startIdea(term)}>
                {t("newBrief")}
              </s-button>
            </div>
          </div>
        </s-section>
      </div>
    )
  }
  return (
    <div className="bw-list">
      {competitor && (
        <div>
          <s-button icon="arrow-left" variant="tertiary" onClick={() => setTab("competitors")}>
            {t("competitors")}
          </s-button>
        </div>
      )}
      <s-section>
        <div className="bw-list">
          <div className="bw-foot">
            <s-heading>{t(tab)}</s-heading>
            {!sites && (
              <s-button variant="tertiary" onClick={() => setTab("competitors")}>
                {t("manageSites")}
              </s-button>
            )}
            <s-button disabled={busy} onClick={reload}>
              {t("reload")}
            </s-button>
          </div>
          {space.features.owner && (
            <div className="bw-actions">
              <s-text-field
                label={t(sites ? "domain" : "keyword")}
                value={value}
                onInput={(e) => enter(e.currentTarget.value)}
              />
              <s-button
                disabled={busy || !value.trim() || (sites && competitors.length >= 7)}
                onClick={() => track(value)}
              >
                {t(sites ? "addSite" : "track")}
              </s-button>
            </div>
          )}
          <s-text color="subdued">
            {t("sample")} {report?.checked ? when(report.checked, space.settings.zone) : t("noMarket")}
          </s-text>
          {sites ? (
            <>
              <s-text>{t("competitorHelp")}</s-text>
              {competitors.map((domain) => {
                const matches = data.filter((d) => d.rivals.some((x) => x.domain === domain))
                const shared = matches.filter((d) => d.own)
                const lead = shared.filter((d) =>
                  d.rivals.some((x) => x.domain === domain && x.position < (d.own?.position ?? 0))
                )
                return (
                  <div key={domain} className="bw-line">
                    <div className="bw-foot">
                      <strong>{domain}</strong>
                      <s-button onClick={() => compare(domain)}>{t("keywords")}</s-button>
                      {space.features.owner && (
                        <s-button variant="tertiary" disabled={busy} onClick={() => track(domain, true)}>
                          {t("stopTracking")}
                        </s-button>
                      )}
                    </div>
                    <span>
                      {report?.terms.length
                        ? t("comparisonCount", {
                            shared: shared.length,
                            lead: lead.length,
                            only: matches.length - shared.length
                          })
                        : t("noMarket")}
                    </span>
                  </div>
                )
              })}
            </>
          ) : (
            <>
              <div className="bw-actions">
                <s-search-field
                  label={t("keywordSearch")}
                  value={filter}
                  onInput={(e) => filterBy(e.currentTarget.value)}
                />
                <s-select label={t("compareWith")} value={peer} onChange={(e) => select(e.currentTarget.value)}>
                  <s-option value="">{t("topRival")}</s-option>
                  {competitors.map((d) => (
                    <s-option key={d} value={d}>
                      {d}
                    </s-option>
                  ))}
                </s-select>
                <s-select label={t("filter")} value={gap} onChange={(e) => filterGap(e.currentTarget.value)}>
                  {["all", "tracked", "behind", "onlyRival"].map((x) => (
                    <s-option key={x} value={x}>
                      {t(x)}
                    </s-option>
                  ))}
                </s-select>
              </div>
              {report?.search ? (
                <s-text>
                  Google Search / {report.start} – {report.end}
                </s-text>
              ) : (
                <s-text>{t("searchUnavailable")}</s-text>
              )}
              {data
                .filter(
                  (x) =>
                    x.term.toLowerCase().includes(filter.trim().toLowerCase()) &&
                    (gap === "all" ||
                      (gap === "tracked" && keywords.includes(x.term)) ||
                      (gap === "behind" && x.other && x.own && x.other.position < x.own.position) ||
                      (gap === "onlyRival" && !x.own && x.other))
                )
                .map((row) => {
                  const delta = row.other && row.own ? row.own.position - row.other.position : 0
                  return (
                    <div key={row.term} className="bw-line">
                      <div className="bw-foot">
                        <strong>{row.term}</strong>
                        {row.volume > 0 && <span>{t("searchVolume", { count: row.volume })}</span>}
                        <s-button onClick={() => inspect(row.term)}>{t("rankings")}</s-button>
                        {space.features.owner && (
                          <s-button
                            variant="tertiary"
                            disabled={busy}
                            onClick={() => track(row.term, keywords.includes(row.term))}
                          >
                            {t(keywords.includes(row.term) ? "stopTracking" : "track")}
                          </s-button>
                        )}
                      </div>
                      <div className="bw-actions">
                        <span>{metric(clicks.get(row.term), t)}</span>
                        <span>
                          {t("yourRank")} {row.own?.position ?? "—"}
                        </span>
                        {row.other && (
                          <span>
                            {row.other.domain} #{row.other.position}
                          </span>
                        )}
                        {delta !== 0 && (
                          <s-badge tone={delta > 0 ? "warning" : "success"}>
                            {t(delta > 0 ? "placesBehind" : "placesAhead", { count: Math.abs(delta) })}
                          </s-badge>
                        )}
                      </div>
                    </div>
                  )
                })}
            </>
          )}
        </div>
      </s-section>
    </div>
  )
}
