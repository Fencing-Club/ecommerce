// The Issues page's list: open issues grouped by severity, each with its fix, its menu and the pages it's on, then the
// issues fixed in the last 30 days and the ignored ones. See docs/structured-data-issues-page.md.

import type { RefObject } from "preact"
import { useState } from "preact/hooks"
import type { FixedIssue, IgnoredIssue, Issue, IssuePage } from "../../../../shared/issueReport"
import { ruleFeatures } from "../../../../shared/markupRules"
import type { PageKind } from "../../../../shared/pageMarkup"
import { type GoogleFinding, inspectionLink, searchConsoleLink } from "../../../../shared/searchConsole"
import type { Translate } from "../../../../shared/translate"
import type { I18n } from "../../adminApi"
import { issueDialogIds } from "./IssueDialogs"
import { issueIcons } from "./issueIcons"
import {
  fixedLine,
  googleLine,
  issueAction,
  issueBody,
  issueMeta,
  issueTitle,
  pagesNoun,
  pagesPhrase,
  propertyRule,
  recheckPrompt,
  rowAction,
  rowValue,
  sharedKind,
  sinceLine,
  sourceLine,
  visibleRows
} from "./issueWords"

/** What the list needs from the page: words, the clock and time zone, and what staff can do with an issue. */
export type ListContext = {
  target?: { findingId: number; heading: RefObject<HTMLHeadingElement> }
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
  protectedStore: boolean
  /** Search Console's property and what Google says about each open finding's page, while it's connected. */
  google: {
    siteUrl: string
    inspectionLinks?: Record<number, string>
    results: ReadonlyMap<number, GoogleFinding>
  } | null
  onCheck(pageIds: readonly number[]): void
  onIgnore(issue: Issue, pageIds: readonly number[] | null): void
  onStopIgnoring(id: number): void
  onViewCode(issue: Issue): void
}

const pageIdsOf = (pages: readonly Pick<IssuePage, "pageId">[]) => pages.map(({ pageId }) => pageId)

const testLink = (origin: string | null, path: string) =>
  origin ? `https://search.google.com/test/rich-results?url=${encodeURIComponent(origin + path)}` : undefined

/** The icon beside an issue's source line: a publish, another app, or the theme's code. */
function sourceIcon(issue: Pick<Issue, "since" | "sources">): HTMLElementTagNameMap["s-icon"]["type"] {
  if (issue.since) {
    return "calendar-time"
  }
  return issue.sources.some(({ kind }) => kind === "app") ? "apps" : "code"
}

/** Show extra details on wide rows. */
const wideOnly = "@container (inline-size <= 500px) none, auto"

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
  const info = issues.filter(({ severity }) => severity === "info")
  return (
    <s-stack gap="base">
      {errors.length > 0 ? <SeverityGroup context={context} heading={t("list.errors")} issues={errors} /> : null}
      {warnings.length > 0 ? <SeverityGroup context={context} heading={t("list.warnings")} issues={warnings} /> : null}
      {info.length > 0 ? <SeverityGroup context={context} heading={t("list.info")} issues={info} /> : null}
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
        <h3 className="sd-group-title">{heading}</h3>
        {issues[0]?.severity !== "info" ? <s-badge>{context.t("list.count", { count: issues.length })}</s-badge> : null}
      </s-stack>
      {issues.map((issue) => (
        <IssueItem key={issueId(issue)} context={context} issue={issue} />
      ))}
    </s-stack>
  )
}

function IssueItem({ context, issue }: { context: ListContext; issue: Issue }) {
  const { t, i18n, now, timeZone } = context
  const { target } = context
  const targetIndex = target ? issue.pages.findIndex((page) => page.findingId === target.findingId) : -1
  const [expanded, setExpanded] = useState(targetIndex >= 0)
  const id = issueId(issue)
  const title = issueTitle(t, i18n, issue)
  const kind = sharedKind(issue.pages)
  const [batch, setBatch] = useState(Math.floor(Math.max(0, targetIndex) / visibleRows))
  const start = Math.min(batch * visibleRows, Math.floor((issue.pages.length - 1) / visibleRows) * visibleRows)
  const shown = issue.pages.slice(start, start + visibleRows)
  const multiple = issue.pages.length > visibleRows
  const action = issueAction(t, { ...issue, pages: shown }, context.themeId)
  const source = propertyRule(issue.rule)
    ? sourceLine(t, i18n, issue)
    : (sinceLine(t, i18n, issue, now, timeZone) ?? sourceLine(t, i18n, issue))
  const google = context.google && googleLine(t, issue.pages, context.google.results)
  const features = ruleFeatures(
    issue.rule,
    issue.pages.map((page) => page.kind)
  )
  // An issue on the home page alone is about the store, so it has no page list to open.
  const listable = kind !== "home"
  const phrase = pagesPhrase(t, issue.pages)
  const menuId = `${id}-menu`
  const fix =
    action.kind === "code" ? (
      <s-button
        commandFor={issueDialogIds.code}
        command="--show"
        onClick={() => context.onViewCode({ ...issue, pages: shown })}
      >
        {action.label}
      </s-button>
    ) : (
      <s-button href={action.href}>{action.label}</s-button>
    )
  const primary =
    multiple && action.kind === "link" ? (
      <s-button onClick={() => setExpanded(!expanded)}>{t(expanded ? "hideBatch" : "viewBatch")}</s-button>
    ) : (
      fix
    )
  return (
    <s-box border="base" borderRadius="large">
      {/* Move all actions below the finding on narrow screens so the menu never crowds the description. */}
      <s-query-container>
        <s-box padding="base">
          <s-grid
            gridTemplateColumns="@container (inline-size <= 500px) 1fr, 1fr auto"
            gap="@container (inline-size <= 500px) small-200, small-200 base"
            alignItems="start"
          >
            <s-grid gridTemplateColumns="auto minmax(0, 1fr)" gap="small-200" alignItems="start">
              <span className="sd-result-icon">
                <s-icon {...issueIcons[issue.severity]} />
              </span>
              <div className="sd-finding">
                <h4 ref={targetIndex >= 0 ? target?.heading : undefined} tabIndex={-1}>
                  {title}
                </h4>
                <span className="sd-meta">
                  {issueMeta(t, i18n, issue, context.checkedByKind.get(kind ?? "product") ?? 0, now, timeZone)}
                </span>
                <span>{issueBody(t, i18n, issue)}</span>
                {propertyRule(issue.rule) && source ? (
                  <span className="sd-evidence">
                    <s-icon type={sourceIcon(issue)} />
                    {source}
                  </span>
                ) : null}
                {(!propertyRule(issue.rule) && source) || google || features.length > 0 ? (
                  <details className="sd-more">
                    <summary aria-label={t("list.detailsFor", { title })}>
                      <s-icon type="chevron-right" />
                      {t("list.details")}
                    </summary>
                    {source && !propertyRule(issue.rule) ? (
                      <div className="sd-evidence">
                        <s-icon type={sourceIcon(issue)} />
                        {source}
                      </div>
                    ) : null}
                    {google ? (
                      <div className="sd-evidence">
                        <s-icon type="search" />
                        {google.text}
                      </div>
                    ) : null}
                    {features.length ? (
                      <s-stack direction="inline" gap="small-200">
                        {features.map((feature) => (
                          <s-badge key={feature}>{t(`features.${feature}`)}</s-badge>
                        ))}
                      </s-stack>
                    ) : null}
                  </details>
                ) : null}
              </div>
            </s-grid>
            <s-stack direction="inline" gap="small-200" alignItems="center">
              {primary}
              <s-button
                variant="tertiary"
                commandFor={menuId}
                accessibilityLabel={t("actions.issueMenu", { title })}
                icon="menu-horizontal"
              />
              <s-menu id={menuId} accessibilityLabel={t("actions.issueMenu", { title })}>
                {listable && !multiple ? (
                  <s-button disabled={context.running} onClick={() => context.onCheck(pageIdsOf(issue.pages))}>
                    {t("actions.checkPages", { count: issue.pages.length })}
                  </s-button>
                ) : null}
                {!listable && action.kind !== "code" ? (
                  <s-button commandFor={issueDialogIds.code} command="--show" onClick={() => context.onViewCode(issue)}>
                    {t("actions.viewCode")}
                  </s-button>
                ) : null}
                {listable && !multiple ? (
                  <s-button onClick={() => context.onIgnore(issue, pageIdsOf(issue.pages))}>
                    {listable
                      ? t("actions.ignoreForThese", { count: issue.pages.length, noun: pagesNoun(t, issue.pages) })
                      : t("actions.ignore")}
                  </s-button>
                ) : null}
                <s-button onClick={() => context.onIgnore(issue, null)}>{t("allPagesIgnore")}</s-button>
              </s-menu>
              {listable && !(multiple && action.kind === "link") ? (
                <s-button
                  variant="tertiary"
                  accessibilityLabel={t(expanded ? "actions.hide" : "actions.show", { pages: phrase })}
                  onClick={() => setExpanded(!expanded)}
                  icon={expanded ? "chevron-up" : "chevron-down"}
                />
              ) : null}
            </s-stack>
          </s-grid>
        </s-box>
      </s-query-container>
      {listable && expanded ? (
        <PageRows
          context={context}
          issue={issue}
          shown={shown}
          start={start}
          onMove={(offset) => setBatch(start / visibleRows + offset)}
        />
      ) : null}
    </s-box>
  )
}

function PageRows({
  context,
  issue,
  shown,
  start,
  onMove
}: {
  context: ListContext
  issue: Issue
  shown: IssuePage[]
  start: number
  onMove(offset: number): void
}) {
  const { t } = context
  const action = issueAction(t, { ...issue, pages: shown }, context.themeId)
  const end = start + shown.length
  const many = issue.pages.length > visibleRows
  return (
    <s-box background="subdued" padding="base">
      <s-stack gap="base">
        {many ? (
          <s-stack direction="inline" alignItems="center" justifyContent="space-between" gap="small-200">
            <span aria-live="polite">{t("range", { start: start + 1, end, count: issue.pages.length })}</span>
            <s-stack direction="inline" gap="small-200">
              <s-button disabled={!start} onClick={() => onMove(-1)}>
                {t("previous")}
              </s-button>
              <s-button disabled={end >= issue.pages.length} onClick={() => onMove(1)}>
                {t("next")}
              </s-button>
            </s-stack>
          </s-stack>
        ) : null}
        <s-stack gap="none">
          {shown.map((page) => (
            <PageRow key={page.findingId} context={context} issue={issue} page={page} />
          ))}
        </s-stack>
        <s-text color="subdued">{recheckPrompt(t, issue.rule)}</s-text>
        <s-stack direction="inline" gap="small-200" alignItems="center">
          {many && action.kind === "link" ? (
            <s-button href={action.href} icon="edit">
              {t("batchAction", { action: action.label, count: shown.length })}
            </s-button>
          ) : null}
          <s-button disabled={context.running} onClick={() => context.onCheck(pageIdsOf(shown))} icon="refresh">
            {t("actions.checkCount", { count: shown.length })}
          </s-button>
          {many ? (
            <s-button variant="tertiary" onClick={() => context.onIgnore(issue, pageIdsOf(shown))}>
              {t("ignoreBatch", { count: shown.length })}
            </s-button>
          ) : null}
        </s-stack>
      </s-stack>
    </s-box>
  )
}

function PageRow({ context, issue, page }: { context: ListContext; issue: Issue; page: IssuePage }) {
  const { t, i18n } = context
  const name = page.title ?? page.path
  const value = rowValue(t, i18n, issue.rule, page.sources)
  const fix = rowAction(t, issue.rule, page)
  const test = context.protectedStore
    ? "https://search.google.com/test/rich-results"
    : testLink(context.origin, page.path)
  const testLabel = t(context.protectedStore ? "codeTest" : "actions.testWithGoogle")
  const menuId = `page-${page.findingId}-menu`
  return (
    <s-box paddingBlock="small-200" border="base" borderStyle="none none solid none">
      <s-query-container>
        <s-grid
          gridTemplateColumns="@container (inline-size <= 500px) auto 1fr auto, auto 1fr auto auto auto auto"
          gap="small-200 base"
          alignItems="center"
        >
          <span className="sd-thumbnail">
            {page.image ? <s-thumbnail src={page.image} alt="" size="small-200" /> : <s-icon type="image" />}
          </span>
          <div className="sd-product">
            <strong>{name}</strong>
            <span className="sd-caption">{page.path}</span>
          </div>
          <s-box display={wideOnly}>
            {value ? <s-badge tone={issue.severity === "error" ? "critical" : "warning"}>{value.text}</s-badge> : null}
          </s-box>
          <s-box display={wideOnly}>
            {test ? (
              <s-link href={test} target="_blank">
                {testLabel}
              </s-link>
            ) : null}
          </s-box>
          <s-box display={wideOnly}>{fix ? <s-link href={fix.href}>{fix.label}</s-link> : null}</s-box>
          <s-stack direction="inline">
            <s-button
              variant="tertiary"
              commandFor={menuId}
              accessibilityLabel={t("actions.pageMenu", { page: name })}
              icon="menu-horizontal"
            />
            <s-menu id={menuId} accessibilityLabel={t("actions.pageMenu", { page: name })}>
              <s-button disabled={context.running} onClick={() => context.onCheck([page.pageId])}>
                {t("actions.checkPages", { count: 1 })}
              </s-button>
              <s-button href={"/structured-data?coverage=" + encodeURIComponent(page.path)}>
                {t("actions.coverage")}
              </s-button>
              {fix ? <s-button href={fix.href}>{fix.label}</s-button> : null}
              {test ? (
                <s-button href={test} target="_blank">
                  {testLabel}
                </s-button>
              ) : null}
              <s-button
                commandFor={issueDialogIds.code}
                command="--show"
                onClick={() => context.onViewCode({ ...issue, pages: [page] })}
              >
                {t("actions.viewCode")}
              </s-button>
              <s-button onClick={() => context.onIgnore(issue, [page.pageId])}>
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
          <span className="sd-result-icon">
            <s-icon type={open ? "chevron-down" : "chevron-right"} tone="neutral" />
          </span>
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
        <span className="sd-result-icon">
          <s-icon type="check-circle" tone="success" />
        </span>
        <s-stack gap="none">
          <s-text>{title}</s-text>
          <s-text color="subdued">{fixedLine(t, i18n, issue, now, timeZone)}</s-text>
        </s-stack>
        {listable ? (
          <s-button
            variant="tertiary"
            accessibilityLabel={t(expanded ? "actions.hide" : "actions.show", { pages: pagesPhrase(t, issue.pages) })}
            onClick={() => setExpanded(!expanded)}
            icon={expanded ? "chevron-up" : "chevron-down"}
          />
        ) : null}
      </s-grid>
      {listable && expanded ? (
        <s-box paddingInlineStart="large-100" paddingBlockStart="small-200">
          <s-stack gap="small-200">
            {issue.pages.map((page) => {
              const link =
                context.google && inspectionLink(context.google.siteUrl, context.google.inspectionLinks?.[page.pageId])
              return (
                <s-grid key={page.findingId} gridTemplateColumns="1fr auto" gap="small-200 base" alignItems="center">
                  <s-stack gap="none">
                    <s-text>{page.title ?? page.path}</s-text>
                    <span style={{ overflowWrap: "anywhere" }}>
                      <s-text color="subdued">{page.path}</s-text>
                    </span>
                  </s-stack>
                  {context.google && context.origin ? (
                    <s-stack direction="inline" gap="small-100" alignItems="center">
                      <s-link href={link ?? searchConsoleLink(context.google.siteUrl)} target="_blank">
                        {t(link ? "google.requestIndexing" : "google.open")}
                      </s-link>
                      <span className="sd-result-icon">
                        <s-icon type="external" tone="neutral" />
                      </span>
                    </s-stack>
                  ) : null}
                </s-grid>
              )
            })}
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
        <span className="sd-result-icon">
          <s-icon type="hide" tone="neutral" />
        </span>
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
