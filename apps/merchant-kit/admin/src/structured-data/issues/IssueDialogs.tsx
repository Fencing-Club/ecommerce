// The Issues page's dialogs: View code, which shows what a page sent with the problem line marked and the theme's
// Liquid that wrote it; the alert email; and how checks work. See docs/structured-data-issues-page.md.
import type { ComponentChildren } from "preact"
import { useEffect, useRef, useState } from "preact/hooks"
import type { Issue } from "../../../../shared/issueReport"
import { type FindingCode, isEmail } from "../../../../shared/issuesApi"
import { jsonError } from "../../../../shared/jsonSyntax"
import type { ScriptSource } from "../../../../shared/pageMarkup"
import type { ThemeFile } from "../../../../shared/themeFiles"
import { liquidScripts, writingLines, writingScript } from "../../../../shared/themeScripts"
import type { AdminApi } from "../../adminApi"
import { liveThemeFiles } from "../../themeFiles"
import { appName, codeEditorLink, issueBody, issueTitle, priceText, sourceName, themeName } from "./issueWords"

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

/**
 * The Liquid in a theme file that wrote a script, with the lines that wrote the marked ones: for a script JSON can't
 * read, the line that wrote where it stops. Undefined when the file doesn't write the script any more.
 */
export function liquidFor(issue: Pick<Issue, "rule">, body: string, file: ThemeFile, value: string | null) {
  const script = writingScript(body, liquidScripts(file))
  if (!script) {
    return undefined
  }
  const marked = new Set<number>()
  if (issue.rule === "unreadable-script") {
    const error = jsonError(body.trim())
    const line = error ? body.trim().split(/\r?\n/)[error.line - 1] : undefined
    if (error && line !== undefined) {
      writingLines(script, line, error.column).forEach((number) => marked.add(number))
    }
  } else {
    const lines = scriptLines(body)
    for (const number of markedLines(issue, body, lines, value)) {
      writingLines(script, lines[number - 1] ?? "").forEach((each) => marked.add(each))
    }
  }
  return { script, marked }
}

const sameSource = (a: ScriptSource, b: { kind: string; app: string | null }) =>
  a.kind === b.kind && (a.kind !== "app" || a.app === b.app)

type CodeState = FindingCode | "loading" | "failed" | undefined

/** The theme files that wrote a finding's scripts, each once. */
const scriptFiles = (code: FindingCode | undefined) => [
  ...new Set(code?.scripts.flatMap(({ source, file }) => (source.kind === "theme" && file ? [file] : [])) ?? [])
]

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

  // The theme's files are read from the live theme as the dialog opens, so the Liquid shown is today's.
  const [files, setFiles] = useState<ReadonlyMap<string, string>>(new Map())
  useEffect(() => {
    setFiles(new Map())
    const wanted = scriptFiles(loaded)
    if (wanted.length === 0) {
      return undefined
    }
    let current = true
    liveThemeFiles(api.query, wanted).then(
      (theme) => current && setFiles(new Map(theme.files.map(({ filename, content }) => [filename, content]))),
      () => undefined
    )
    return () => {
      current = false
    }
  }, [api, loaded])

  const scripts = (issue && loaded?.scripts) ?? []
  const panes = scripts.map((script) => {
    const value = page?.sources.find((other) => sameSource(script.source, other))?.value ?? null
    const content = script.file ? files.get(script.file) : undefined
    const liquid =
      issue && script.file && content !== undefined
        ? liquidFor(issue, script.body, { filename: script.file, content }, value)
        : undefined
    const name =
      script.source.kind === "theme"
        ? themeName(t, i18n, script.file ? [script.file] : [])
        : sourceName(t, sourceRow(script.source))
    return { ...script, value, liquid, name }
  })
  // One Liquid line behind the problem is named in the explanation too.
  const pinned = panes.flatMap(({ liquid }) =>
    liquid && liquid.marked.size === 1 ? [{ file: liquid.script.file, line: Math.min(...liquid.marked) }] : []
  )
  const themeLine = pinned.length === 1 && pinned[0] ? t("code.themeLine", pinned[0]) : undefined

  const explanation = (() => {
    if (!issue || !loaded) {
      return undefined
    }
    if (issue.rule === "unreadable-script") {
      const broken = loaded.scripts.map(({ body }) => jsonError(body.trim())).find(Boolean)
      return broken
        ? t(`code.problems.${broken.problem}`, { line: broken.line, key: broken.key ?? "" })
        : issueBody(t, i18n, issue)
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
  const explained = [explanation, themeLine].filter(Boolean).join(" ")
  const report = loaded
    ? [
        t("code.report.page", { url: `${origin ?? ""}${loaded.page.path}` }),
        t("code.report.problem", { problem: `${title}. ${explained}` }),
        ...panes.flatMap(({ name, body }) => ["", t("code.report.script", { source: name }), body.trim()])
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
        {explained ? (
          <s-grid gridTemplateColumns="auto 1fr" gap="small-200" alignItems="start">
            <s-icon
              type={issue.severity === "error" ? "x-circle" : "alert-triangle"}
              tone={issue.severity === "error" ? "critical" : "warning"}
            />
            <s-text>{explained}</s-text>
          </s-grid>
        ) : null}
        {panes.map(({ name, body: script, value, liquid }, index) => {
          const lines = scriptLines(script)
          return (
            <s-stack key={index} gap="base">
              <CodePane
                label={
                  panes.length > 1 ? t("code.sourceSent", { source: name }) : t("code.pageSent", { page: pageName })
                }
                lines={lines}
                start={1}
                marked={markedLines(issue, script, lines, value)}
              />
              {liquid ? (
                <CodePane
                  label={fileLines(t, liquid.script.file, liquid.script.line, liquid.script.lines.length)}
                  lines={liquid.script.lines}
                  start={liquid.script.line}
                  marked={liquid.marked}
                />
              ) : null}
            </s-stack>
          )
        })}
        <s-paragraph color="subdued">
          {appTitle ? t("code.fromApp", { app: appTitle }) : t("code.fixAll", { count: issue.pages.length })}
        </s-paragraph>
      </s-stack>
    )
  }

  // A theme's script is fixed in the code editor, at the file that wrote it; another app's goes to that app's support
  // as a report.
  let actions: ComponentChildren = null
  if (loaded && fromTheme && !appTitle) {
    actions = (
      <>
        <s-button slot="secondary-actions" icon="clipboard" onClick={copyReport}>
          {t("code.copyReport")}
        </s-button>
        <s-button slot="primary-action" variant="primary" href={codeEditorLink(themeId, scriptFiles(loaded)[0])}>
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

/** A theme file's lines as a label, such as "sections/main-product.liquid, lines 554 to 597". */
const fileLines = (t: Translate, file: string, line: number, count: number) =>
  count > 1 ? t("code.fileLines", { file, first: line, last: line + count - 1 }) : t("code.fileLine", { file, line })

/**
 * Lines of code numbered from `start`, with the marked ones highlighted. The pane scrolls itself to the first of them,
 * leaving the dialog where it is, so the explanation above stays in view.
 */
function CodePane({
  label,
  lines,
  start,
  marked
}: {
  label: string
  lines: readonly string[]
  start: number
  marked: ReadonlySet<number>
}) {
  const pane = useRef<HTMLPreElement>(null)
  const first = useRef<HTMLElement>(null)
  const text = lines.join("\n")
  useEffect(() => {
    const box = pane.current
    const line = first.current
    if (box && line) {
      box.scrollTo({ top: line.offsetTop - (box.clientHeight - line.offsetHeight) / 2 })
    }
  }, [text])
  const firstMarked = Math.min(...marked)
  const width = `${String(start + lines.length - 1).length + 2}ch`
  return (
    <s-stack gap="small-200">
      <s-text type="strong">{label}</s-text>
      <s-box background="subdued" borderRadius="base" padding="small-200 base">
        <pre
          ref={pane}
          style={{
            position: "relative",
            margin: 0,
            maxHeight: "320px",
            overflow: "auto",
            fontSize: "12px",
            lineHeight: "20px"
          }}
        >
          <code>
            {lines.map((line, index) => {
              const number = start + index
              const numbered = (
                <>
                  <span aria-hidden="true" style={{ display: "inline-block", width, color: "#616161" }}>
                    {number}
                  </span>
                  {line}
                </>
              )
              return (
                <div key={number}>
                  {marked.has(number) ? (
                    <mark ref={number === firstMarked ? first : undefined} style={{ display: "block" }}>
                      {numbered}
                    </mark>
                  ) : (
                    numbered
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
