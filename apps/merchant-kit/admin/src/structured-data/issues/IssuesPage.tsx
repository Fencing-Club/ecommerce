// The Issues page, under Structured data: what the daily checks of the store's pages found, by severity, with counts
// over time, the fixes, and alerts. The app's Worker runs the checks and keeps their results. See
// docs/structured-data-issues-page.md.

import type { ComponentChildren } from "preact"
import "../structuredData.css"
import { useEffect, useRef, useState } from "preact/hooks"
import { daysToReadAll, pagesPerCheck } from "../../../../shared/checkPlan"
import type { Issue } from "../../../../shared/issueReport"
import {
  type ChartRange,
  chartRanges,
  type CheckState,
  emailReportsSection,
  isCheckFailure,
  type FindingCode,
  isReportFrequency,
  type ReportFrequency,
  reportFrequencies,
  type IssuesView
} from "../../../../shared/issuesApi"
import { pageKinds } from "../../../../shared/pageMarkup"
import type { SearchConsoleView } from "../../../../shared/searchConsole"
import type { Translate } from "../../../../shared/translate"
import type { AdminApi } from "../../adminApi"
import { Accordion } from "../Accordion"
import { embedEditorLink } from "../structuredDataApi"
import { GoogleSection } from "./GoogleSection"
import { AlertEmailDialog, CodeDialog, HowChecksWorkDialog, issueDialogIds } from "./IssueDialogs"
import { IssueGroups, type ListContext } from "./IssueList"
import {
  connectSearchConsole,
  disconnectSearchConsole,
  fetchFindingCode,
  fetchIssues,
  fetchStore,
  ignoreIssue,
  IssuesRequestError,
  saveAlertSettings,
  saveStorePassword,
  removeStorePassword,
  startCheck,
  stopIgnoring
} from "./issuesApi"
import { issueTitle, whenPhrase } from "./issueWords"
import { ResultsChart, ResultsLegend, ResultsTable } from "./ResultsChart"

/** How often the page asks how a running check is going. */
const pollInterval = 4000

/** While Google's sign-in is open in its own window, the page looks for the result this often, for this long. */
const signInPoll = 3000
const signInWait = 5 * 60 * 1000

const pageTypes = ["all", "home", "product", "collection", "page", "article"] as const
type PageType = (typeof pageTypes)[number]

/** The chart appears once there are two days to compare. */
const chartDays = 2

/** A message with placeholders filled by elements, such as links in a sentence. */
function withParts(text: string, parts: Record<string, ComponentChildren>) {
  return text.split(/\{\{\s*(\w+)\s*\}\}/).map((piece, index) => (index % 2 === 1 ? parts[piece] : piece))
}

/** Open issues on the chosen kind of page, each with only its pages of that kind. */
export function issuesOfType(issues: readonly Issue[], type: PageType): Issue[] {
  if (type === "all") {
    return [...issues]
  }
  return issues.flatMap((issue) => {
    const pages = issue.pages.filter((page) => page.kind === type)
    return pages.length > 0 ? [{ ...issue, pages }] : []
  })
}

/** The toast for a check that just ended: new errors first, then fixes. */
function endedToast(t: Translate, ended: NonNullable<IssuesView["lastEnded"]>) {
  if (isCheckFailure(ended.status)) {
    return { message: t(`banners.failed.${ended.status}`), isError: true }
  }
  if (ended.status !== "finished") {
    return null
  }
  const { newErrors, fixed } = ended.changes
  if (newErrors > 0) {
    return { message: t("toasts.newErrors", { count: newErrors }), isError: false }
  }
  if (fixed > 0) {
    return { message: t("toasts.fixed", { count: fixed }), isError: false }
  }
  return { message: t("toasts.noChanges"), isError: false }
}

/** The page's words, under structuredData.issues. */
const translator =
  (api: Pick<AdminApi, "i18n">): Translate =>
  (name, options) =>
    api.i18n.translate(`structuredData.issues.${name}`, options)

export function IssuesPage({ api }: { api: AdminApi }) {
  const t = translator(api)
  const [view, setView] = useState<IssuesView>()
  /** When the page last read the results, the "now" that today and yesterday are said against. */
  const [loadedAt, setLoadedAt] = useState(0)
  const [loadFailed, setLoadFailed] = useState<"loadFailed" | "denied" | "session">()
  /** Each read of the results. A silent one, after a change or while a check runs, skips the loading bar. */
  const [read, setRead] = useState<{ count: number; silent: boolean; retrying?: boolean }>({ count: 0, silent: false })
  const [store, setStore] = useState<{ email: string; currency: string }>()
  const [range, setRange] = useState<ChartRange>(30)
  const [table, setTable] = useState(false)
  const [pageType, setPageType] = useState<PageType>("all")
  const [history, setHistory] = useState(false)
  const [severity, setSeverity] = useState("all")
  const [stale, setStale] = useState(false)
  const [confirm, setConfirm] = useState<{ heading: string; body: string; action: string; apply: () => void }>()
  const confirmation = useRef<HTMLElementTagNameMap["s-modal"]>(null)
  const codeRequestRef = useRef(0)
  const [groups, setGroups] = useState({ fixed: false, ignored: false })
  const [codeIssue, setCodeIssue] = useState<Issue>()
  const [code, setCode] = useState<FindingCode | "loading" | "failed">()
  const [starting, setStarting] = useState(false)
  /** The running check the page last saw, so it can say what the check changed once it ends. */
  const watchedRef = useRef<number | null>(null)
  /** While Google's sign-in is open: the Search Console state before it, which the page looks for a change from. */
  const signInRef = useRef<SearchConsoleView["status"] | null>(null)
  const [signingIn, setSigningIn] = useState(false)
  const [updatingAlerts, setUpdatingAlerts] = useState(false)
  const reportHeading = useRef<HTMLHeadingElement>(null)
  // An email link can only select an open finding already returned by this shop's authorized report.
  const [emailTarget, setEmailTarget] = useState(() => {
    const params = new URLSearchParams(location.search)
    if (params.get("section") === emailReportsSection) {
      return emailReportsSection
    }
    const id = Number(params.get("finding"))
    return Number.isSafeInteger(id) && id > 0 ? id : undefined
  })
  useEffect(() => {
    if (!view || !emailTarget) {
      return
    }
    const frame = requestAnimationFrame(() => {
      const heading = reportHeading.current
      setEmailTarget(undefined)
      if (heading) {
        heading.focus({ preventScroll: true })
        heading.scrollIntoView({ block: "center" })
      } else if (typeof emailTarget === "number") {
        api.toast.show(translator(api)("alerts.noLongerOpen"))
      }
    })
    return () => cancelAnimationFrame(frame)
  }, [api, view, emailTarget])
  const readingRef = useRef(false)
  const openingRef = useRef(false)

  useEffect(() => {
    let current = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const { silent } = read
    if (!silent) {
      api.loading(true)
    }
    readingRef.current = true
    fetchIssues(api, range)
      .then(
        (found) => {
          if (!current) {
            return
          }
          setView(found)
          setStale(false)
          setLoadedAt(Date.now())
          setLoadFailed(undefined)
          const watched = watchedRef.current
          if (watched !== null && found.running?.id !== watched && found.lastEnded?.id === watched) {
            const toast = endedToast(translator(api), found.lastEnded)
            if (toast) {
              api.toast.show(toast.message, { isError: toast.isError })
            }
          }
          watchedRef.current = found.running?.id ?? null
          if (signInRef.current !== null && found.searchConsole.status !== signInRef.current) {
            signInRef.current = null
            setSigningIn(false)
          }
        },
        (error: unknown) => {
          if (
            current &&
            error instanceof IssuesRequestError &&
            (error.status === 403 || error.status === 401 || error.problem === "authorization")
          ) {
            watchedRef.current = null
            signInRef.current = null
            codeRequestRef.current++
            setCode(undefined)
            setCodeIssue(undefined)
            setConfirm(undefined)
            setSigningIn(false)
            setView(undefined)
            // On resume App Bridge may need a new token. Only retry the read, never the preceding action.
            if (error.status === 401 && !read.retrying) {
              setLoadFailed(undefined)
              setRead({ count: read.count + 1, silent: false, retrying: true })
            } else {
              setLoadFailed(error.status === 403 && error.problem === "permission" ? "denied" : "session")
            }
            return
          }
          if (current && silent) {
            setStale(true)
          }
          if (current && !silent) {
            setLoadFailed("loadFailed")
          }
        }
      )
      .finally(() => {
        if (current) {
          readingRef.current = false
        }
        if (current && (watchedRef.current !== null || signInRef.current !== null)) {
          timer = setTimeout(
            () => setRead((last) => ({ count: last.count + 1, silent: true })),
            signInRef.current ? signInPoll : pollInterval
          )
        }
        if (!silent) {
          api.loading(false)
        }
      })
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [api, range, read])

  useEffect(() => {
    void fetchStore(api.query).then(setStore, () => undefined)
  }, [api])

  // Share the check's read loop so slow responses can finish. Returning from Search Console also refreshes a missing property.
  const missingProperty = view?.searchConsole.status === "missing"
  useEffect(() => {
    if (!signingIn) {
      return
    }
    const timer = setTimeout(() => {
      signInRef.current = null
      setSigningIn(false)
      api.toast.show(translator(api)("google.timeout"), { isError: true })
    }, signInWait)
    return () => clearTimeout(timer)
  }, [api, signingIn])

  useEffect(() => {
    if (!signingIn && !missingProperty) {
      return
    }
    const onVisible = () => {
      if (document.visibilityState === "visible" && !readingRef.current) {
        setRead((last) => ({ count: last.count + 1, silent: true }))
      }
    }
    document.addEventListener("visibilitychange", onVisible)
    return () => document.removeEventListener("visibilitychange", onVisible)
  }, [signingIn, missingProperty])

  /** Runs a change, then reads the results again; a refused change shows its reason as a toast. */
  const change = async (run: () => Promise<unknown>, done?: string) => {
    try {
      await run()
      if (done) {
        api.toast.show(done)
      }
    } catch (error) {
      const running = error instanceof IssuesRequestError && error.problem === "running"
      const owner = error instanceof IssuesRequestError && error.problem === "owner"
      const message = running ? "toasts.running" : "toasts.actionFailed"
      api.toast.show(t(owner ? "owner" : message), {
        isError: !running
      })
    }
    setRead((last) => ({ count: last.count + 1, silent: true }))
  }

  /** Opens Google's sign-in in a new window, which can't load in the admin's frame. */
  const connectGoogle = async (from: SearchConsoleView["status"]) => {
    if (openingRef.current || signInRef.current !== null) {
      return
    }
    openingRef.current = true
    const login = window.open("about:blank", "_blank")
    try {
      if (!login) {
        api.toast.show(t("google.blocked"), { isError: true })
        return
      }
      login.opener = null
      const { url } = await connectSearchConsole(api)
      login.location.replace(url)
      signInRef.current = from
      setSigningIn(true)
      if (!readingRef.current) {
        setRead((last) => ({ count: last.count + 1, silent: true }))
      }
    } catch (error) {
      login?.close()
      api.toast.show(
        t(error instanceof IssuesRequestError && error.problem === "owner" ? "owner" : "toasts.actionFailed"),
        { isError: true }
      )
      if (error instanceof IssuesRequestError && error.status === 403) {
        setRead((last) => ({ count: last.count + 1, silent: true }))
      }
    } finally {
      openingRef.current = false
    }
  }

  const check = (pageIds?: readonly number[]) => {
    setStarting(true)
    void change(async () => {
      const started: CheckState = await startCheck(api, pageIds)
      watchedRef.current = started.id
    }).finally(() => setStarting(false))
  }

  if (loadFailed) {
    return (
      <s-page inlineSize="large">
        <div className="sd-page">
          <div className="sd-title">
            <s-button variant="tertiary" href="/structured-data" accessibilityLabel={t("back")} icon="arrow-left" />
            <h1>{t("heading")}</h1>
          </div>
          <s-banner tone="critical" heading={t(loadFailed + ".heading")}>
            {t(loadFailed + ".body")}
            <s-button
              slot="secondary-actions"
              onClick={() => setRead((last) => ({ count: last.count + 1, silent: false }))}
            >
              {api.i18n.translate("tryAgain")}
            </s-button>
          </s-banner>
        </div>
      </s-page>
    )
  }
  if (!view) {
    return (
      <s-page inlineSize="large">
        <div className="sd-page">
          <div className="sd-title">
            <s-button variant="tertiary" href="/structured-data" accessibilityLabel={t("back")} icon="arrow-left" />
            <h1>{t("heading")}</h1>
          </div>
          <section className="sd-card">
            <s-stack direction="inline" gap="base">
              <s-spinner accessibilityLabel={t("loading")} />
              <s-text>{t("loading")}</s-text>
            </s-stack>
          </section>
        </div>
      </s-page>
    )
  }

  const updateReport = (control: HTMLElement, patch: { alerts: boolean } | { frequency: ReportFrequency }) => {
    const previous = view.settings
    if (!previous.canManage || updatingAlerts) {
      return
    }
    const hadFocus = document.activeElement === control
    setUpdatingAlerts(true)
    setView({ ...view, settings: { ...previous, ...patch } })
    void change(async () => {
      try {
        await saveAlertSettings(api, patch)
      } catch (error) {
        setView(
          (current) =>
            current && {
              ...current,
              settings: {
                ...current.settings,
                alerts: previous.alerts,
                frequency: previous.frequency
              }
            }
        )
        throw error
      } finally {
        setUpdatingAlerts(false)
        // Disabling a control can drop focus. Respect a move to another control.
        if (hadFocus) {
          requestAnimationFrame(() => {
            if (document.activeElement === document.body && control.isConnected && !control.hasAttribute("disabled")) {
              control.focus()
            }
          })
        }
      }
    })
  }

  const recipient = view.settings.email ?? store?.email
  const now = loadedAt
  const { timeZone } = view
  const when = (time: number) => whenPhrase(t, api.i18n, time, now, timeZone)
  const embedLink = embedEditorLink(api.appId)
  const hasResults = view.summary.checked > 0
  const behindPassword = view.latest?.status === "password" && !view.running
  const firstCheck = Boolean(view.running) && !hasResults
  const resumesAt = view.running?.resumesAt ?? null
  // A check Shopify asked to slow down says when it reads again, in the shop's time.
  const waitingUntil =
    resumesAt !== null && resumesAt > now
      ? api.i18n.formatDate(new Date(resumesAt), { timeZone, hour: "numeric", minute: "2-digit" })
      : null
  const running = Boolean(view.running) || starting
  const issues = issuesOfType(view.issues, pageType)
    .filter((issue) => severity === "all" || issue.severity === severity)
    .sort((a, b) =>
      a.severity === b.severity
        ? b.pages.length - a.pages.length
        : Number(a.severity !== "error") - Number(b.severity !== "error")
    )
  const ask = (heading: string, body: string, action: string, apply: () => void) => {
    setConfirm({ heading, body, action, apply })
    confirmation.current?.showOverlay()
  }
  const context: ListContext = {
    target: typeof emailTarget === "number" ? { findingId: emailTarget, heading: reportHeading } : undefined,
    t,
    i18n: api.i18n,
    now,
    timeZone,
    origin: view.origin,
    themeId: view.embed?.themeId ?? null,
    currency: store?.currency ?? null,
    checkedByKind: new Map(pageKinds.map((kind) => [kind, view.pagesByKind[kind] ?? 0])),
    running,
    protectedStore: view.protectedStore,
    google:
      view.searchConsole.status === "connected"
        ? {
            siteUrl: view.searchConsole.siteUrl,
            inspectionLinks: view.searchConsole.inspectionLinks,
            results: new Map(view.searchConsole.findings.map(({ findingId, result }) => [findingId, result]))
          }
        : null,
    onCheck: (pageIds) => check(pageIds),
    onIgnore: (issue, pageIds) =>
      ask(
        t("ignoreHeading", { title: issueTitle(t, api.i18n, issue) }),
        pageIds ? t("ignoreScope", { count: pageIds.length }) : t("ignoreEverywhere"),
        t("actions.ignore"),
        () => void change(() => ignoreIssue(api, { rule: issue.rule, key: issue.key, pageIds }), t("toasts.ignored"))
      ),
    onStopIgnoring: (id) => void change(() => stopIgnoring(api, id), t("toasts.stopped")),
    onViewCode: (issue) => {
      const sequence = ++codeRequestRef.current
      setCodeIssue(issue)
      setCode("loading")
      const findingId = issue.pages[0]?.findingId
      if (findingId === undefined) {
        setCode("failed")
        return
      }
      fetchFindingCode(api, findingId).then(
        (data) => {
          if (sequence === codeRequestRef.current) {
            setCode(data)
          }
        },
        () => {
          if (sequence === codeRequestRef.current) {
            setCode("failed")
          }
        }
      )
    }
  }
  const nextTime = api.i18n.formatDate(new Date(view.nextCheckAt), { timeZone, hour: "numeric", minute: "2-digit" })

  return (
    <s-page inlineSize="large">
      <div className="sd-page">
        <header className="sd-header">
          <div className="sd-title">
            <s-button href="/structured-data" variant="tertiary" accessibilityLabel={t("back")} icon="arrow-left" />
            <h1>{t("heading")}</h1>
          </div>
          {!behindPassword ? (
            <s-button variant="primary" disabled={running} loading={starting} onClick={() => check()} icon="refresh">
              {t("checkNow")}
            </s-button>
          ) : null}
        </header>
        {stale ? (
          <s-banner tone="warning" heading={t("stale")}>
            <s-button
              slot="secondary-actions"
              onClick={() => setRead((last) => ({ count: last.count + 1, silent: true }))}
            >
              {api.i18n.translate("tryAgain")}
            </s-button>
          </s-banner>
        ) : null}
        {signingIn ? <s-banner heading={t("google.signingIn")} /> : null}
        <Banners t={t} view={view} embedLink={embedLink} when={when} />
        <div className="sd-columns">
          <div className="sd-column">
            {behindPassword ? (
              <PasswordSection
                t={t}
                wrong={view.latest?.wrongPassword ?? false}
                onSubmit={async (password) => {
                  const started = await saveStorePassword(api, password)
                  watchedRef.current = started.id
                  setView((current) => current && { ...current, running: started })
                  setRead((last) => ({ count: last.count + 1, silent: true }))
                }}
              />
            ) : null}

            {firstCheck && view.running ? (
              <section className="sd-card">
                <CheckProgress t={t} running={view.running} waitingUntil={waitingUntil} />
              </section>
            ) : null}

            {hasResults ? (
              <section className="sd-card">
                <s-stack gap="base">
                  <div className="sd-card-header">
                    <h2>{t("local")}</h2>
                    {view.chart.daysWithResults >= chartDays ? (
                      <s-box>
                        <s-button onClick={() => setHistory(!history)} icon="chart-vertical">
                          {t(history ? "hideHistory" : "showHistory")}
                        </s-button>
                      </s-box>
                    ) : null}
                  </div>
                  <div className="sd-results">
                    <s-text color="subdued">{t("latestResults", { count: view.summary.checked })}</s-text>
                    <Stats t={t} view={view} />
                  </div>
                  <CheckStatus t={t} view={view} when={when} waitingUntil={waitingUntil} />
                  {view.coverage ? (
                    <Accordion label={t("status.coverage")}>
                      <s-stack gap="small-200">
                        <s-text>{t("status.scope", { origin: view.origin ?? t("status.primary") })}</s-text>
                        {!view.coverage.complete ? <s-text>{t("status.partial")}</s-text> : null}
                        <s-text>{t("status.outstanding", { count: view.coverage.outstanding })}</s-text>
                        {view.coverage.oldest ? (
                          <s-text>{t("status.oldest", { when: when(view.coverage.oldest) })}</s-text>
                        ) : null}
                        <s-text>{t("status.skipped", { count: view.coverage.skipped })}</s-text>
                        {view.coverage.templates.map(({ name, count }) => (
                          <s-text key={name}>{t("status.template", { name, count })}</s-text>
                        ))}
                        {view.coverage.unknown ? (
                          <s-text>{t("status.unknownTemplate", { count: view.coverage.unknown })}</s-text>
                        ) : null}
                      </s-stack>
                    </Accordion>
                  ) : null}
                  {history && view.chart.daysWithResults >= chartDays ? (
                    <>
                      <s-divider />
                      <s-stack direction="inline" justifyContent="space-between" alignItems="center" gap="base">
                        <s-stack direction="inline" gap="base" alignItems="center">
                          <s-heading>{t("chart.heading")}</s-heading>
                          <ResultsLegend t={t} />
                        </s-stack>
                        <s-stack direction="inline" gap="small-200" alignItems="center">
                          <s-box inlineSize="148px">
                            <s-select
                              label={t("chart.range")}
                              labelAccessibilityVisibility="exclusive"
                              value={String(range)}
                              onChange={(event) => {
                                const chosen = chartRanges.find((days) => String(days) === event.currentTarget.value)
                                if (chosen) {
                                  setRange(chosen)
                                }
                              }}
                            >
                              {chartRanges.map((days) => (
                                <s-option key={days} value={String(days)}>
                                  {t(`chart.ranges.${days}`)}
                                </s-option>
                              ))}
                            </s-select>
                          </s-box>
                          <s-press-button
                            accessibilityLabel={t("chart.showTable")}
                            pressed={table}
                            onClick={() => setTable(!table)}
                            icon="data-table"
                          />
                        </s-stack>
                      </s-stack>
                      {table ? (
                        <ResultsTable t={t} i18n={api.i18n} days={view.chart.days} />
                      ) : (
                        <ResultsChart
                          t={t}
                          i18n={api.i18n}
                          days={view.chart.days}
                          publishes={view.chart.publishes}
                          timeZone={timeZone}
                          rangeLabel={t(`chart.ranges.${range}`)}
                        />
                      )}
                    </>
                  ) : null}
                </s-stack>
              </section>
            ) : null}

            {hasResults ? (
              <section className="sd-card">
                <s-stack gap="base">
                  <s-stack direction="inline" justifyContent="space-between" alignItems="center" gap="base">
                    <h2>{t("list.heading")}</h2>
                    <s-stack direction="inline" gap="small-200">
                      <s-box inlineSize="138px">
                        <s-select
                          label={t("list.pageType")}
                          labelAccessibilityVisibility="exclusive"
                          value={pageType}
                          onChange={(event) => {
                            setPageType(pageTypes.find((type) => type === event.currentTarget.value) ?? "all")
                          }}
                        >
                          {pageTypes.map((type) => (
                            <s-option key={type} value={type}>
                              {t(`list.pageTypes.${type}`)}
                            </s-option>
                          ))}
                        </s-select>
                      </s-box>
                      <s-box inlineSize="144px">
                        <s-select
                          label={t("severity")}
                          labelAccessibilityVisibility="exclusive"
                          value={severity}
                          onChange={(event) => setSeverity(event.currentTarget.value)}
                        >
                          <s-option value="all">{t("allSeverities")}</s-option>
                          <s-option value="error">{t("list.errors")}</s-option>
                          <s-option value="warning">{t("list.warnings")}</s-option>
                          <s-option value="info">{t("list.info")}</s-option>
                        </s-select>
                      </s-box>
                    </s-stack>
                  </s-stack>
                  {view.issues.length === 0 ? (
                    <NoIssues
                      t={t}
                      view={view}
                      when={when}
                      onOpen={(group) => setGroups({ ...groups, [group]: true })}
                    />
                  ) : null}
                  {view.issues.length > 0 && issues.length === 0 ? (
                    <s-stack direction="inline" alignItems="center" gap="base">
                      <s-text color="subdued">{t("list.noneOfType")}</s-text>
                      <s-button
                        onClick={() => {
                          setPageType("all")
                          setSeverity("all")
                        }}
                      >
                        {t("clear")}
                      </s-button>
                    </s-stack>
                  ) : null}
                  <IssueGroups
                    key={pageType + severity}
                    context={context}
                    issues={issues}
                    fixed={view.fixed}
                    ignored={view.ignored}
                    open={groups}
                    onToggleGroup={(group) => setGroups({ ...groups, [group]: !groups[group] })}
                  />
                </s-stack>
              </section>
            ) : null}

            <s-paragraph color="subdued">
              {withParts(t("footer.text"), {
                how: (
                  <s-link key="how" commandFor={issueDialogIds.how} command="--show">
                    {t("footer.how")}
                  </s-link>
                ),
                test: (
                  <s-link key="test" href="https://search.google.com/test/rich-results" target="_blank">
                    {t("footer.test")}
                  </s-link>
                )
              })}
            </s-paragraph>
          </div>
          <aside className="sd-column">
            <GoogleSection
              canManage={view.settings.canManage}
              connecting={signingIn}
              t={t}
              i18n={api.i18n}
              now={now}
              timeZone={timeZone}
              view={view.searchConsole}
              onConnect={() => void connectGoogle(view.searchConsole.status)}
              onDisconnect={() =>
                ask(
                  t("google.confirm"),
                  t("google.consequence"),
                  t("google.disconnect"),
                  () => void change(() => disconnectSearchConsole(api), t("google.disconnected"))
                )
              }
            />
            <section className="sd-card" aria-labelledby={emailReportsSection}>
              <s-stack gap="base">
                <h2
                  id={emailReportsSection}
                  ref={emailTarget === emailReportsSection ? reportHeading : undefined}
                  tabIndex={-1}
                >
                  {t("alerts.heading")}
                </h2>
                <s-checkbox
                  label={t("alerts.label")}
                  checked={view.settings.alerts}
                  disabled={updatingAlerts || !view.settings.canManage}
                  onChange={({ currentTarget }) => updateReport(currentTarget, { alerts: currentTarget.checked })}
                />
                <s-select
                  label={t("alerts.frequency")}
                  value={view.settings.frequency}
                  disabled={updatingAlerts || !view.settings.canManage || !view.settings.alerts}
                  onChange={({ currentTarget }) => {
                    const frequency = currentTarget.value
                    if (isReportFrequency(frequency)) {
                      updateReport(currentTarget, { frequency })
                    }
                  }}
                >
                  {reportFrequencies.map((value) => (
                    <s-option key={value} value={value}>
                      {t("alerts." + value)}
                    </s-option>
                  ))}
                </s-select>
                {view.settings.canManage ? (
                  <s-stack gap="small-200">
                    <s-text color="subdued">
                      {recipient ? t("alerts.help", { email: recipient }) : t("alerts.storeEmail")}
                    </s-text>
                    <s-link commandFor={issueDialogIds.email} command="--show">
                      {t("alerts.change")}
                    </s-link>
                  </s-stack>
                ) : (
                  <s-text color="subdued">{t("alerts.owner")}</s-text>
                )}
                {view.settings.sender && view.settings.alerts ? (
                  <s-text color="subdued">{t("alerts." + view.settings.sender)}</s-text>
                ) : null}
              </s-stack>
            </section>
            {view.settings.hasPassword ? (
              <section className="sd-card">
                <s-stack gap="base">
                  <h2>{t("password.label")}</h2>
                  <s-text>{t("password.saved")}</s-text>
                  <div className="sd-password-action">
                    <s-button
                      inlineSize="fill"
                      tone="critical"
                      onClick={() =>
                        ask(
                          t("password.removeHeading"),
                          t("password.removeBody"),
                          t("password.remove"),
                          () => void change(() => removeStorePassword(api), t("password.removed"))
                        )
                      }
                    >
                      {t("password.remove")}
                    </s-button>
                  </div>
                </s-stack>
              </section>
            ) : null}
            <section className="sd-card">
              <s-stack gap="base">
                <h2>{t("adds.heading")}</h2>
                <s-stack gap="base">
                  {(
                    [
                      ["store", "store"],
                      ["undo", "returns"],
                      ["delivery", "shipping"],
                      ["calendar-time", "hours"]
                    ] as const
                  ).map(([icon, key]) => (
                    <s-grid key={key} gridTemplateColumns="auto 1fr" gap="small-200" alignItems="center">
                      <span className="sd-result-icon">
                        <s-icon type={icon} tone="neutral" />
                      </span>
                      <s-text>{t(`adds.${key}`)}</s-text>
                    </s-grid>
                  ))}
                  <s-paragraph color="subdued">{t("adds.body")}</s-paragraph>
                  <s-link href="/structured-data">{t("adds.edit")}</s-link>
                </s-stack>
              </s-stack>
            </section>
          </aside>
        </div>
      </div>

      <s-modal ref={confirmation} id="issue-confirm" heading={confirm?.heading ?? ""}>
        <s-paragraph>{confirm?.body}</s-paragraph>
        <s-button slot="secondary-actions" commandFor="issue-confirm" command="--hide">
          {t("cancel")}
        </s-button>
        <s-button
          slot="primary-action"
          tone="critical"
          variant="primary"
          commandFor="issue-confirm"
          command="--hide"
          onClick={() => confirm?.apply()}
        >
          {confirm?.action}
        </s-button>
      </s-modal>
      <CodeDialog
        api={api}
        t={t}
        issue={codeIssue}
        code={code}
        origin={view.origin}
        themeId={view.embed?.themeId ?? null}
      />
      {view.settings.canManage ? (
        <AlertEmailDialog
          t={t}
          email={view.settings.email}
          storeEmail={store?.email ?? ""}
          onSave={async (email) => {
            await saveAlertSettings(api, { email })
            setView((current) => current && { ...current, settings: { ...current.settings, email } })
            setRead((last) => ({ count: last.count + 1, silent: true }))
          }}
        />
      ) : null}
      <HowChecksWorkDialog t={t} time={nextTime} />
    </s-page>
  )
}

function Banners({
  t,
  view,
  embedLink,
  when
}: {
  t: Translate
  view: IssuesView
  embedLink: string
  when(time: number): string
}) {
  const { embed, latest } = view
  return (
    <>
      {embed && !embed.on && embed.wasOn ? (
        <s-banner
          tone="critical"
          heading={
            embed.theme ? t("banners.embedOff.heading", { theme: embed.theme }) : t("banners.embedOff.headingNoTheme")
          }
        >
          {embed.publishedSince ? t("banners.embedOff.body") : t("banners.embedOff.bodyOff")}
          <s-button slot="secondary-actions" href={embedLink}>
            {t("banners.turnOn")}
          </s-button>
        </s-banner>
      ) : null}
      {embed && !embed.on && !embed.wasOn ? (
        <s-banner tone="warning" heading={t("banners.embedNew.heading")}>
          {t("banners.embedNew.body")}
          <s-button slot="secondary-actions" href={embedLink}>
            {t("banners.turnOn")}
          </s-button>
        </s-banner>
      ) : null}
      {latest && isCheckFailure(latest.status) && !view.running ? (
        <s-banner tone="warning" heading={t(`banners.failed.${latest.status}`)}>
          {view.resultsFrom
            ? t("banners.failed.body", {
                when: when(view.nextCheckAt),
                date: when(view.resultsFrom)
              })
            : t("banners.failed.bodyNoResults", { when: when(view.nextCheckAt) })}
        </s-banner>
      ) : null}
    </>
  )
}

function CheckProgress({
  t,
  running,
  waitingUntil
}: {
  t: Translate
  running: CheckState
  /** The time a check Shopify asked to slow down reads again, while it waits. */
  waitingUntil: string | null
}) {
  const { done, planned } = running
  const reading = planned ? t("status.checking", { done, count: planned }) : t("status.preparing")
  const waiting = planned
    ? t("status.waiting", { done, count: planned, time: waitingUntil ?? "" })
    : t("status.preparingWaiting", { time: waitingUntil ?? "" })
  return (
    <s-stack gap="small-200">
      <s-stack direction="inline" gap="small-200" alignItems="center">
        {waitingUntil ? (
          <s-icon type="clock" tone="neutral" />
        ) : (
          <s-spinner size="base" accessibilityLabel={t("status.progress")} />
        )}
        <s-text>{waitingUntil ? waiting : reading}</s-text>
      </s-stack>
      {planned ? <s-progress value={done} max={planned} accessibilityLabel={t("status.progress")} /> : null}
    </s-stack>
  )
}

function CheckStatus({
  t,
  view,
  when,
  waitingUntil
}: {
  t: Translate
  view: IssuesView
  when(time: number): string
  /** The time a check Shopify asked to slow down reads again, while it waits. */
  waitingUntil: string | null
}) {
  const { running, latest, pageCount } = view
  if (running) {
    return <CheckProgress t={t} running={running} waitingUntil={waitingUntil} />
  }
  if (latest?.status !== "finished" || latest.finishedAt === null) {
    return null
  }
  const read = latest.successful ?? latest.done - latest.unreachable
  const finished = when(latest.finishedAt)
  const partial = read < pageCount
  return (
    <s-grid gridTemplateColumns="auto 1fr" gap="small-200" alignItems="start">
      <span className="sd-result-icon">
        <s-icon type="calendar-time" tone="neutral" />
      </span>
      <s-text>
        {partial
          ? t("status.checkedPart", { done: read, count: pageCount, when: finished })
          : t("status.checked", { count: read, when: finished })}
        {latest.planned < pageCount
          ? ` ${t("status.everyDays", { count: daysToReadAll(pageCount, pagesPerCheck) })}`
          : null}
        {latest.unreachable > 0 ? (
          <>
            {" "}
            <s-link interestFor="unreachable-note">{t("status.unreachable", { count: latest.unreachable })}</s-link>
            <s-tooltip id="unreachable-note">{t("status.unreachableNote")}</s-tooltip>
          </>
        ) : null}
      </s-text>
    </s-grid>
  )
}

function Stats({ t, view }: { t: Translate; view: IssuesView }) {
  const { errors, warnings, clean } = view.summary
  const stat = (
    icon: HTMLElementTagNameMap["s-icon"]["type"],
    tone: "critical" | "warning" | "success",
    label: string,
    pages: number,
    help?: string
  ) => (
    <div className="sd-stat">
      <span className="sd-stat-title">
        <span className="sd-result-icon">
          <s-icon type={icon} tone={tone} />
        </span>
        {label}
      </span>
      <span className="sd-count">
        <strong>{pages}</strong> {t("summary.unit", { count: pages })}
      </span>
      <span className="sd-stat-help">{help ?? t("summary.done")}</span>
    </div>
  )
  return (
    <div className="sd-stats">
      {stat(
        "alert-circle",
        "critical",
        t("summary.errors"),
        errors.pages,
        t("summary.toFix", { count: errors.issues })
      )}
      {stat(
        "alert-triangle",
        "warning",
        t("summary.warnings"),
        warnings.pages,
        t("summary.toReview", { count: warnings.issues })
      )}
      {stat("check-circle", "success", t("summary.clean"), clean)}
    </div>
  )
}

function NoIssues({
  t,
  view,
  when,
  onOpen
}: {
  t: Translate
  view: IssuesView
  when(time: number): string
  onOpen(group: "fixed" | "ignored"): void
}) {
  return (
    <s-box padding="large">
      <s-stack gap="small-200" alignItems="center">
        <span className="sd-result-icon">
          <s-icon type="check-circle" tone="success" />
        </span>
        <s-heading>{t("clean.title", { count: view.summary.checked })}</s-heading>
        <s-text color="subdued">{t("clean.next", { when: when(view.nextCheckAt) })}</s-text>
        <s-stack direction="inline" gap="base">
          {view.ignored.length > 0 ? (
            <s-link onClick={() => onOpen("ignored")}>{t("clean.ignored", { count: view.ignored.length })}</s-link>
          ) : null}
          {view.fixed.length > 0 ? (
            <s-link onClick={() => onOpen("fixed")}>{t("clean.fixed", { count: view.fixed.length })}</s-link>
          ) : null}
        </s-stack>
      </s-stack>
    </s-box>
  )
}

function PasswordSection({
  t,
  wrong,
  onSubmit
}: {
  t: Translate
  wrong: boolean
  onSubmit(password: string): Promise<void>
}) {
  const [password, setPassword] = useState("")
  const [error, setError] = useState<string | undefined>(wrong ? t("password.wrong") : undefined)
  const [saving, setSaving] = useState(false)
  const submittingRef = useRef(false)
  const fieldRef = useRef<HTMLElementTagNameMap["s-password-field"]>(null)
  useEffect(() => {
    const field = fieldRef.current
    // The password input lives in a shadow root and does not implicitly submit the outer form.
    function submitOnEnter(event: KeyboardEvent) {
      if (event.key === "Enter" && !event.isComposing && event.composedPath()[0] instanceof HTMLInputElement) {
        event.preventDefault()
        field?.closest("form")?.requestSubmit()
      }
    }
    field?.addEventListener("keydown", submitOnEnter)
    return () => field?.removeEventListener("keydown", submitOnEnter)
  }, [])
  const submit = async () => {
    if (submittingRef.current) {
      return
    }
    if (password.trim() === "") {
      setError(t("password.required"))
      return
    }
    submittingRef.current = true
    setSaving(true)
    setError(undefined)
    try {
      await onSubmit(password)
    } catch (failure) {
      const fallback =
        failure instanceof IssuesRequestError && failure.problem === "permission"
          ? "password.permission"
          : "toasts.actionFailed"
      setError(
        t(failure instanceof IssuesRequestError && failure.problem === "wrong-password" ? "password.wrong" : fallback)
      )
    } finally {
      submittingRef.current = false
      setSaving(false)
    }
  }
  return (
    <section className="sd-card sd-access">
      <div className="sd-lock-heading">
        <span className="sd-lock">
          <s-icon type="lock" />
        </span>
        <h2>{t("password.heading")}</h2>
      </div>
      <s-paragraph color="subdued">{t("password.body")}</s-paragraph>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          void submit()
        }}
      >
        <div className="sd-access-field">
          <s-password-field
            label={t("password.label")}
            value={password}
            autocomplete="off"
            error={error}
            disabled={saving}
            aria-describedby="sd-password-help"
            ref={fieldRef}
            onInput={(event) => {
              setPassword(event.currentTarget.value)
              setError(undefined)
            }}
          />
          <span className="sd-caption" id="sd-password-help">
            {t("password.help")}
          </span>
        </div>
        <div className="sd-access-actions">
          <s-button variant="primary" type="submit" loading={saving}>
            {t("password.start")}
          </s-button>
          <s-link href="shopify://admin/online_store/preferences">{t("password.find")}</s-link>
        </div>
      </form>
    </section>
  )
}
