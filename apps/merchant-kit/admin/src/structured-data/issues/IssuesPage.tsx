// The Issues page, under Structured data: what the daily checks of the store's pages found, by severity, with counts
// over time, the fixes, and alerts. The app's Worker runs the checks and keeps their results. See
// docs/structured-data-issues-page.md.
import type { ComponentChildren } from "preact"
import { useEffect, useRef, useState } from "preact/hooks"
import { daysToReadAll, pagesPerCheck } from "../../../../shared/checkPlan"
import type { Issue } from "../../../../shared/issueReport"
import {
  type ChartRange,
  chartRanges,
  type CheckState,
  type FindingCode,
  type IssuesView
} from "../../../../shared/issuesApi"
import { pageKinds } from "../../../../shared/pageMarkup"
import type { SearchConsoleView } from "../../../../shared/searchConsole"
import type { AdminApi } from "../../adminApi"
import { embedEditorLink } from "../structuredDataApi"
import { GoogleSection } from "./GoogleSection"
import { AlertEmailDialog, CodeDialog, HowChecksWorkDialog, issueDialogIds } from "./IssueDialogs"
import { IssueGroups, type ListContext } from "./IssueList"
import {
  connectSearchConsole,
  disconnectSearchConsole,
  fetchFindingCode,
  fetchIssues,
  fetchStaffName,
  fetchStore,
  ignoreIssue,
  IssuesRequestError,
  saveAlertSettings,
  saveStorePassword,
  startCheck,
  stopIgnoring
} from "./issuesApi"
import { whenPhrase } from "./issueWords"
import { ResultsChart, ResultsLegend, ResultsTable } from "./ResultsChart"

type Translate = (name: string, options?: Record<string, string | number>) => string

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
  if (ended.status === "failed") {
    return { message: t("toasts.failed"), isError: true }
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
  const [loadFailed, setLoadFailed] = useState(false)
  /** Each read of the results. A silent one, after a change or while a check runs, skips the loading bar. */
  const [read, setRead] = useState({ count: 0, silent: false })
  const [store, setStore] = useState<{ email: string; currency: string }>()
  const [staffName, setStaffName] = useState("")
  const [range, setRange] = useState<ChartRange>(30)
  const [table, setTable] = useState(false)
  const [pageType, setPageType] = useState<PageType>("all")
  const [groups, setGroups] = useState({ fixed: false, ignored: false })
  const [codeIssue, setCodeIssue] = useState<Issue>()
  const [code, setCode] = useState<FindingCode | "loading" | "failed">()
  const [starting, setStarting] = useState(false)
  /** The running check the page last saw, so it can say what the check changed once it ends. */
  const watchedRef = useRef<number | null>(null)
  /** While Google's sign-in is open: the Search Console state before it, which the page looks for a change from. */
  const signInRef = useRef<SearchConsoleView["status"] | null>(null)
  const [signingIn, setSigningIn] = useState(false)

  useEffect(() => {
    let current = true
    const { silent } = read
    if (!silent) {
      api.loading(true)
    }
    fetchIssues(api, range)
      .then(
        (found) => {
          if (!current) {
            return
          }
          setView(found)
          setLoadedAt(Date.now())
          setLoadFailed(false)
          const watched = watchedRef.current
          if (watched !== null && found.running?.id !== watched && found.lastEnded?.id === watched) {
            const toast = endedToast(translator(api), found.lastEnded)
            api.toast.show(toast.message, { isError: toast.isError })
          }
          watchedRef.current = found.running?.id ?? null
          if (signInRef.current !== null && found.searchConsole.status !== signInRef.current) {
            signInRef.current = null
            setSigningIn(false)
          }
        },
        () => {
          if (current && !silent) {
            setLoadFailed(true)
          }
        }
      )
      .finally(() => {
        if (!silent) {
          api.loading(false)
        }
      })
    return () => {
      current = false
    }
  }, [api, range, read])

  useEffect(() => {
    void fetchStore(api.query).then(setStore, () => undefined)
    void fetchStaffName(api.query).then(setStaffName)
  }, [api])

  const runningId = view?.running?.id
  useEffect(() => {
    if (runningId === undefined) {
      return
    }
    const timer = setInterval(() => setRead((last) => ({ count: last.count + 1, silent: true })), pollInterval)
    return () => clearInterval(timer)
  }, [runningId])

  // Google's sign-in runs in its own window, which can't tell this page when it's done, so the page looks again every
  // few seconds, and when staff come back to its tab, until the sign-in could no longer finish.
  useEffect(() => {
    if (!signingIn) {
      return
    }
    const until = Date.now() + signInWait
    const reread = () => {
      if (Date.now() > until) {
        signInRef.current = null
        setSigningIn(false)
        return
      }
      setRead((last) => ({ count: last.count + 1, silent: true }))
    }
    const timer = setInterval(reread, signInPoll)
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        reread()
      }
    }
    document.addEventListener("visibilitychange", onVisible)
    return () => {
      clearInterval(timer)
      document.removeEventListener("visibilitychange", onVisible)
    }
  }, [signingIn])

  // While the connected account has no property for the store, staff may be adding it in Search Console's own tab, so the
  // page looks again whenever they come back.
  const googleMissing = view?.searchConsole.status === "missing"
  useEffect(() => {
    if (!googleMissing) {
      return
    }
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        setRead((last) => ({ count: last.count + 1, silent: true }))
      }
    }
    document.addEventListener("visibilitychange", onVisible)
    return () => document.removeEventListener("visibilitychange", onVisible)
  }, [googleMissing])

  /** Runs a change, then reads the results again; a refused change shows its reason as a toast. */
  const change = async (run: () => Promise<unknown>, done?: string) => {
    try {
      await run()
      if (done) {
        api.toast.show(done)
      }
    } catch (error) {
      const running = error instanceof IssuesRequestError && error.problem === "running"
      api.toast.show(t(running ? "toasts.running" : "toasts.actionFailed"), { isError: !running })
    }
    setRead((last) => ({ count: last.count + 1, silent: true }))
  }

  /** Opens Google's sign-in in a new window, which can't load in the admin's frame. */
  const connectGoogle = async (from: SearchConsoleView["status"]) => {
    try {
      const { url } = await connectSearchConsole(api)
      window.open(url, "_blank")
      signInRef.current = from
      setSigningIn(true)
    } catch {
      api.toast.show(t("toasts.actionFailed"), { isError: true })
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
      <s-page heading={t("heading")}>
        <s-link slot="breadcrumb-actions" href="/structured-data">
          {t("back")}
        </s-link>
        <s-banner tone="critical" heading={t("loadFailed.heading")}>
          {t("loadFailed.body")}
          <s-button
            slot="secondary-actions"
            onClick={() => setRead((last) => ({ count: last.count + 1, silent: false }))}
          >
            {api.i18n.translate("tryAgain")}
          </s-button>
        </s-banner>
      </s-page>
    )
  }
  if (!view) {
    return (
      <s-page heading={t("heading")}>
        <s-link slot="breadcrumb-actions" href="/structured-data">
          {t("back")}
        </s-link>
      </s-page>
    )
  }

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
  const context: ListContext = {
    t,
    i18n: api.i18n,
    now,
    timeZone,
    origin: view.origin,
    themeId: view.embed?.themeId ?? null,
    currency: store?.currency ?? null,
    checkedByKind: new Map(pageKinds.map((kind) => [kind, view.pagesByKind[kind] ?? 0])),
    running,
    google:
      view.searchConsole.status === "connected"
        ? {
            siteUrl: view.searchConsole.siteUrl,
            results: new Map(view.searchConsole.findings.map(({ findingId, result }) => [findingId, result]))
          }
        : null,
    onCheck: (pageIds) => check(pageIds),
    onIgnore: (issue, pageIds) =>
      void change(
        () => ignoreIssue(api, { rule: issue.rule, key: issue.key, pageIds, ignoredBy: staffName }),
        t("toasts.ignored")
      ),
    onStopIgnoring: (id) => void change(() => stopIgnoring(api, id), t("toasts.stopped")),
    onViewCode: (issue) => {
      setCodeIssue(issue)
      setCode("loading")
      const findingId = issue.pages[0]?.findingId
      if (findingId === undefined) {
        setCode("failed")
        return
      }
      fetchFindingCode(api, findingId).then(setCode, () => setCode("failed"))
    }
  }
  const nextTime = api.i18n.formatDate(new Date(view.nextCheckAt), { timeZone, hour: "numeric", minute: "2-digit" })

  return (
    <s-page heading={t("heading")}>
      <s-link slot="breadcrumb-actions" href="/structured-data">
        {t("back")}
      </s-link>
      <s-button
        slot="secondary-actions"
        icon="refresh"
        disabled={running || behindPassword}
        loading={starting}
        onClick={() => check()}
      >
        {t("checkNow")}
      </s-button>

      <Banners t={t} view={view} embedLink={embedLink} when={when} />

      {behindPassword ? (
        <PasswordSection
          t={t}
          wrong={view.latest?.wrongPassword ?? false}
          onSubmit={async (password) => {
            const started = await saveStorePassword(api, password)
            watchedRef.current = started.id
            setRead((last) => ({ count: last.count + 1, silent: true }))
          }}
        />
      ) : null}

      {firstCheck && view.running ? (
        <s-section>
          <s-stack gap="base">
            <s-stack direction="inline" gap="small-200" alignItems="center">
              {waitingUntil ? (
                <s-icon type="clock" tone="neutral" />
              ) : (
                <s-spinner size="base" accessibilityLabel={t("status.progress")} />
              )}
              <s-text>
                {waitingUntil
                  ? t("status.firstCheckWaiting", { time: waitingUntil })
                  : t("status.firstCheck", {
                      count: Math.max(1, Math.ceil((view.running.planned - view.running.done) / 100))
                    })}
              </s-text>
            </s-stack>
            <s-progress
              value={view.running.done}
              max={Math.max(1, view.running.planned)}
              accessibilityLabel={t("status.progress")}
            />
          </s-stack>
        </s-section>
      ) : null}

      {hasResults ? (
        <s-section>
          <s-stack gap="base">
            <CheckStatus t={t} view={view} when={when} waitingUntil={waitingUntil} />
            <Stats t={t} view={view} />
            {view.chart.daysWithResults >= chartDays ? (
              <>
                <s-divider />
                <s-stack direction="inline" justifyContent="space-between" alignItems="center" gap="base">
                  <s-stack direction="inline" gap="base" alignItems="center">
                    <s-heading>{t("chart.heading")}</s-heading>
                    <ResultsLegend t={t} />
                  </s-stack>
                  <s-stack direction="inline" gap="small-200" alignItems="center">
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
                    <s-press-button
                      icon="table"
                      accessibilityLabel={t("chart.showTable")}
                      pressed={table}
                      onClick={() => setTable(!table)}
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
        </s-section>
      ) : null}

      {hasResults ? (
        <s-section>
          <s-stack gap="base">
            <s-stack direction="inline" justifyContent="space-between" alignItems="center" gap="base">
              <s-heading>{t("list.heading")}</s-heading>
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
            </s-stack>
            {view.issues.length === 0 ? (
              <NoIssues t={t} view={view} when={when} onOpen={(group) => setGroups({ ...groups, [group]: true })} />
            ) : null}
            {view.issues.length > 0 && issues.length === 0 ? (
              <s-text color="subdued">{t("list.noneOfType")}</s-text>
            ) : null}
            <IssueGroups
              context={context}
              issues={issues}
              fixed={view.fixed}
              ignored={view.ignored}
              open={groups}
              onToggleGroup={(group) => setGroups({ ...groups, [group]: !groups[group] })}
            />
          </s-stack>
        </s-section>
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

      <s-stack slot="aside" gap="base">
        <GoogleSection
          t={t}
          i18n={api.i18n}
          now={now}
          timeZone={timeZone}
          view={view.searchConsole}
          onConnect={() => void connectGoogle(view.searchConsole.status)}
          onDisconnect={() => void change(() => disconnectSearchConsole(api), t("google.disconnected"))}
        />
        <s-section heading={t("alerts.heading")}>
          <s-stack gap="small-200">
            <s-checkbox
              label={t("alerts.label")}
              checked={view.settings.alerts}
              onChange={(event) => {
                const alerts = event.currentTarget.checked
                setView({ ...view, settings: { ...view.settings, alerts } })
                void change(() => saveAlertSettings(api, { alerts }))
              }}
            />
            <s-stack direction="inline" gap="small-200" alignItems="center">
              <s-text color="subdued">{t("alerts.help", { email: view.settings.email ?? store?.email ?? "" })}</s-text>
              <s-link commandFor={issueDialogIds.email} command="--show">
                {t("alerts.change")}
              </s-link>
            </s-stack>
          </s-stack>
        </s-section>
        <s-section heading={t("adds.heading")}>
          <s-stack gap="base">
            {(
              [
                ["store", "store"],
                ["return", "returns"],
                ["delivery", "shipping"],
                ["calendar-time", "hours"]
              ] as const
            ).map(([icon, key]) => (
              <s-grid key={key} gridTemplateColumns="auto 1fr" gap="small-200" alignItems="center">
                <s-icon type={icon} tone="neutral" />
                <s-text>{t(`adds.${key}`)}</s-text>
              </s-grid>
            ))}
            <s-paragraph color="subdued">{t("adds.body")}</s-paragraph>
            <s-link href="/structured-data">{t("adds.edit")}</s-link>
          </s-stack>
        </s-section>
      </s-stack>

      <CodeDialog
        api={api}
        t={t}
        issue={codeIssue}
        code={code}
        origin={view.origin}
        themeId={view.embed?.themeId ?? null}
      />
      <AlertEmailDialog
        t={t}
        email={view.settings.email}
        storeEmail={store?.email ?? ""}
        onSave={(email) => change(() => saveAlertSettings(api, { email }))}
      />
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
      {latest?.status === "failed" && !view.running ? (
        <s-banner tone="warning" heading={t("banners.failed.heading")}>
          {view.resultsFrom
            ? t("banners.failed.body", {
                when: when(view.nextCheckAt),
                date: dateOnly(when, view.resultsFrom)
              })
            : t("banners.failed.bodyNoResults", { when: when(view.nextCheckAt) })}
        </s-banner>
      ) : null}
    </>
  )
}

/** "Dec 11" from "on Dec 11 at 6:00 AM", "today" from "today at 6:00 AM". */
const dateOnly = (when: (time: number) => string, time: number) =>
  when(time)
    .replace(/^on /, "")
    .replace(/ at .*$/, "")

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
    return (
      <s-stack gap="small-200">
        <s-stack direction="inline" gap="small-200" alignItems="center">
          {waitingUntil ? (
            <s-icon type="clock" tone="neutral" />
          ) : (
            <s-spinner size="base" accessibilityLabel={t("status.progress")} />
          )}
          <s-text>
            {waitingUntil
              ? t("status.waiting", { done: running.done, count: running.planned, time: waitingUntil })
              : t("status.checking", { done: running.done, count: running.planned })}
          </s-text>
        </s-stack>
        <s-progress value={running.done} max={Math.max(1, running.planned)} accessibilityLabel={t("status.progress")} />
      </s-stack>
    )
  }
  if (!latest || latest.finishedAt === null) {
    return null
  }
  const read = latest.done - latest.unreachable
  const finished = when(latest.finishedAt)
  const partial = read < pageCount
  return (
    <s-stack direction="inline" gap="small-200" alignItems="center">
      <s-icon type="calendar-time" tone="neutral" />
      <s-text>
        {partial
          ? t("status.checkedPart", { done: read, count: pageCount, when: finished })
          : t("status.checked", { count: read, when: finished })}
        {latest.planned < pageCount
          ? ` ${t("status.everyDays", { count: daysToReadAll(pageCount, pagesPerCheck) })}`
          : null}
      </s-text>
      {latest.unreachable > 0 ? (
        <>
          <s-link interestFor="unreachable-note">{t("status.unreachable", { count: latest.unreachable })}</s-link>
          <s-tooltip id="unreachable-note">{t("status.unreachableNote")}</s-tooltip>
        </>
      ) : null}
    </s-stack>
  )
}

function Stats({ t, view }: { t: Translate; view: IssuesView }) {
  const { errors, warnings, clean } = view.summary
  const stat = (
    icon: "x-circle" | "alert-triangle" | "check-circle",
    tone: "critical" | "warning" | "success",
    label: string,
    pages: number,
    help?: string
  ) => (
    <s-stack gap="small-100">
      <s-stack direction="inline" gap="small-200" alignItems="center">
        <s-icon type={icon} tone={tone} />
        <s-text>{label}</s-text>
      </s-stack>
      <s-heading>{t("summary.pages", { count: pages })}</s-heading>
      {help ? <s-text color="subdued">{help}</s-text> : null}
    </s-stack>
  )
  return (
    <s-query-container>
      <s-grid gridTemplateColumns="@container (inline-size <= 400px) 1fr, 1fr 1fr 1fr" gap="base">
        {stat("x-circle", "critical", t("summary.errors"), errors.pages, t("summary.toFix", { count: errors.issues }))}
        {stat(
          "alert-triangle",
          "warning",
          t("summary.warnings"),
          warnings.pages,
          t("summary.toReview", { count: warnings.issues })
        )}
        {stat("check-circle", "success", t("summary.clean"), clean)}
      </s-grid>
    </s-query-container>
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
        <s-icon type="check-circle" tone="success" />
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
  const [error, setError] = useState<string>()
  const [saving, setSaving] = useState(false)
  const shownError = error ?? (wrong ? t("password.wrong") : undefined)
  const submit = async () => {
    if (password.trim() === "") {
      setError(t("password.required"))
      return
    }
    setSaving(true)
    try {
      await onSubmit(password)
    } catch (failure) {
      setError(
        failure instanceof IssuesRequestError && failure.problem === "wrong-password"
          ? t("password.wrong")
          : t("toasts.actionFailed")
      )
    } finally {
      setSaving(false)
    }
  }
  return (
    <s-section>
      <s-stack gap="base" alignItems="center">
        <s-icon type="lock" tone="neutral" />
        <s-heading>{t("password.heading")}</s-heading>
        <s-paragraph>{t("password.body")}</s-paragraph>
        <form
          style={{ width: "100%", maxWidth: "420px" }}
          onSubmit={(event) => {
            event.preventDefault()
            void submit()
          }}
        >
          <s-stack gap="small-200">
            {/* The label sits above the row, so the button stays level with the field when an error shows under it. */}
            <s-text>{t("password.label")}</s-text>
            <s-grid gridTemplateColumns="1fr auto" gap="small-200" alignItems="start">
              <s-password-field
                label={t("password.label")}
                labelAccessibilityVisibility="exclusive"
                value={password}
                autocomplete="off"
                error={shownError}
                onInput={(event) => {
                  setPassword(event.currentTarget.value)
                  setError(undefined)
                }}
              />
              <s-button type="submit" loading={saving}>
                {t("password.start")}
              </s-button>
            </s-grid>
            <s-text color="subdued">{t("password.help")}</s-text>
            <s-link href="shopify://admin/online_store/preferences">{t("password.find")}</s-link>
          </s-stack>
        </form>
      </s-stack>
    </s-section>
  )
}
