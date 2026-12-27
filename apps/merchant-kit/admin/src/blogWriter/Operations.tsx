import { useState } from "preact/hooks"
import { activeJob, type ArchivePage, type Evidence } from "../../../shared/blogWriter"
import { Accordion } from "./Accordion"
import { download } from "./draft"
import { ShopifySync } from "./ShopifySync"
import { scoreLabel, type Tools, when } from "./workspace"

const draftLabels = { first: "firstGrades", final: "finalGrades" }
const evaluationLabels = { article: "articleGrades", writing: "editGrades", link: "linkGrades" }
function jobTone(state: string) {
  if (state === "done") {
    return "success"
  }
  if (state === "failed") {
    return "critical"
  }
  return state === "blocked" || state === "missed" ? "warning" : "neutral"
}
export function Operations({ tools }: { tools: Tools }) {
  const { space, busy, tab, t, call, setTab } = tools
  const { features: f, settings, jobs, sources } = space
  const feeds = sources.filter((s) => s.kind === "feed")
  const shopSources = sources.filter((s) => s.kind !== "feed")
  const storeAccess = f.read && f.products
  const enabled = space.shopifySync && storeAccess
  const archiveSource = shopSources.find((s) => s.kind === "articles" && s.archive)
  const [filter, setFilter] = useState("")
  const [openedId, expand] = useState("")
  const [adding, add] = useState(false)
  const visible = feeds.filter((f) => f.url.toLowerCase().includes(filter.trim().toLowerCase()))
  const [prefs, set] = useState(settings)
  const [url, setUrl] = useState("")
  const [exclude, setExclude] = useState("")
  const [limit, setLimit] = useState("15")
  const [cadence, setCadence] = useState("weekly")
  const [rights, consent] = useState(false)
  const [preview, show] = useState<{ key: string; items: Evidence[] }>()
  const [confirm, ask] = useState("")
  const [active, onlyActive] = useState(false)
  const [archive, setArchive] = useState(Boolean(f.archive))
  const [prefix, setPrefix] = useState("/")
  const [cleanup, setCleanup] = useState(false)
  const [inspection, inspect] = useState<{
    id: string
    filter: string
    after: string
    sample: string
    page: ArchivePage
  }>()
  async function loadPage(id: string, filter = "", after = "", sample = "") {
    const result = await call({ action: "inspect", id, filter, after, sample })
    if (result?.inspection) {
      inspect({ id, filter, after, sample, page: result.inspection })
    }
  }
  const form = {
    url,
    kind: "feed",
    limit: Number(limit),
    exclude,
    cadence,
    archive,
    prefix,
    cleanup: archive && cleanup && settings.automation
  }

  const key = JSON.stringify(form)
  const usd = (cost: number) => "USD " + cost.toFixed(4)
  const duration = (ms: number) => {
    const total = Math.round(ms / 1000)
    return t("duration", { minutes: Math.floor(total / 60), seconds: total % 60 })
  }
  const time = (stamp?: number) => when(stamp, settings.zone)
  const [exporting, setExporting] = useState(false)
  const evaluations = jobs.filter((j) => j.kind === "scores")
  async function exportEvaluations() {
    setExporting(true)
    try {
      const results: unknown[] = []
      while (results.length < evaluations.length) {
        const result = await call({ action: "evaluations", after: results.length })
        if (!Array.isArray(result?.replay) || !result.replay.length) {
          return
        }
        results.push(...result.replay)
      }
      download("private-evaluations.json", JSON.stringify(results, null, 2), "application/json")
    } finally {
      setExporting(false)
    }
  }
  const inspectingStore = shopSources.find((s) => s.id === inspection?.id)
  const completed = evaluations.filter((j) => j.state === "done").length
  const on = jobs.filter(activeJob)
  if (tab === "activity") {
    return (
      <div className="bw-workspace">
        <s-section>
          <div className="bw-list">
            <div className="bw-foot">
              <s-heading>{t("runs")}</s-heading>
              <div className="bw-actions">
                <s-checkbox
                  label={t("active")}
                  checked={active}
                  onChange={(e) => onlyActive(e.currentTarget.checked)}
                />
                <s-button icon="refresh" disabled={busy} onClick={() => call()}>
                  {t("reload")}
                </s-button>
              </div>
            </div>
            {!jobs.length && <s-text color="subdued">{t("noJobs")}</s-text>}
            {(active ? on : jobs).map((j) => (
              <div className="bw-line" key={j.id}>
                <div className="bw-foot">
                  <strong>
                    {t(
                      j.draftStage
                        ? draftLabels[j.draftStage]
                        : (j.scope && evaluationLabels[j.scope]) || "jobs." + j.kind
                    )}{" "}
                    / {j.title || t("discovery")}
                  </strong>
                  <s-badge tone={jobTone(j.state)}>{t(j.state)}</s-badge>
                </div>
                <s-text color="subdued">
                  {[
                    time(j.finished ?? j.due),
                    j.model,
                    j.cost !== undefined && !j.timing ? "USD " + j.cost.toFixed(5) : ""
                  ]
                    .filter(Boolean)
                    .join(" / ")}
                </s-text>
                {j.timing && (
                  <Accordion
                    label={t(j.timing.cost.partial ? "knownCost" : "generationCost")}
                    context={j.title}
                    value={usd(j.timing.cost.total)}
                  >
                    <div className="bw-list">
                      {!!j.timing.cost.search && (
                        <div className="bw-foot">
                          <span>{t("searchSpend")}</span>
                          <span>{usd(j.timing.cost.search)}</span>
                        </div>
                      )}
                      {j.timing.discoveryMs !== undefined && (
                        <div className="bw-foot">
                          <span>{t("ideaBatch")}</span>
                          <span>{usd(j.timing.cost.ideas)}</span>
                        </div>
                      )}
                      <div className="bw-foot">
                        <span>{t("toDraft")}</span>
                        <span>{usd(j.timing.cost.drafting)}</span>
                      </div>
                      <div className="bw-foot">
                        <span>{t("finalReview")}</span>
                        <span>{usd(j.timing.cost.review)}</span>
                      </div>
                      <div className="bw-foot">
                        <span>{t("grading")}</span>
                        <span>{usd(j.timing.cost.grading)}</span>
                      </div>
                      {j.timing.cost.retries > 0 && (
                        <div className="bw-foot">
                          <span>{t("retryCost")}</span>
                          <span>{usd(j.timing.cost.retries)}</span>
                        </div>
                      )}
                      {j.timing.cost.partial && <s-text>{t("partialCost")}</s-text>}
                      <s-text color="subdued">{t("costHelp")}</s-text>
                    </div>
                  </Accordion>
                )}
                {j.timing && (
                  <Accordion
                    label={t("timing")}
                    context={j.title}
                    value={j.timing.wallMs !== undefined ? duration(j.timing.wallMs) : undefined}
                  >
                    <div className="bw-list">
                      {j.timing.discoveryMs !== undefined && (
                        <div className="bw-foot">
                          <span>{t("toIdeas")}</span>
                          <span>{duration(j.timing.discoveryMs)}</span>
                        </div>
                      )}
                      {!!j.timing.waitMs && j.timing.waitMs >= 1000 && (
                        <div className="bw-foot">
                          <span>{t("toStart")}</span>
                          <span>{duration(j.timing.waitMs)}</span>
                        </div>
                      )}
                      <div className="bw-foot">
                        <span>{t("toDraft")}</span>
                        <span>{duration(j.timing.draftMs)}</span>
                      </div>
                      {j.timing.completedAt !== undefined && (
                        <div className="bw-foot">
                          <span>{t("toReview")}</span>
                          <span>{duration(j.timing.completedAt - j.timing.draftReadyAt)}</span>
                        </div>
                      )}
                      {j.timing.wallMs !== undefined && (
                        <div className="bw-foot">
                          <strong>{t("elapsed")}</strong>
                          <strong>{duration(j.timing.wallMs)}</strong>
                        </div>
                      )}
                    </div>
                  </Accordion>
                )}
                {j.link && (
                  <div>
                    {t("linkKinds." + j.link.kind)} / {t("linkModes." + j.link.mode)}{" "}
                    {j.link.anchor && <q>{j.link.anchor}</q>}
                  </div>
                )}
                {j.reason && <div>{t("error." + j.reason)}</div>}
                {j.searchReview && (
                  <Accordion
                    label={t("checkedSearches")}
                    context={j.title || t("discovery")}
                    value={usd(j.searchReview.charged)}
                  >
                    <div className="bw-list">
                      {j.searchReview.reused && <s-text color="subdued">{t("searchReused")}</s-text>}
                      {j.searchReview.partial && <s-text>{t("searchPartial")}</s-text>}
                      {!j.searchReview.terms.length && <s-text>{t("noTerms")}</s-text>}
                      {j.searchReview.terms.map((term) => (
                        <div className="bw-foot" key={term.term}>
                          <strong>{term.term}</strong>
                          <s-badge>{t("searchActions." + term.action)}</s-badge>
                        </div>
                      ))}
                    </div>
                  </Accordion>
                )}
                {j.editorial?.examples?.length ? (
                  <Accordion label={t("plannedExamples")} context={j.title} value={String(j.editorial.examples.length)}>
                    <div className="bw-list">
                      {j.editorial.examples.map((example, i) => (
                        <div key={example.title + i} className="bw-line">
                          <strong>{example.title}</strong>
                          <div>{example.need}</div>
                          <s-text color="subdued">{example.benefit}</s-text>
                        </div>
                      ))}
                    </div>
                  </Accordion>
                ) : null}
                {j.editorial && (
                  <Accordion label={t("editorialPlan")} context={j.title}>
                    <div className="bw-list">
                      <s-heading>{t("angleOptions")}</s-heading>
                      <ol>
                        {j.editorial.angles.map((angle) => (
                          <li key={angle}>
                            {angle}{" "}
                            {angle === j.editorial?.selected && <s-badge tone="success">{t("chosenAngle")}</s-badge>}
                          </li>
                        ))}
                      </ol>
                      {j.editorial.reason && <div>{j.editorial.reason}</div>}
                      {j.editorial.focus && (
                        <>
                          <s-heading>{t("readerPromise")}</s-heading>
                          <strong>{j.editorial.focus}</strong>
                          <div>{j.editorial.promise}</div>
                          <s-heading>{t("plannedLength")}</s-heading>
                          <div>{j.editorial.depth}</div>
                        </>
                      )}
                      {!!j.editorial.outline?.length && (
                        <>
                          <s-heading>{t("outline")}</s-heading>
                          <ol>
                            {j.editorial.outline.map((heading, i) => (
                              <li key={i}>{heading}</li>
                            ))}
                          </ol>
                        </>
                      )}
                      {!!j.editorial.gaps?.length && (
                        <>
                          <s-heading>{t("evidenceGaps")}</s-heading>
                          <ul>
                            {j.editorial.gaps.map((gap, i) => (
                              <li key={i}>{gap}</li>
                            ))}
                          </ul>
                        </>
                      )}
                      {!!j.editorial.feedback?.length && (
                        <>
                          <s-heading>{t("editorNotes")}</s-heading>
                          {j.editorial.feedback.map((note, i) => (
                            <div key={i}>{note}</div>
                          ))}
                        </>
                      )}
                      {j.editorial.revision && (
                        <>
                          <s-heading>{t("draftReview")}</s-heading>
                          <div>{j.editorial.revision}</div>
                        </>
                      )}
                      {j.editorial.firstWords !== undefined && j.editorial.finalWords !== undefined && (
                        <s-text color="subdued">
                          {t("wordChange", { first: j.editorial.firstWords, final: j.editorial.finalWords })}
                        </s-text>
                      )}
                    </div>
                  </Accordion>
                )}
                {!!j.library?.length && (
                  <Accordion label={t("libraryMatches")} context={j.title} value={String(j.library.length)}>
                    <div className="bw-list">
                      {j.library.map((item) => (
                        <div className="bw-line" key={item.url}>
                          <s-link href={item.url} target="_blank">
                            {item.title}
                          </s-link>
                          <s-heading>{t("strongPoint")}</s-heading>
                          <div>{item.strength}</div>
                          <s-heading>{t("opportunity")}</s-heading>
                          <div>{item.addition}</div>
                        </div>
                      ))}
                    </div>
                  </Accordion>
                )}
                {j.comparison && (
                  <Accordion
                    label={t("passageCheck")}
                    context={j.title}
                    value={t("passageVerdict." + j.comparison.verdict)}
                  >
                    <div className="bw-list">
                      <s-link href={j.comparison.url} target="_blank">
                        {j.comparison.title}
                      </s-link>
                      <div>{j.comparison.assessment}</div>
                      <s-heading>{t("editorSuggestion")}</s-heading>
                      <div>{j.comparison.action}</div>
                    </div>
                  </Accordion>
                )}
                {j.research && (
                  <Accordion label={t("researchRecord")} context={j.title} value={String(j.research.references.length)}>
                    <div className="bw-list">
                      {j.research.warning && (
                        <s-text color="subdued">{t("researchStatus." + j.research.warning)}</s-text>
                      )}
                      {!!j.research.questions.length && <s-heading>{t("researchedQuestions")}</s-heading>}
                      {j.research.questions.map((question) => (
                        <div key={question}>{question}</div>
                      ))}
                      {!!j.research.references.length && (
                        <>
                          <s-heading>{t("selectedReferences")}</s-heading>
                          {j.research.references.map((ref) => (
                            <div key={ref.url} className="bw-line">
                              <s-link href={ref.url} target="_blank">
                                {ref.title}
                              </s-link>
                              <s-text>{ref.use}</s-text>
                            </div>
                          ))}
                          <s-text color="subdued">{t("researchReview")}</s-text>
                        </>
                      )}
                    </div>
                  </Accordion>
                )}
                {!!j.inspiration?.length && (
                  <Accordion
                    label={t("inspiration")}
                    context={t("jobs." + j.kind) + ", " + j.title}
                    value={String(j.inspiration.length)}
                  >
                    <div className="bw-list">
                      <s-text color="subdued">{t("inspirationHint")}</s-text>
                      {j.inspiration.map((i) => (
                        <s-link key={i.url} href={i.url} target="_blank">
                          {i.title}
                        </s-link>
                      ))}
                    </div>
                  </Accordion>
                )}
                {j.scores?.map((score, i) => (
                  <Accordion
                    key={score.name + i}
                    label={t(score.name).startsWith("blogWriter.") ? score.name : t(score.name)}
                    context={j.link ? j.title : undefined}
                    value={scoreLabel(score, t)}
                  >
                    {score.comment}
                  </Accordion>
                ))}
                <div className="bw-actions">
                  {j.article && <s-button onClick={() => setTab("articles")}>{t("articles")}</s-button>}
                  {activeJob(j) &&
                    j.kind !== "scores" &&
                    (j.kind !== "refresh" || feeds.some((s) => s.id === j.target)) && (
                      <s-button disabled={busy} onClick={() => call({ action: "cancel", id: j.id })}>
                        {t("cancel")}
                      </s-button>
                    )}
                  {j.reason === "covered" && (
                    <s-button onClick={() => setTab("articles")}>{t("viewArticles")}</s-button>
                  )}
                  {((j.kind === "ideas" && j.state === "done") ||
                    ["covered", "editorialHold", "researchGap"].includes(j.reason ?? "")) && (
                    <s-button onClick={() => setTab("ideas")}>{t("viewIdeas")}</s-button>
                  )}
                  {["failed", "missed", "blocked"].includes(j.state) &&
                    (j.kind !== "refresh" || feeds.some((s) => s.id === j.target)) &&
                    j.reason !== "uncertain" &&
                    j.reason !== "researchGap" &&
                    j.reason !== "editorialHold" &&
                    j.reason !== "covered" && (
                      <s-button disabled={busy} onClick={() => call({ action: "retry", id: j.id })}>
                        {t("retry")}
                      </s-button>
                    )}
                  {f.owner &&
                    ["done", "failed", "blocked"].includes(j.state) &&
                    !["refresh", "probe", "manual", "reminder"].includes(j.kind) && (
                      <s-button
                        variant="tertiary"
                        onClick={async () => {
                          const result = await call({ action: "replay", id: j.id })
                          if (result?.replay) {
                            download(
                              "private-" + j.id + ".json",
                              JSON.stringify(result.replay, null, 2),
                              "application/json"
                            )
                          }
                        }}
                      >
                        {t("replay")}
                      </s-button>
                    )}
                </div>
              </div>
            ))}
          </div>
        </s-section>
        <div className="bw-side">
          <s-section>
            <div className="bw-list">
              <s-heading>{t("evaluations")}</s-heading>
              <strong>
                {completed} / {evaluations.length} {t("scored")}
              </strong>
              <s-text color="subdued">{t("feedback")}</s-text>
              {f.owner && !!evaluations.length && (
                <>
                  <s-button disabled={busy || exporting} onClick={exportEvaluations}>
                    {t("bulkReplay")}
                  </s-button>
                  <s-text color="subdued">{t("privateHistory")}</s-text>
                </>
              )}
              <span>
                {t("storage")}{" "}
                {space.articles
                  .reduce((sum, a) => sum + a.history.reduce((n, r) => n + r.bytes, 0), 0)
                  .toLocaleString()}{" "}
                {t("bytes")}
              </span>
              {f.owner && <s-button onClick={() => call({ action: "probe" })}>{t("probe")}</s-button>}
            </div>
          </s-section>
          {f.owner && (
            <s-section>
              <div className="bw-list">
                <s-heading>{t("preferences")}</s-heading>
                {(["author", "language", "zone"] as const).map((field) => (
                  <s-text-field
                    key={field}
                    label={t(field)}
                    value={prefs[field]}
                    onInput={(e) => set({ ...prefs, [field]: e.currentTarget.value })}
                  />
                ))}
                {(["voice", "style"] as const).map((field) => (
                  <s-text-area
                    key={field}
                    label={t(field)}
                    value={prefs[field]}
                    onInput={(e) => set({ ...prefs, [field]: e.currentTarget.value })}
                  />
                ))}
                <s-checkbox
                  label={t("sync")}
                  checked={prefs.sync}
                  onChange={(e) => set({ ...prefs, sync: e.currentTarget.checked })}
                />
                {f.ai && (
                  <>
                    <s-checkbox
                      label={t("ai")}
                      checked={prefs.automation}
                      onChange={(e) => set({ ...prefs, automation: e.currentTarget.checked })}
                    />
                    <s-text color="subdued">{t("consent")}</s-text>
                    {f.research && (
                      <>
                        <s-checkbox
                          label={t("autoResearch")}
                          checked={!!prefs.autoResearch && prefs.automation}
                          disabled={!prefs.automation}
                          onChange={(e) => set({ ...prefs, autoResearch: e.currentTarget.checked })}
                        />
                        <s-text color="subdued">{t("autoResearchHelp")}</s-text>
                      </>
                    )}
                    {!!f.models?.length &&
                      (["writer", "reviewer", "editor"] as const).map((k) => (
                        <s-select
                          key={k}
                          label={t(k)}
                          value={prefs[k] ?? ""}
                          onChange={(e) => set({ ...prefs, [k]: e.currentTarget.value })}
                        >
                          <s-option value="">{t("defaultModel")}</s-option>
                          {f.models?.map((name) => (
                            <s-option key={name} value={name}>
                              {name}
                            </s-option>
                          ))}
                        </s-select>
                      ))}
                    <s-number-field
                      label={t("budget")}
                      min={1}
                      max={100}
                      value={String(prefs.dailyLimit)}
                      onInput={(e) => set({ ...prefs, dailyLimit: Number(e.currentTarget.value) })}
                    />
                  </>
                )}
                <div className="bw-actions">
                  <s-button
                    variant="primary"
                    disabled={busy || JSON.stringify(settings) === JSON.stringify(prefs)}
                    onClick={() => call({ action: "settings", settings: prefs })}
                  >
                    {t("savePreferences")}
                  </s-button>
                </div>
              </div>
            </s-section>
          )}
        </div>
      </div>
    )
  }
  return (
    <div className="bw-workspace bw-sources">
      <s-section>
        <div className="bw-list">
          <div className="bw-foot">
            <div className="bw-actions">
              <s-heading>{t(inspectingStore ? "store" : "connected")}</s-heading>
              {!inspectingStore && <s-badge>{feeds.length}</s-badge>}
            </div>
            {!inspectingStore && f.owner && settings.sync && f.feeds && (
              <s-button
                icon={adding ? "x" : "plus"}
                accessibilityLabel={t(adding ? "cancel" : "shopSync.add")}
                onClick={() => add(!adding)}
              >
                {adding ? (
                  t("cancel")
                ) : (
                  <>
                    <span className="bw-wide-label">{t("shopSync.add")}</span>
                    <span className="bw-mobile-articles">{t("shopSync.addShort")}</span>
                  </>
                )}
              </s-button>
            )}
          </div>
          {!inspectingStore && !feeds.length && <s-text color="subdued">{t("noSources")}</s-text>}
          {!inspectingStore && !!feeds.length && (
            <s-search-field
              label={t("shopSync.publicationSearch")}
              labelAccessibilityVisibility="exclusive"
              placeholder={t("shopSync.publicationSearch")}
              value={filter}
              onInput={(e) => setFilter(e.currentTarget.value)}
            />
          )}
          {!inspectingStore && !!feeds.length && !visible.length && (
            <s-text color="subdued">{t("shopSync.noMatches")}</s-text>
          )}
          <div className="bw-publications">
            {!inspectingStore && !!visible.length && (
              <div className="bw-feed-row bw-publication-head">
                <span>{t("shopSync.publicationName")}</span>
                <span>{t("articles")}</span>
                <span>{t("shopSync.lastCheck")}</span>
              </div>
            )}
            {(inspectingStore ? [inspectingStore] : visible).map((s) => {
              const opened = inspection?.id === s.id ? inspection : undefined
              const stats = opened?.page.stats ?? s.archive?.stats
              const running = jobs.some((j) => j.target === s.id && activeJob(j))
              let status: string = running ? "working" : s.cadence
              if (s.kind === "feed" ? s.paused || !settings.sync : !enabled) {
                status = "paused"
              }
              if (s.unavailable) {
                status = "failed"
              }
              const synced = s.completed ? time(s.completed) : t("shopSync.never")
              return (
                <div key={s.id} className="bw-publication-entry">
                  {s.kind === "feed" && (
                    <button
                      type="button"
                      className="bw-feed-row"
                      aria-expanded={openedId === s.id}
                      aria-label={t(openedId === s.id ? "shopSync.hide" : "shopSync.expand", {
                        name: new URL(s.url).hostname
                      })}
                      onClick={() => expand(openedId === s.id ? "" : s.id)}
                    >
                      <span>
                        <strong>{new URL(s.url).hostname}</strong>
                        <small>{new URL(s.url).pathname}</small>
                      </span>
                      <span>
                        <span className="bw-wide-label">{s.count.toLocaleString()}</span>
                        <span className="bw-mobile-articles">
                          {t(s.count === 1 ? "shopSync.oneArticle" : "shopSync.articleCount", {
                            count: s.count.toLocaleString()
                          })}
                        </span>
                      </span>
                      <span>{running || s.paused || s.unavailable || !settings.sync ? t(status) : synced}</span>
                      <s-icon type={openedId === s.id ? "chevron-down" : "chevron-right"} tone="neutral" />
                    </button>
                  )}
                  {(s.kind !== "feed" || openedId === s.id) && (
                    <div className="bw-publication-details">
                      <div className="bw-foot">
                        <strong>{s.url ? new URL(s.url).hostname : t(s.kind)}</strong>
                        <s-badge>{t(status)}</s-badge>
                      </div>
                      <div>
                        {s.count} {t(s.count === 1 ? "document" : "documents")} / {s.bytes.toLocaleString()}{" "}
                        {t("bytes")} / {s.skipped} {t("skipped")}
                      </div>
                      <s-text color="subdued">
                        {t("lastSync")} {time(s.completed)} ({settings.zone})
                      </s-text>
                      {stats && (
                        <div className="bw-actions">
                          <s-badge tone="success">
                            {stats.ready} {t("ingestion.ready")}
                          </s-badge>
                          <s-badge>
                            {stats.queued} {t("ingestion.queued")}
                          </s-badge>
                          {!!stats.review && (
                            <s-badge tone="warning">
                              {stats.review} {t(stats.review === 1 ? "ingestion.reviewOne" : "ingestion.review")}
                            </s-badge>
                          )}
                          {!!stats.failed && (
                            <s-badge tone="critical">
                              {stats.failed} {t("ingestion.failed")}
                            </s-badge>
                          )}
                        </div>
                      )}
                      <Accordion label={t("details")} context={s.url || t(s.kind)}>
                        {s.url && <div>{s.url}</div>}
                        {s.archive && s.kind === "feed" && (
                          <div>
                            {t("ingestion.prefix")} {s.archive.prefix}
                          </div>
                        )}
                        {stats && (
                          <>
                            <div>
                              {stats.discovered} {t(stats.discovered === 1 ? "ingestion.foundOne" : "ingestion.found")}{" "}
                              / {stats.maps} {t(stats.maps === 1 ? "ingestion.map" : "ingestion.maps")}
                            </div>
                            <div>
                              {stats.cached + stats.indexed}{" "}
                              {t(stats.cached + stats.indexed === 1 ? "ingestion.embeddedOne" : "ingestion.embedded")}
                            </div>
                            <div>
                              {t("ingestion.cost")} USD {stats.cost.toFixed(5)}
                            </div>
                          </>
                        )}
                        {(["attempted", "fetched", "changed"] as const).map((k) => (
                          <div key={k}>
                            {t(k)} {time(s[k])}
                          </div>
                        ))}
                      </Accordion>
                      {f.owner && (
                        <div className="bw-actions">
                          {s.archive && (
                            <s-button
                              icon="search"
                              accessibilityLabel={
                                t(opened ? "ingestion.close" : "ingestion.inspect") + ", " + (s.url || t(s.kind))
                              }
                              disabled={busy}
                              onClick={() => (opened ? inspect(undefined) : loadPage(s.id))}
                            >
                              {t(opened ? "ingestion.close" : "ingestion.inspect")}
                            </s-button>
                          )}
                          {s.kind === "feed" && (
                            <>
                              <s-button
                                disabled={busy || running || s.paused || !settings.sync}
                                onClick={() => call({ action: "refresh", id: s.id })}
                              >
                                {t("shopSync.feedRefresh")}
                              </s-button>
                              <s-button onClick={() => call({ action: "pause", id: s.id })}>
                                {t(s.paused ? "resume" : "pause")}
                              </s-button>
                              {confirm === s.id ? (
                                <>
                                  <s-button tone="critical" onClick={() => call({ action: "disconnect", id: s.id })}>
                                    {t("confirmDisconnect")}
                                  </s-button>
                                  <s-button onClick={() => ask("")}>{t("cancel")}</s-button>
                                </>
                              ) : (
                                <s-button variant="tertiary" onClick={() => ask(s.id)}>
                                  {t("disconnect")}
                                </s-button>
                              )}
                            </>
                          )}
                        </div>
                      )}
                      {f.owner && opened && (
                        <s-box background="subdued" borderRadius="base" padding="base">
                          <div className="bw-list">
                            <div className="bw-foot">
                              <s-heading>{t("ingestion.contents")}</s-heading>
                              <s-button
                                icon="refresh"
                                disabled={busy}
                                onClick={() => loadPage(s.id, opened.filter, opened.after)}
                              >
                                {t("reload")}
                              </s-button>
                            </div>
                            <s-select
                              label={t("ingestion.filter")}
                              value={opened.filter}
                              onChange={(e) => loadPage(s.id, e.currentTarget.value)}
                            >
                              {["", "ready", "review", "skipped", "failed", "fetch", "clean", "embed"].map((k) => (
                                <s-option key={k} value={k}>
                                  {t("ingestion.states." + (k || "all"))}
                                </s-option>
                              ))}
                            </s-select>
                            {!opened.page.items.length && <s-text color="subdued">{t("ingestion.empty")}</s-text>}
                            {opened.page.items.map((item) => (
                              <div className="bw-line" key={item.id}>
                                <div className="bw-foot">
                                  <strong>{item.title}</strong>
                                  <s-badge>{t("ingestion.states." + item.state)}</s-badge>
                                </div>
                                <s-link href={item.url} target="_blank">
                                  {item.url}
                                </s-link>
                                {item.reason && (
                                  <s-text color="subdued">{t("ingestion.reasons." + item.reason)}</s-text>
                                )}
                                {item.model && <s-text color="subdued">{item.model}</s-text>}
                                {opened.sample === item.id && opened.page.sample ? (
                                  <div className="bw-list">
                                    <s-heading>{t("ingestion.original")}</s-heading>
                                    <div style={{ maxHeight: "11rem", overflow: "auto", whiteSpace: "pre-line" }}>
                                      {opened.page.sample.raw || t("ingestion.unavailable")}
                                    </div>
                                    <s-heading>{t("ingestion.cleaned")}</s-heading>
                                    <div style={{ maxHeight: "11rem", overflow: "auto", whiteSpace: "pre-line" }}>
                                      {opened.page.sample.clean || t("ingestion.unavailable")}
                                    </div>
                                    <s-button onClick={() => inspect({ ...opened, sample: "" })}>
                                      {t("ingestion.hide")}
                                    </s-button>
                                  </div>
                                ) : (
                                  ["ready", "review"].includes(item.state) && (
                                    <s-button
                                      disabled={busy}
                                      accessibilityLabel={t("ingestion.compare") + ", " + item.title}
                                      onClick={() => loadPage(s.id, opened.filter, opened.after, item.id)}
                                    >
                                      {t("ingestion.compare")}
                                    </s-button>
                                  )
                                )}
                              </div>
                            ))}
                            <div className="bw-actions">
                              {opened.after && (
                                <s-button disabled={busy} onClick={() => loadPage(s.id, opened.filter)}>
                                  {t("ingestion.first")}
                                </s-button>
                              )}
                              {opened.page.next && (
                                <s-button
                                  disabled={busy}
                                  onClick={() => loadPage(s.id, opened.filter, opened.page.next)}
                                >
                                  {t("ingestion.next")}
                                </s-button>
                              )}
                            </div>
                          </div>
                        </s-box>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      </s-section>
      {f.owner && (
        <div className="bw-side">
          <ShopifySync
            tools={tools}
            inspect={archiveSource && !inspectingStore ? () => void loadPage(archiveSource.id) : undefined}
          />
          {adding && settings.sync && f.feeds && (
            <s-section>
              <div className="bw-list">
                <s-heading>{t("feed")}</s-heading>
                {f.archive && (
                  <s-select
                    label={t("ingestion.scope")}
                    value={archive ? "full" : "recent"}
                    onChange={(e) => {
                      setArchive(e.currentTarget.value === "full")
                      consent(false)
                    }}
                  >
                    <s-option value="full">{t("ingestion.full")}</s-option>
                    <s-option value="recent">{t("ingestion.recent")}</s-option>
                  </s-select>
                )}
                <s-text-field
                  label={t(archive ? "ingestion.seed" : "feedUrl")}
                  value={url}
                  onInput={(e) => {
                    setUrl(e.currentTarget.value)
                    consent(false)
                  }}
                />
                <s-select label={t("cadence")} value={cadence} onChange={(e) => setCadence(e.currentTarget.value)}>
                  {["weekly", "daily"].map((k) => (
                    <s-option key={k} value={k}>
                      {t(k)}
                    </s-option>
                  ))}
                </s-select>
                {archive ? (
                  <>
                    <s-text-field
                      label={t("ingestion.prefix")}
                      details={t("ingestion.help")}
                      value={prefix}
                      onInput={(e) => {
                        setPrefix(e.currentTarget.value)
                        consent(false)
                      }}
                    />
                    {f.ai && settings.automation && (
                      <s-checkbox
                        label={t("ingestion.ai")}
                        checked={cleanup}
                        onChange={(e) => {
                          setCleanup(e.currentTarget.checked)
                          consent(false)
                        }}
                      />
                    )}
                    <s-text color="subdued">
                      {t(f.ai && settings.automation ? "ingestion.consent" : "ingestion.disabled")}
                    </s-text>
                  </>
                ) : (
                  <s-number-field
                    label={t("limit")}
                    min={1}
                    max={50}
                    value={limit}
                    onInput={(e) => setLimit(e.currentTarget.value)}
                  />
                )}
                <s-text-field
                  label={t(archive ? "ingestion.exclude" : "exclude")}
                  value={exclude}
                  onInput={(e) => setExclude(e.currentTarget.value)}
                />
                <s-button
                  disabled={!url || busy}
                  onClick={async () => {
                    const res = await call({ action: "preview", ...form })
                    if (res?.results) {
                      show({ key, items: res.results })
                    }
                  }}
                >
                  {t(archive ? "ingestion.preview" : "previewFeed")}
                </s-button>
                {preview?.key === key && (
                  <>
                    {archive && <s-text color="subdued">{t("ingestion.previewHint")}</s-text>}
                    {preview.items.map((item) =>
                      archive ? (
                        <s-link key={item.id} href={item.url} target="_blank">
                          {item.title}
                        </s-link>
                      ) : (
                        <Accordion key={item.id} label={item.title}>
                          {item.excerpt}
                        </Accordion>
                      )
                    )}
                    <s-checkbox
                      label={t("rights")}
                      checked={rights}
                      onChange={(e) => consent(e.currentTarget.checked)}
                    />
                    <s-button
                      variant="primary"
                      disabled={busy || !rights}
                      onClick={async () => {
                        if (await call({ action: "connect", ...form, rights })) {
                          show(undefined)
                          add(false)
                          setUrl("")
                          consent(false)
                        }
                      }}
                    >
                      {t("connectFeed")}
                    </s-button>
                  </>
                )}
              </div>
            </s-section>
          )}
        </div>
      )}
    </div>
  )
}
