import { useState } from "preact/hooks"
import { pageGroups, searchFilters, type InspectedPage, listingPageSize } from "../../../shared/googleComparisons"
import { inspectionLink, searchConsoleLink, type SearchConsoleView } from "../../../shared/searchConsole"
import { SectionSwitcher } from "../SectionSwitcher"
import { dateText, type ReportProps } from "./googleUi"

type SearchPagesProps = ReportProps & { search: Extract<SearchConsoleView, { status: "connected" }> }
export function SearchPages({
  api,
  zone,
  t,
  search,
  overview,
  filter,
  scope,
  onCoverage,
  onRefresh,
  busy,
  onBack
}: SearchPagesProps) {
  const { pages } = overview
  const { i18n } = api
  const time = (date?: number | null) => dateText(i18n, date, zone)
  const [query, setQuery] = useState(scope?.path ?? "")
  const [expanded, setExpanded] = useState(scope?.path ?? "")
  const [start, setStart] = useState(0)
  const totals = searchFilters.map((id) => ({ id, total: pages.filter((row) => pageGroups(row)[id]).length }))
  const [selected, setSelected] = useState(
    searchFilters.find((k) => k === filter) ?? (scope ? "all" : (totals.find((x) => x.total)?.id ?? "all"))
  )
  const filtered = pages.filter(
    (row) =>
      pageGroups(row)[selected] &&
      ((row.title ?? "") + " " + row.path).toLowerCase().includes(query.trim().toLowerCase())
  )
  const offset = start >= filtered.length ? 0 : start
  function local(row: InspectedPage) {
    if (!row.checked) {
      return t("unchecked")
    }
    return row.rules.length
      ? i18n.formatList(
          row.rules.map((rule) =>
            rule === "price-zero" ? t("zero") : i18n.translate("structuredData.issues.rules." + rule + ".title")
          )
        )
      : t("clean")
  }
  function indexing(row: InspectedPage) {
    if (!row.inspection) {
      return "noInspection"
    }
    if (pageGroups(row).excluded) {
      return "excluded"
    }
    return row.inspection.indexVerdict === "PASS" ? "indexed" : "unverified"
  }
  function guidance(row: InspectedPage) {
    if (!row.inspection) {
      return "waitingInspection"
    }
    if (pageGroups(row).newer) {
      return "predates"
    }
    if (!row.inspection.lastCrawlAt) {
      return "noCrawl"
    }
    return pageGroups(row).excluded ? "reviewIndex" : "compareDates"
  }
  function google(row: InspectedPage) {
    const inspection = row.inspection
    if (!inspection) {
      return t("noInspection")
    }
    if (pageGroups(row).excluded) {
      return t("excluded")
    }
    return inspection.issues[0]?.message ?? t(pageGroups(row).errors ? "errors" : indexing(row))
  }
  return (
    <>
      <div>
        <s-button icon="arrow-left" variant="tertiary" onClick={onBack}>
          {t("connections")}
        </s-button>
      </div>
      <section className="sd-card sg-stack">
        <div className="sg-row">
          <div>
            <h2 tabIndex={-1}>{t("pages")}</h2>
            <small>{search.siteUrl}</small>
          </div>
          {overview.owner ? (
            <s-button icon="refresh" loading={busy} disabled={busy} onClick={() => onRefresh("search")}>
              {t("refresh")}
            </s-button>
          ) : null}
        </div>
        <small>{t("crawl")}</small>
        <SectionSwitcher
          label={t("filterPages")}
          options={totals.map(({ id, total }) => ({
            id,
            label: t(id === "all" ? "allPages" : id) + " (" + i18n.formatNumber(total) + ")"
          }))}
          selected={selected}
          selectedLabel={(section) => t("selected", { section })}
          onSelect={(id) => {
            setSelected(id)
            setStart(0)
            setExpanded("")
          }}
        />
        <s-search-field
          labelAccessibilityVisibility="exclusive"
          label={t("findPage")}
          placeholder={t("findPage")}
          value={query}
          onInput={(e) => {
            setQuery(e.currentTarget.value)
            setStart(0)
          }}
        />
        {filtered.length ? (
          <table className="sg-table">
            <thead>
              <tr>
                <th scope="col">{t("page")}</th>
                <th scope="col">{t("local")}</th>
                <th scope="col">{t("lastCrawl")}</th>
                <th aria-label={t("actions")} />
              </tr>
            </thead>
            {filtered.slice(offset, offset + listingPageSize).map((row) => {
              const open = expanded === row.path
              const inspection = row.inspection

              const name = row.title || row.path
              const url =
                inspectionLink(search.siteUrl, inspection?.inspectionLink) ?? searchConsoleLink(search.siteUrl)
              return (
                <tbody key={row.path}>
                  <tr>
                    <th scope="row">
                      {name}
                      <small>{row.path}</small>
                    </th>
                    <td data-label={t("local")}>
                      <div>
                        {local(row)}
                        <small>{time(row.checked)}</small>
                      </div>
                    </td>
                    <td data-label={t("lastCrawl")}>
                      <div>
                        {google(row)}
                        <small>{time(inspection?.lastCrawlAt)}</small>
                      </div>
                    </td>
                    <td>
                      <s-button
                        variant="tertiary"
                        aria-expanded={open}
                        accessibilityLabel={t(open ? "hideRow" : "reviewRow", { product: name })}
                        onClick={() => setExpanded(open ? "" : row.path)}
                      >
                        {t(open ? "hide" : "reviewAction")}
                      </s-button>
                    </td>
                  </tr>
                  {open ? (
                    <tr className="sg-expanded">
                      <td colSpan={4}>
                        <div className="sg-inset sg-stack">
                          <div className="sg-row">
                            <strong>{t("search")}</strong>
                            <s-badge tone={pageGroups(row).excluded ? "warning" : "neutral"}>
                              {t(indexing(row))}
                            </s-badge>
                          </div>
                          {inspection?.issues.map((item, i) => (
                            <div className="sg-row" key={i}>
                              <strong>{item.type}</strong>
                              <s-badge tone={item.severity === "error" ? "critical" : "warning"}>
                                {item.message}
                              </s-badge>
                            </div>
                          ))}
                          <div>{t(guidance(row))}</div>
                          <div className="sg-actions">
                            <s-button onClick={() => onCoverage(row.path)}>{t("pageCoverage")}</s-button>
                            <s-link href={url} target="_blank">
                              {t("open", { service: t("search") })}
                            </s-link>
                          </div>
                        </div>
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              )
            })}
          </table>
        ) : (
          <div className="sg-row">
            {t(pages.length ? "noResults" : "waitingInspection")}
            {pages.length ? (
              <s-button
                onClick={() => {
                  setQuery("")
                  setSelected("all")
                  setStart(0)
                }}
              >
                {t("clear")}
              </s-button>
            ) : null}
          </div>
        )}
        <div className="sg-row">
          <small aria-live="polite">
            {filtered.length
              ? t("range", {
                  start: offset + 1,
                  end: Math.min(offset + listingPageSize, filtered.length),
                  total: filtered.length
                })
              : ""}
          </small>
          {search.updatedAt ? <small>{t("updated", { date: time(search.updatedAt) })}</small> : null}
          {filtered.length > listingPageSize ? (
            <div className="sg-actions">
              <s-button disabled={!offset} onClick={() => setStart(offset - listingPageSize)}>
                {t("prev")}
              </s-button>
              <s-button
                disabled={offset + listingPageSize >= filtered.length}
                onClick={() => setStart(offset + listingPageSize)}
              >
                {t("next")}
              </s-button>
            </div>
          ) : null}
        </div>
      </section>
      {search.byAppearance ? (
        <section className="sd-card sg-stack">
          <h2>{t("impressions")}</h2>
          <small>{t("impressionWindow", { date: time(search.impressionsAt) })}</small>
          <div className="sg-metrics">
            {(["snippets", "listings"] as const).map((key) => (
              <div key={key}>
                <strong>{i18n.formatNumber(search.byAppearance?.[key] ?? 0)}</strong>
                <small>{t(key)}</small>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </>
  )
}
