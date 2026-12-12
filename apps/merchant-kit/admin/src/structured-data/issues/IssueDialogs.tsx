// The Issues page's dialogs: View code, which shows what a page sent with the problem line marked; the alert email;
// and how checks work. See docs/structured-data-issues-page.md.
import type { ComponentChildren } from "preact"
import { useEffect, useRef, useState } from "preact/hooks"
import type { Issue } from "../../../../shared/issueReport"
import { type FindingCode, isEmail } from "../../../../shared/issuesApi"
import { jsonError } from "../../../../shared/jsonSyntax"
import type { ScriptSource } from "../../../../shared/pageMarkup"
import type { AdminApi } from "../../adminApi"
import { appName, codeEditorLink, issueBody, issueTitle, priceText, sourceName } from "./issueWords"

type Translate = (name: string, options?: Record<string, string | number>) => string

export const issueDialogIds = { code: "issue-code", email: "alert-email", how: "how-checks-work" } as const

/** A script as the dialog shows it: readable JSON laid out a key a line, anything else as the page sent it. */
export function scriptLines(body: string) {
  const text = body.trim()
  try {
    return JSON.stringify(JSON.parse(text), null, 2).split("\n")
  } catch {
    return text.split(/\r?\n/)
  }
}

const priceKey = /"(price|lowPrice|highPrice)"\s*:/

/** The lines the dialog marks: the line JSON can't read past, or the lines with the values the issue is about. */
export function markedLines(issue: Pick<Issue, "rule">, body: string, lines: readonly string[], value: string | null) {
  if (issue.rule === "unreadable-script") {
    const error = jsonError(body.trim())
    return new Set(error ? [error.line] : [])
  }
  const marked = new Set<number>()
  lines.forEach((line, index) => {
    if (issue.rule === "two-prices" ? priceKey.test(line) : value !== null && line.includes(JSON.stringify(value))) {
      marked.add(index + 1)
    }
  })
  return marked
}

const sameSource = (a: ScriptSource, b: { kind: string; app: string | null }) =>
  a.kind === b.kind && (a.kind !== "app" || a.app === b.app)

type CodeState = FindingCode | "loading" | "failed" | undefined

export function CodeDialog({
  api,
  t,
  issue,
  code,
  origin,
  themeId
}: {
  api: AdminApi
  t: Translate
  issue: Issue | undefined
  code: CodeState
  origin: string | null
  themeId: string | null
}) {
  const { i18n } = api
  const title = issue ? issueTitle(t, i18n, issue) : ""
  const loaded = typeof code === "object" ? code : undefined
  const pageName = loaded ? (loaded.page.title ?? loaded.page.path) : ""
  const page = issue?.pages.find(({ path }) => path === loaded?.page.path) ?? issue?.pages[0]
  const app = loaded?.scripts.find(({ source }) => source.kind === "app")?.source
  const appTitle = app?.kind === "app" ? appName(app.app) : undefined
  const fromTheme = loaded?.scripts.some(({ source }) => source.kind === "theme")
  const explanation = (() => {
    if (!issue || !loaded) {
      return undefined
    }
    if (issue.rule === "unreadable-script") {
      const broken = loaded.scripts.map(({ body }) => jsonError(body.trim())).find(Boolean)
      return broken ? t(`code.problems.${broken.problem}`, { line: broken.line }) : issueBody(t, i18n, issue)
    }
    if (issue.rule === "two-prices" && page && page.sources.length >= 2) {
      const [first, second] = page.sources
      return t("code.twoPrices", {
        first: capitalize(sourceName(t, first)),
        firstPrice: priceText(i18n, first.value, first.currency),
        second: sourceName(t, second),
        secondPrice: priceText(i18n, second.value, second.currency),
        page: pageName
      })
    }
    return issueBody(t, i18n, issue)
  })()
  const report = loaded
    ? [
        t("code.report.page", { url: `${origin ?? ""}${loaded.page.path}` }),
        t("code.report.problem", { problem: `${title}. ${explanation ?? ""}` }),
        ...loaded.scripts.flatMap(({ source, body }) => [
          "",
          t("code.report.script", { source: sourceName(t, sourceRow(source)) }),
          body.trim()
        ])
      ].join("\n")
    : ""
  const copyReport = () => void navigator.clipboard.writeText(report).then(() => api.toast.show(t("toasts.copied")))

  let body: ComponentChildren = null
  if (code === "loading" || code === undefined) {
    body = (
      <s-stack direction="inline" gap="small-200" alignItems="center">
        <s-spinner accessibilityLabel={t("code.loading")} />
        <s-text color="subdued">{t("code.loading")}</s-text>
      </s-stack>
    )
  } else if (code === "failed") {
    body = <s-banner tone="critical">{t("code.failed")}</s-banner>
  } else if (issue) {
    body = (
      <s-stack gap="base">
        {explanation ? (
          <s-grid gridTemplateColumns="auto 1fr" gap="small-200" alignItems="start">
            <s-icon
              type={issue.severity === "error" ? "x-circle" : "alert-triangle"}
              tone={issue.severity === "error" ? "critical" : "warning"}
            />
            <s-text>{explanation}</s-text>
          </s-grid>
        ) : null}
        {code.scripts.map(({ source, body: script }, index) => (
          <ScriptPane
            key={index}
            label={
              code.scripts.length > 1
                ? t("code.sourceSent", { source: sourceName(t, sourceRow(source)) })
                : t("code.pageSent", { page: pageName })
            }
            issue={issue}
            body={script}
            value={page?.sources.find((other) => sameSource(source, other))?.value ?? null}
          />
        ))}
        <s-paragraph color="subdued">
          {appTitle ? t("code.fromApp", { app: appTitle }) : t("code.fixAll", { count: issue.pages.length })}
        </s-paragraph>
      </s-stack>
    )
  }

  // A theme's script is fixed in the code editor; another app's goes to that app's support as a report.
  let actions: ComponentChildren = null
  if (loaded && fromTheme && !appTitle) {
    actions = (
      <>
        <s-button slot="secondary-actions" icon="clipboard" onClick={copyReport}>
          {t("code.copyReport")}
        </s-button>
        <s-button slot="primary-action" variant="primary" href={codeEditorLink(themeId)}>
          {t("actions.openCodeEditor")}
        </s-button>
      </>
    )
  } else if (loaded) {
    actions = (
      <>
        <s-button slot="secondary-actions" commandFor={issueDialogIds.code} command="--hide">
          {t("code.close")}
        </s-button>
        <s-button slot="primary-action" variant="primary" icon="clipboard" onClick={copyReport}>
          {t("code.copyReport")}
        </s-button>
      </>
    )
  }

  return (
    <s-modal id={issueDialogIds.code} heading={title} size="large">
      {body}
      {actions}
    </s-modal>
  )
}

/** A script's source as the words take it. */
const sourceRow = (source: ScriptSource) => ({ kind: source.kind, app: source.kind === "app" ? source.app : null })

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

function ScriptPane({
  label,
  issue,
  body,
  value
}: {
  label: string
  issue: Pick<Issue, "rule">
  body: string
  value: string | null
}) {
  const lines = scriptLines(body)
  const marked = markedLines(issue, body, lines, value)
  const first = useRef<HTMLElement>(null)
  useEffect(() => {
    first.current?.scrollIntoView({ block: "nearest" })
  }, [body])
  const firstMarked = Math.min(...marked)
  return (
    <s-stack gap="small-200">
      <s-text type="strong">{label}</s-text>
      <s-box background="subdued" borderRadius="base" padding="small-200 base">
        <pre style={{ margin: 0, maxHeight: "320px", overflow: "auto", fontSize: "12px", lineHeight: "20px" }}>
          <code>
            {lines.map((line, index) => {
              const number = index + 1
              const text = (
                <>
                  <span aria-hidden="true" style={{ display: "inline-block", width: "3em", color: "#616161" }}>
                    {number}
                  </span>
                  {line}
                </>
              )
              return (
                <div key={number}>
                  {marked.has(number) ? (
                    <mark ref={number === firstMarked ? first : undefined} style={{ display: "block" }}>
                      {text}
                    </mark>
                  ) : (
                    text
                  )}
                </div>
              )
            })}
          </code>
        </pre>
      </s-box>
    </s-stack>
  )
}

export function AlertEmailDialog({
  t,
  email,
  storeEmail,
  onSave
}: {
  t: Translate
  email: string | null
  storeEmail: string
  onSave(email: string | null): Promise<void>
}) {
  const [value, setValue] = useState(email ?? "")
  const [error, setError] = useState<string>()
  const [saving, setSaving] = useState(false)
  const modal = useRef<HTMLElementTagNameMap["s-modal"]>(null)
  useEffect(() => setValue(email ?? ""), [email])
  const save = async () => {
    const trimmed = value.trim()
    if (trimmed !== "" && !isEmail(trimmed)) {
      setError(t("alerts.dialog.invalid"))
      return
    }
    setSaving(true)
    try {
      await onSave(trimmed === "" ? null : trimmed)
      modal.current?.hideOverlay()
    } finally {
      setSaving(false)
    }
  }
  return (
    <s-modal id={issueDialogIds.email} ref={modal} heading={t("alerts.dialog.heading")}>
      <s-email-field
        label={t("alerts.dialog.label")}
        value={value}
        placeholder={storeEmail}
        details={t("alerts.dialog.details", { email: storeEmail })}
        error={error}
        onInput={(event) => {
          setValue(event.currentTarget.value)
          setError(undefined)
        }}
      />
      <s-button slot="secondary-actions" commandFor={issueDialogIds.email} command="--hide">
        {t("alerts.dialog.cancel")}
      </s-button>
      <s-button slot="primary-action" variant="primary" loading={saving} onClick={() => void save()}>
        {t("alerts.dialog.save")}
      </s-button>
    </s-modal>
  )
}

export function HowChecksWorkDialog({ t, time }: { t: Translate; time: string }) {
  return (
    <s-modal id={issueDialogIds.how} heading={t("how.heading")}>
      <s-stack gap="base">
        <s-paragraph>{t("how.daily", { time })}</s-paragraph>
        <s-paragraph>{t("how.publish")}</s-paragraph>
        <s-paragraph>{t("how.results")}</s-paragraph>
      </s-stack>
      <s-button slot="primary-action" commandFor={issueDialogIds.how} command="--hide">
        {t("how.close")}
      </s-button>
    </s-modal>
  )
}
