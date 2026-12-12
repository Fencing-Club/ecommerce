// The Issues page's list: open issues grouped by severity, each with its fix, its menu and the pages it's on, then the
// issues fixed in the last 30 days and the ignored ones. See docs/structured-data-issues-page.md.
import { useState } from "preact/hooks"
import type { FixedIssue, IgnoredIssue, Issue, IssuePage } from "../../../../shared/issueReport"
import { ruleFeatures } from "../../../../shared/markupRules"
import type { PageKind } from "../../../../shared/pageMarkup"
import { type GoogleFinding, inspectionLink } from "../../../../shared/searchConsole"
import type { I18n } from "../../adminApi"
import { issueDialogIds } from "./IssueDialogs"
import {
  bulkEditorLink,
  fixedLine,
  googleLine,
  issueAction,
  issueBody,
  issueMeta,
  issueTitle,
  pagesNoun,
  pagesPhrase,
  recheckPrompt,
  resourceIds,
  rowAction,
  rowValue,
  sharedKind,
  sinceLine,
  sourceLine,
  visibleRows
} from "./issueWords"

type Translate = (name: string, options?: Record<string, string | number>) => string

/** What the list needs from the page: words, the clock and time zone, and what staff can do with an issue. */
export type ListContext = {
  t: Translate
  i18n: I18n
  now: number
  timeZone: string
  /** The storefront's address, for each page's Test with Google link. */
  origin: string | null
  themeId: string | null
  /** The store's currency, for an ignored price issue's title. */
  currency: string | null
  /** Pages checked so far by kind, for "38 of 96 products". */
  checkedByKind: ReadonlyMap<PageKind, number>
  /** Whether a check is running, which holds back new ones. */
  running: boolean
  /** Search Console's property and what Google says about each open finding's page, while it's connected. */
  google: { siteUrl: string; results: ReadonlyMap<number, GoogleFinding> } | null
  onCheck(pageIds: readonly number[]): void
  onIgnore(issue: Pick<Issue, "rule" | "key">, pageIds: readonly number[] | null): void
  onStopIgnoring(id: number): void
  onViewCode(issue: Issue): void
}

const pageIdsOf = (pages: readonly Pick<IssuePage, "pageId">[]) => pages.map(({ pageId }) => pageId)

const testLink = (origin: string | null, path: string) =>
  origin ? `https://search.google.com/test/rich-results?url=${encodeURIComponent(origin + path)}` : undefined

/** The icon beside an issue's source line: a publish, another app, or the theme's code. */
function sourceIcon(issue: Pick<Issue, "since" | "sources">) {
  if (issue.since) {
    return "calendar-time"
  }
  return issue.sources.some(({ kind }) => kind === "app") ? "apps" : "code"
}

/** Shows a part of an issue only on a wide row, or only on a phone's. */
const wideOnly = "@container (inline-size <= 500px) none, auto"
const phoneOnly = "@container (inline-size <= 500px) auto, none"

/** An issue's stable name, for its controls' IDs. */
const issueId = (issue: Pick<Issue, "rule" | "key">) => `${issue.rule}-${issue.key}`.replace(/[^\w-]/g, "-")

export function IssueGroups({
  context,
  issues,
  fixed,
  ignored,
  open,
  onToggleGroup
}: {
  context: ListContext
  issues: readonly Issue[]
  fixed: readonly FixedIssue[]
  ignored: readonly IgnoredIssue[]
  open: { fixed: boolean; ignored: boolean }
  onToggleGroup(group: "fixed" | "ignored"): void
}) {
  const { t } = context
  const errors = issues.filter(({ severity }) => severity === "error")
  const warnings = issues.filter(({ severity }) => severity === "warning")
  return (
    <s-stack gap="base">
      {errors.length > 0 ? <SeverityGroup context={context} heading={t("list.errors")} issues={errors} /> : null}
      {warnings.length > 0 ? <SeverityGroup context={context} heading={t("list.warnings")} issues={warnings} /> : null}
      {fixed.length > 0 || ignored.length > 0 ? (
        <s-stack gap="none">
          {fixed.length > 0 ? (
            <ClosedGroup
              heading={t("fixed.heading")}
              count={fixed.length}
              open={open.fixed}
              onToggle={() => onToggleGroup("fixed")}
            >
              {fixed.map((issue) => (
                <FixedRow key={issueId(issue)} context={context} issue={issue} />
              ))}
            </ClosedGroup>
          ) : null}
          {ignored.length > 0 ? (
            <ClosedGroup
              heading={t("ignored.heading")}
              count={ignored.length}
              open={open.ignored}
              onToggle={() => onToggleGroup("ignored")}
            >
              {ignored.map((ignore) => (
                <IgnoredRow key={ignore.id} context={context} ignore={ignore} />
              ))}
            </ClosedGroup>
          ) : null}
        </s-stack>
      ) : null}
    </s-stack>
  )
}

function SeverityGroup({
  context,
  heading,
  issues
}: {
  context: ListContext
  heading: string
  issues: readonly Issue[]
}) {
  return (
    <s-stack gap="small-200">
      <s-stack direction="inline" gap="small-200" alignItems="center">
        <s-heading>{heading}</s-heading>
        <s-badge>{context.t("list.count", { count: issues.length })}</s-badge>
      </s-stack>
      <s-box border="base" borderRadius="base">
        {issues.map((issue, index) => (
          <IssueItem key={issueId(issue)} context={context} issue={issue} first={index === 0} />
        ))}
      </s-box>
    </s-stack>
  )
}

function IssueItem({ context, issue, first }: { context: ListContext; issue: Issue; first: boolean }) {
  const { t, i18n, now, timeZone } = context
  const [expanded, setExpanded] = useState(false)
  const id = issueId(issue)
  const title = issueTitle(t, i18n, issue)
  const kind = sharedKind(issue.pages)
  const action = issueAction(t, issue, context.themeId)
  const source = sinceLine(t, i18n, issue, now, timeZone) ?? sourceLine(t, i18n, issue)
  const google = context.google && googleLine(t, issue.pages, context.google.results)
  const features = ruleFeatures(
    issue.rule,
    issue.pages.map((page) => page.kind)
  )
  // An issue on the home page alone is about the store, so it has no page list to open.
  const listable = kind !== "home"
  const phrase = pagesPhrase(t, issue.pages)
  const menuId = `${id}-menu`
  const primary =
    action.kind === "code" ? (
      <s-button commandFor={issueDialogIds.code} command="--show" onClick={() => context.onViewCode(issue)}>
        {action.label}
      </s-button>
    ) : (
      <s-button href={action.href}>{action.label}</s-button>
    )
  return (
    <s-box border="base" borderStyle={first ? "none" : "solid none none none"}>
      {/* On a phone the row keeps the title and count, with the main button under them. */}
      <s-query-container>
        <s-box padding="base">
          <s-grid
            gridTemplateColumns="auto 1fr auto"
            gap="@container (inline-size <= 500px) small-200, small-200 base"
            alignItems="start"
          >
            <s-icon
              type={issue.severity === "error" ? "x-circle" : "alert-triangle"}
              tone={issue.severity === "error" ? "critical" : "warning"}
            />
            <s-stack gap="small-200">
              <s-stack gap="small-100">
                <s-text type="strong">{title}</s-text>
                <s-box display={wideOnly}>
                  <s-text>{issueBody(t, i18n, issue)}</s-text>
                </s-box>
              </s-stack>
              <s-stack direction="inline" gap="small-200" alignItems="center">
                <s-text color="subdued">
                  {issueMeta(t, i18n, issue, context.checkedByKind.get(kind ?? "product") ?? 0, now, timeZone)}
                </s-text>
                {features.map((feature) => (
                  <s-box key={feature} display={wideOnly}>
                    <s-badge>{t(`features.${feature}`)}</s-badge>
                  </s-box>
                ))}
              </s-stack>
              {source ? (
                <s-box display={wideOnly}>
                  <s-stack direction="inline" gap="small-200" alignItems="center">
                    <s-icon type={sourceIcon(issue)} tone="neutral" size="small" />
                    <s-text color="subdued">{source}</s-text>
                  </s-stack>
                </s-box>
              ) : null}
              {google ? (
                <s-box display={wideOnly}>
                  <s-grid gridTemplateColumns="auto 1fr" gap="small-200" alignItems="start">
                    <s-icon type="search" tone="neutral" size="small" />
                    <s-text color="subdued">{google.text}</s-text>
                  </s-grid>
                </s-box>
              ) : null}
              <s-box display={phoneOnly}>{primary}</s-box>
            </s-stack>
            <s-stack direction="inline" gap="small-200" alignItems="center">
              <s-box display={wideOnly}>{primary}</s-box>
              <s-button
                variant="tertiary"
                icon="menu-horizontal"
                commandFor={menuId}
                accessibilityLabel={t("actions.issueMenu", { title })}
              />
              <s-menu id={menuId} accessibilityLabel={t("actions.issueMenu", { title })}>
                {listable ? (
                  <s-button
                    icon="refresh"
                    disabled={context.running}
                    onClick={() => context.onCheck(pageIdsOf(issue.pages))}
                  >
                    {t("actions.checkPages", { count: issue.pages.length })}
                  </s-button>
                ) : null}
                {!listable && action.kind !== "code" ? (
                  <s-button
                    icon="code"
                    commandFor={issueDialogIds.code}
                    command="--show"
                    onClick={() => context.onViewCode(issue)}
                  >
                    {t("actions.viewCode")}
                  </s-button>
                ) : null}
                <s-button icon="hide" onClick={() => context.onIgnore(issue, listable ? pageIdsOf(issue.pages) : null)}>
                  {listable
                    ? t("actions.ignoreForThese", { count: issue.pages.length, noun: pagesNoun(t, issue.pages) })
                    : t("actions.ignore")}
                </s-button>
              </s-menu>
              {listable ? (
                <s-button
                  variant="tertiary"
                  icon={expanded ? "chevron-up" : "chevron-down"}
                  accessibilityLabel={t(expanded ? "actions.hide" : "actions.show", { pages: phrase })}
                  onClick={() => setExpanded(!expanded)}
                />
              ) : null}
            </s-stack>
          </s-grid>
        </s-box>
      </s-query-container>
      {listable && expanded ? <PageRows context={context} issue={issue} /> : null}
    </s-box>
  )
}

function PageRows({ context, issue }: { context: ListContext; issue: Issue }) {
  const { t } = context
  const [all, setAll] = useState(false)
  const shown = all ? issue.pages : issue.pages.slice(0, visibleRows)
  const noun = pagesNoun(t, issue.pages)
  const bulk =
    issue.rule === "no-barcode" ? bulkEditorLink("ProductVariant", "barcode", resourceIds(issue.pages)) : undefined
  return (
    <s-box background="subdued" padding="none base base">
      <s-stack gap="none">
        {shown.map((page) => (
          <PageRow key={page.findingId} context={context} issue={issue} page={page} />
        ))}
        {issue.pages.length > shown.length || (all && issue.pages.length > visibleRows) ? (
          <s-box paddingBlock="small-200">
            <s-stack direction="inline" gap="small-200" alignItems="center">
              <s-text color="subdued">{t("showing", { shown: shown.length, count: issue.pages.length, noun })}</s-text>
              {all ? null : <s-link onClick={() => setAll(true)}>{t("actions.showAll")}</s-link>}
              {bulk ? <s-link href={bulk}>{t("actions.bulkBarcodes")}</s-link> : null}
            </s-stack>
          </s-box>
        ) : null}
        <s-box paddingBlockStart="small-200">
          <s-stack direction="inline" gap="small-200" alignItems="center" justifyContent="end">
            <s-text color="subdued">{recheckPrompt(t, issue.rule)}</s-text>
            <s-button icon="refresh" disabled={context.running} onClick={() => context.onCheck(pageIdsOf(issue.pages))}>
              {t("actions.checkCount", { count: issue.pages.length })}
            </s-button>
          </s-stack>
        </s-box>
      </s-stack>
    </s-box>
  )
}

function PageRow({ context, issue, page }: { context: ListContext; issue: Issue; page: IssuePage }) {
  const { t, i18n } = context
  const name = page.title ?? page.path
  const value = rowValue(t, i18n, issue.rule, page.sources)
  const fix = rowAction(t, issue.rule, page)
  const test = testLink(context.origin, page.path)
  const menuId = `page-${page.findingId}-menu`
  return (
    <s-box paddingBlock="small-200" border="base" borderStyle="none none solid none">
      <s-query-container>
        <s-grid
          gridTemplateColumns="@container (inline-size <= 500px) auto 1fr auto, auto 1fr auto auto auto auto"
          gap="small-200 base"
          alignItems="center"
        >
          <s-thumbnail src={page.image ?? undefined} alt="" size="small-200" />
          <s-stack gap="none">
            <s-text>{name}</s-text>
            <s-text color="subdued">{page.path}</s-text>
          </s-stack>
          <s-box display={wideOnly}>
            {value ? <s-badge tone={issue.severity === "error" ? "critical" : "warning"}>{value.text}</s-badge> : null}
          </s-box>
          <s-box display={wideOnly}>
            {test ? (
              <s-link href={test} target="_blank">
                {t("actions.testWithGoogle")}
              </s-link>
            ) : null}
          </s-box>
          <s-box display={wideOnly}>{fix ? <s-link href={fix.href}>{fix.label}</s-link> : null}</s-box>
          <s-stack direction="inline">
            <s-button
              variant="tertiary"
              icon="menu-horizontal"
              commandFor={menuId}
              accessibilityLabel={t("actions.pageMenu", { page: name })}
            />
            <s-menu id={menuId} accessibilityLabel={t("actions.pageMenu", { page: name })}>
              <s-button icon="refresh" disabled={context.running} onClick={() => context.onCheck([page.pageId])}>
                {t("actions.checkPages", { count: 1 })}
              </s-button>
              {fix ? (
                <s-button icon="edit" href={fix.href}>
                  {fix.label}
                </s-button>
              ) : null}
              {test ? (
                <s-button icon="external" href={test} target="_blank">
                  {t("actions.testWithGoogle")}
                </s-button>
              ) : null}
              <s-button icon="hide" onClick={() => context.onIgnore(issue, [page.pageId])}>
                {t("actions.ignoreThis", { noun: pagesNoun(t, [page]) })}
              </s-button>
            </s-menu>
          </s-stack>
        </s-grid>
      </s-query-container>
    </s-box>
  )
}

function ClosedGroup({
  heading,
  count,
  open,
  onToggle,
  children
}: {
  heading: string
  count: number
  open: boolean
  onToggle(): void
  children: preact.ComponentChildren
}) {
  return (
    <s-stack gap="small-200">
      <s-clickable onClick={onToggle} accessibilityLabel={heading} padding="small-200 none">
        <s-stack direction="inline" gap="small-200" alignItems="center">
          <s-icon type={open ? "chevron-down" : "chevron-right"} tone="neutral" />
          <s-text type="strong">{heading}</s-text>
          <s-badge>{String(count)}</s-badge>
        </s-stack>
      </s-clickable>
      {open ? <s-stack gap="small-200">{children}</s-stack> : null}
    </s-stack>
  )
}

function FixedRow({ context, issue }: { context: ListContext; issue: FixedIssue }) {
  const { t, i18n, now, timeZone } = context
  const [expanded, setExpanded] = useState(false)
  const title = issueTitle(t, i18n, { ...issue, sources: issue.pages[0]?.sources ?? [] })
  const listable = sharedKind(issue.pages) !== "home"
  return (
    <s-box padding="small-200 none">
      <s-grid gridTemplateColumns="auto 1fr auto" gap="small-200 base" alignItems="start">
        <s-icon type="check-circle" tone="success" />
        <s-stack gap="none">
          <s-text>{title}</s-text>
          <s-text color="subdued">{fixedLine(t, i18n, issue, now, timeZone)}</s-text>
        </s-stack>
        {listable ? (
          <s-button
            variant="tertiary"
            icon={expanded ? "chevron-up" : "chevron-down"}
            accessibilityLabel={t(expanded ? "actions.hide" : "actions.show", { pages: pagesPhrase(t, issue.pages) })}
            onClick={() => setExpanded(!expanded)}
          />
        ) : null}
      </s-grid>
      {listable && expanded ? (
        <s-box paddingInlineStart="large-100" paddingBlockStart="small-200">
          <s-stack gap="small-200">
            {issue.pages.map((page) => (
              <s-grid key={page.findingId} gridTemplateColumns="1fr auto" gap="small-200 base" alignItems="center">
                <s-stack gap="none">
                  <s-text>{page.title ?? page.path}</s-text>
                  <s-text color="subdued">{page.path}</s-text>
                </s-stack>
                {context.google && context.origin ? (
                  <s-stack direction="inline" gap="small-100" alignItems="center">
                    <s-link href={inspectionLink(context.google.siteUrl, context.origin + page.path)} target="_blank">
                      {t("google.requestIndexing")}
                    </s-link>
                    <s-icon type="external" tone="neutral" size="small" />
                  </s-stack>
                ) : null}
              </s-grid>
            ))}
          </s-stack>
        </s-box>
      ) : null}
    </s-box>
  )
}

function IgnoredRow({ context, ignore }: { context: ListContext; ignore: IgnoredIssue }) {
  const { t, i18n, timeZone } = context
  // An ignore keeps the issue, not what each page sent, so a price is named in the store's own currency.
  const sources = [{ kind: "theme" as const, app: null, value: "0", currency: context.currency }]
  const title = issueTitle(t, i18n, { rule: ignore.rule, sources, pages: ignore.page ? [ignore.page] : [] })
  const date = i18n.formatDate(new Date(ignore.ignoredAt), { timeZone, month: "short", day: "numeric" })
  return (
    <s-box padding="small-200 none">
      <s-grid gridTemplateColumns="auto 1fr auto" gap="small-200 base" alignItems="center">
        <s-icon type="hide" tone="neutral" />
        <s-stack gap="none">
          <s-text>
            {ignore.page
              ? t("ignored.titleOn", { title, page: ignore.page.title ?? ignore.page.path })
              : t("ignored.titleAll", { title })}
          </s-text>
          <s-text color="subdued">
            {ignore.ignoredBy ? t("ignored.by", { name: ignore.ignoredBy, date }) : t("ignored.byNoName", { date })}
          </s-text>
        </s-stack>
        <s-button onClick={() => context.onStopIgnoring(ignore.id)}>{t("ignored.stop")}</s-button>
      </s-grid>
    </s-box>
  )
}
