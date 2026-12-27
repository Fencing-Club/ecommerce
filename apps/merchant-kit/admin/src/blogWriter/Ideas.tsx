import { useState, useRef, useLayoutEffect, useEffect } from "preact/hooks"
import { activeJob, type BlogReport, type Idea } from "../../../shared/blogWriter"
import { Accordion } from "./Accordion"
import { Brief } from "./Brief"
import { IdeaEvidence } from "./IdeaEvidence"
import { emptyIdea, parseIdeas, type Tools } from "./workspace"
function sourceOf(idea: Idea, tools: Tools) {
  if (idea.update || idea.origin === "search") {
    return "ideaSearch"
  }
  if (
    idea.origin === "library" ||
    (!idea.origin && (idea.pins.length || tools.space.jobs.some((j) => j.recommendation?.id === idea.id)))
  ) {
    return "ideaLibrary"
  }
  return "ideaMerchant"
}
export function Ideas({ tools, schedule }: { tools: Tools; schedule: (id: string) => void }) {
  const { space, t, call, busy, setTab } = tools
  const { ideas, jobs, settings } = space
  const [report, display] = useState<BlogReport>()
  const [selected, edit] = useState<Idea | undefined>(() =>
    tools.brief === undefined
      ? undefined
      : {
          ...emptyIdea,
          title: tools.brief,
          question: tools.brief,
          keywords: tools.brief && tools.brief.length <= 120 ? [tools.brief] : []
        }
  )
  const [filter, setFilter] = useState("ideaActive")
  const [term, find] = useState("")
  const [source, choose] = useState("ideaAllSources")
  const [order, sort] = useState("ideaPriority")
  const [expanded, expand] = useState("")
  const [csv, setCsv] = useState("")
  const parsed = parseIdeas(csv, ideas)
  const load = () => call({ action: "report", kind: "keywords" })
  const loadReportRef = useRef(load)
  useLayoutEffect(() => {
    loadReportRef.current = load
  })
  useEffect(() => {
    let active = true
    if (space.features.read) {
      void loadReportRef.current().then((r) => {
        if (active) {
          display(r?.report)
        }
      })
    }
    return () => {
      active = false
    }
  }, [space.features.read])
  function close() {
    edit(undefined)
    tools.setBrief(undefined)
  }
  const scheduled = (id: string) => jobs.find((j) => j.target === id && activeJob(j))
  if (selected) {
    const locked = !!scheduled(selected.id)
    return <Brief tools={tools} initial={selected} close={close} locked={locked} schedule={schedule} report={report} />
  }
  const discover =
    settings.automation &&
    space.features.ai &&
    ((space.features.archive &&
      space.sources.some((s) => s.kind === "feed" && s.archive && !s.unavailable && s.count > 0)) ||
      (space.features.owner &&
        space.features.read &&
        space.articles.some((a) => a.remote?.published) &&
        (!!space.keywords?.length || !!report?.terms.length)))
  const discovering = jobs.some((j) => j.kind === "ideas" && activeJob(j))
  const volumes = new Map(report?.terms.map((item) => [item.term.toLowerCase(), item.volume]))
  const shown = ideas
    .map((idea) => {
      const keyword = idea.keywords?.[0]
      const volume = keyword ? volumes.get(keyword.toLowerCase()) : undefined
      const job = scheduled(idea.id)
      let status: string = idea.status
      if (job) {
        status = job.kind === "draft" ? "ideaScheduled" : "ideaScheduledTask"
      } else if (idea.status === "approved") {
        status = "ideaReady"
      } else if (idea.status === "proposed") {
        status = "ideaProposed"
      }
      return { idea, keyword, volume, status, sourceId: sourceOf(idea, tools) }
    })
    .filter(
      ({ idea, status, sourceId }) =>
        (filter === "ideaActive"
          ? ["proposed", "approved"].includes(idea.status)
          : filter === "all" || status === filter) &&
        (source === "ideaAllSources" || source === sourceId) &&
        [idea.title, idea.question, idea.brief, ...(idea.keywords ?? [])]
          .join(" ")
          .toLowerCase()
          .includes(term.toLowerCase().trim())
    )
    .sort((a, b) =>
      order === "ideaPriority"
        ? Number(b.idea.status === "proposed") - Number(a.idea.status === "proposed")
        : (b.volume ?? -1) - (a.volume ?? -1)
    )
  const dismissed = filter === "archived"
  const choices = (items: string[]) =>
    items.map((k) => (
      <s-option value={k} key={k}>
        {t(k)}
      </s-option>
    ))
  async function change(idea: Idea, status: Idea["status"]) {
    if (await call({ action: "idea", idea: { ...idea, status } })) {
      expand("")
    }
  }
  return (
    <div className="bw-list">
      <div>
        <s-button icon="arrow-left" variant="tertiary" onClick={() => setTab("articles")}>
          {t("articles")}
        </s-button>
      </div>
      <s-section>
        <div className="bw-list">
          <div className="bw-between">
            <div className="bw-actions">
              <s-heading>{t(dismissed ? "dismissedIdeas" : "backlog")}</s-heading>
              <s-badge>{shown.length}</s-badge>
            </div>
            <div className="bw-actions">
              {discover && (
                <s-button
                  disabled={busy || discovering}
                  icon="magic"
                  onClick={async () => {
                    if (await call({ action: "discover" })) {
                      setTab("activity")
                    }
                  }}
                >
                  {t("ideaOpportunity")}
                </s-button>
              )}
              <s-button variant="primary" icon="plus" onClick={() => edit(emptyIdea)}>
                {t("newBrief")}
              </s-button>
            </div>
          </div>
          <div className="bw-idea-tools">
            <div>
              <s-search-field
                label={t("findIdeas")}
                labelAccessibilityVisibility="exclusive"
                placeholder={t("findIdeas")}
                value={term}
                onInput={(e) => find(e.currentTarget.value)}
              />
            </div>
            <div>
              <s-select
                label={t("ideaSource")}
                labelAccessibilityVisibility="exclusive"
                value={source}
                onChange={(e) => choose(e.currentTarget.value)}
              >
                {choices(["ideaAllSources", "ideaSearch", "ideaLibrary", "ideaMerchant"])}
              </s-select>
            </div>
            <div>
              <s-select
                label={t("filter")}
                labelAccessibilityVisibility="exclusive"
                value={filter}
                onChange={(e) => setFilter(e.currentTarget.value)}
              >
                {choices([
                  "ideaActive",
                  "all",
                  "ideaProposed",
                  "ideaReady",
                  "ideaScheduled",
                  "ideaScheduledTask",
                  "archived",
                  "deferred"
                ])}
              </s-select>
            </div>
            <div>
              <s-select
                label={t("ideaSort")}
                labelAccessibilityVisibility="exclusive"
                value={order}
                onChange={(e) => sort(e.currentTarget.value)}
              >
                {choices(["ideaPriority", "ideasSortVolume"])}
              </s-select>
            </div>
          </div>
          <div>
            <div className="bw-idea-grid bw-grid-header">
              {["ideaTitle", "ideaSource", "ideaStatus", "ideaVolume"].map((k) => (
                <span key={k}>{t(k)}</span>
              ))}
            </div>
            {!shown.length && <p>{t(ideas.length ? "noResults" : "ideaEmpty")}</p>}
            {shown.map(({ idea, keyword, volume, status, sourceId }) => {
              const explain = idea.status === "proposed" && sourceId !== "ideaMerchant"
              const opened = expanded === idea.id
              const volumeLabel = volume === undefined ? "—" : volume.toLocaleString()
              const tone = status === "ideaScheduled" ? "info" : "neutral"
              const panelId = "idea-" + idea.id
              return (
                <div key={idea.id} className="bw-grid-record">
                  <div className="bw-idea-grid">
                    <div className="bw-row-name">
                      <button type="button" className="bw-inline" onClick={() => edit(idea)}>
                        {idea.title}
                      </button>
                      <s-text color="subdued">{keyword || idea.question}</s-text>
                    </div>
                    <span>{t(sourceId)}</span>
                    <div>
                      <s-badge tone={status === "ideaProposed" ? "warning" : tone}>{t(status)}</s-badge>
                    </div>
                    <span className="bw-volume">
                      <span>{volumeLabel}</span>
                      <span>{volume !== undefined ? t("searchVolume", { count: volumeLabel }) : ""}</span>
                    </span>
                    {explain ? (
                      <button
                        className="bw-inline"
                        type="button"
                        aria-expanded={opened}
                        aria-controls={panelId}
                        aria-label={t("whyIdea") + " " + idea.title}
                        onClick={() => expand(opened ? "" : idea.id)}
                      >
                        {t("whyIdea")}
                        <s-icon type={opened ? "chevron-up" : "chevron-down"} />
                      </button>
                    ) : (
                      <button type="button" className="bw-inline" onClick={() => edit(idea)}>
                        {t("readBrief")}
                      </button>
                    )}
                  </div>
                  {explain && (
                    <div id={panelId} hidden={!opened}>
                      {opened && (
                        <div className="bw-evidence bw-list">
                          <IdeaEvidence tools={tools} idea={idea} report={report} />
                          <div className="bw-between">
                            <div className="bw-reason">
                              <strong>{t(idea.update ? "ideaUpdateReview" : "ideaReview")}</strong>
                              <div className="bw-prose">{idea.brief || idea.question}</div>
                            </div>
                            <div className="bw-actions">
                              <s-button disabled={busy} variant="tertiary" onClick={() => change(idea, "archived")}>
                                {t("dismiss")}
                              </s-button>
                              <s-button icon="edit" onClick={() => edit(idea)}>
                                {t(idea.update ? "reviewUpdate" : "briefReview")}
                              </s-button>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                  {idea.status === "archived" && (
                    <s-button disabled={busy} onClick={() => change(idea, "proposed")}>
                      {t("restoreIdea")}
                    </s-button>
                  )}
                </div>
              )
            })}
          </div>
          <div className="bw-between">
            <s-text color="subdued">
              {report?.market ? t("ideaVolumeHelp", { market: report.market }) : t("ideaNoData")}
            </s-text>
            <div className="bw-footer-links">
              <button
                className="bw-inline"
                type="button"
                onClick={() => {
                  find("")
                  choose("ideaAllSources")
                  setFilter(dismissed ? "ideaActive" : "archived")
                }}
              >
                <s-icon type="archive" />
                {t(dismissed ? "backToActive" : "dismissedIdeas")}
              </button>
              <button type="button" className="bw-inline" onClick={() => setTab("keywords")}>
                {t("goKeywords")}
                <s-icon type="arrow-right" />
              </button>
            </div>
          </div>
          {!discover && settings.automation && !ideas.length && (
            <s-button onClick={() => setTab("sources")}>{t("noDiscovery")}</s-button>
          )}
        </div>
      </s-section>
      <Accordion label={t("csv")}>
        <div className="bw-list">
          <s-text-area label={t("paste")} value={csv} onInput={(e) => setCsv(e.currentTarget.value)} />
          {csv && (
            <>
              <span>{parsed.rows.map((r) => r.title).join(", ")}</span>
              {!!parsed.invalid.length && (
                <s-text>
                  {t("invalidRows")} {parsed.invalid.join(", ")}
                </s-text>
              )}
              <s-button
                disabled={!parsed.rows.length || busy}
                onClick={async () => {
                  if (await call({ action: "importIdeas", rows: parsed.rows })) {
                    setCsv("")
                  }
                }}
              >
                {t("import")} ({parsed.rows.length})
              </s-button>
            </>
          )}
        </div>
      </Accordion>
    </div>
  )
}
