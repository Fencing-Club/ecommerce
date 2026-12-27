// The editor for one of the app's emails: its subject and HTML body in Liquid, the variables it can print, a live
// preview, a test send, and a way back to the app's default. Every email the app sends uses it; emailKinds.ts lists
// them. The design is the Email template editor area of the Merchant Kit Pen page. See docs/emails.md.
import "./emailEditor.css"
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks"
import { readableColors, readEmailColors } from "../../../shared/emailColors"
import { type TemplatePart, type TemplateProblem, variableName } from "../../../shared/emailKinds"
import type { Translate } from "../../../shared/translate"
import type { AdminApi } from "../adminApi"
import type { Params } from "../router"
import { SaveBar } from "../SaveBar"
import { SectionSwitcher } from "../SectionSwitcher"
import { useMediaQuery } from "../useMediaQuery"
import { WorkerError } from "../workerApi"
import { EmailColorsCard } from "./EmailColorsCard"
import { type EditorKind, findEmailKind, variableInsert } from "./emailKinds"
import { type Device, EmailPreview } from "./EmailPreview"
import {
  type EmailTemplate,
  type LoadedTemplate,
  loadRecent,
  loadTemplate,
  previewTemplate,
  type RecentSource,
  type Rendered,
  saveTemplate,
  sendTestEmail,
  TemplateChangedError,
  TemplateProblemsError
} from "./emailsApi"
import { MergeTemplatePicker } from "./MergeTemplatePicker"
import { sameTemplate } from "./preview"
import { problemIn, problemMessage } from "./problems"
import type { EditorHandle, TemplateCodeEditor } from "./TemplateCodeEditor"
import { VariablesCard } from "./VariablesCard"

const saveBarId = "email-save-bar"
const ids = {
  subjectLabel: "email-subject-label",
  subjectError: "email-subject-error",
  bodyLabel: "email-body-label",
  bodyHelp: "email-body-help",
  bodyError: "email-body-error",
  editPanel: "email-editor-view-edit-panel",
  previewPanel: "email-editor-view-preview-panel"
}
/** Where the editor and preview sit side by side; emailEditor.css lays them out at the same width. */
const wideEditor = "(min-width: 960px)"
/** How long the preview waits after the last keystroke before it renders again. */
const previewDelayMs = 400
/** How long after the last keystroke a problem shows, so staff aren't told off mid-word. */
const problemDelayMs = 1000

/** What phones show: the editor or the preview. */
type View = "edit" | "preview"

type Loaded = {
  saved: EmailTemplate
  custom: boolean
  /** When the shop saved the version a save replaces: the one loaded, or a later one a save ran into. */
  updatedAt: number | null
  brandStatus?: LoadedTemplate["brandStatus"]
  starters?: EmailTemplate[]
  defaultTemplate: EmailTemplate
}

export function EmailEditor({ api, params }: { api: AdminApi; params: Params }) {
  const t: Translate = (key, options) => api.i18n.translate(key, options)
  const kind = findEmailKind(params.kind)
  if (!kind) {
    return (
      <s-page heading={t("emails.missing.heading")}>
        <s-banner tone="warning">{t("emails.missing.body")}</s-banner>
      </s-page>
    )
  }
  return <Editor api={api} t={t} kind={kind} />
}

function Editor({ api, t, kind }: { api: AdminApi; t: Translate; kind: EditorKind }) {
  const words = `emails.kinds.${kind.kind}`
  const name = t(`${words}.name`)
  const wide = useMediaQuery(wideEditor)
  const [loaded, setLoaded] = useState<Loaded>()
  const [loadFailed, setLoadFailed] = useState(false)
  const [previous, remember] = useState<EmailTemplate>()
  const [draft, setDraft] = useState<EmailTemplate>({ subject: "", html: "" })
  const [problems, setProblems] = useState<readonly TemplateProblem[]>([])
  const [rendered, setRendered] = useState<Rendered>()
  const [previewFailed, setPreviewFailed] = useState(false)
  const [previewAttempt, setPreviewAttempt] = useState(0)
  const [source, setSource] = useState(kind.samples[0] ?? "")
  const [recent, setRecent] = useState<readonly RecentSource[]>([])
  const [picked, setPicked] = useState<RecentSource>()
  const [device, setDevice] = useState<Device>("desktop")
  const [dark, setDark] = useState(false)
  const [view, setView] = useState<View>("edit")
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<"failed" | "changed">()
  const [sendingTest, setSendingTest] = useState(false)
  const [announcement, setAnnouncement] = useState("")
  const [CodeEditor, setCodeEditor] = useState<typeof TemplateCodeEditor>()
  const subjectRef = useRef<EditorHandle>(null)
  const bodyRef = useRef<EditorHandle>(null)
  /** The editor that last had focus, where Insert puts a variable. */
  const lastEditorRef = useRef<TemplatePart>()
  /** When staff last typed, which a problem waits on before it shows. */
  const lastEditRef = useRef(0)
  const problemTimerRef = useRef<ReturnType<typeof setTimeout>>()

  const dirty = loaded !== undefined && !sameTemplate(draft, loaded.saved)
  const colors = readEmailColors(draft.html)
  const lowContrast = !!colors && (!readableColors(colors.light) || !readableColors(colors.dark))
  const ready = loaded !== undefined
  const switcher = useRef<HTMLDivElement>(null)

  // Keep the editor's panel shortcuts on the buttons only. The compact picker handles its own keys.
  useLayoutEffect(() => {
    const buttons = switcher.current?.querySelectorAll("s-button")
    if (!buttons) {
      return
    }
    const move = (event: KeyboardEvent) => {
      const other = event.currentTarget === buttons[0] ? 1 : 0
      const next = { Home: 0, End: 1, ArrowLeft: other, ArrowRight: other }[event.key]
      if (next !== undefined) {
        event.preventDefault()
        buttons[next]?.focus()
        setView(next === 0 ? "edit" : "preview")
      }
    }
    buttons.forEach((button, index) => {
      button.setAttribute("aria-controls", index === 0 ? ids.editPanel : ids.previewPanel)
      button.addEventListener("keydown", move)
    })
    return () => buttons.forEach((button) => button.removeEventListener("keydown", move))
  }, [wide, ready])

  // The code editor is most of the page's script, so it loads apart from the rest of the app.
  useEffect(() => {
    void import("./TemplateCodeEditor").then(({ TemplateCodeEditor }) => setCodeEditor(() => TemplateCodeEditor))
  }, [])

  useEffect(() => {
    let current = true
    api.loading(true)
    loadTemplate(api, kind.kind)
      .then((answer) => {
        if (current) {
          setLoaded({
            saved: answer.template,
            custom: answer.custom,
            updatedAt: answer.updatedAt,
            starters: answer.starters,
            brandStatus: answer.brandStatus,
            defaultTemplate: answer.default
          })
          setDraft(answer.template)
        }
      })
      .catch(() => {
        if (current) {
          setLoadFailed(true)
        }
      })
      .finally(() => api.loading(false))
    // The recent data fills its group in the preview's list when it comes; without it, the group stays hidden.
    loadRecent(api, kind.kind)
      .then((answer) => {
        if (current) {
          setRecent(answer)
        }
      })
      .catch(() => undefined)
    return () => {
      current = false
    }
  }, [api, kind.kind])

  useEffect(() => () => clearTimeout(problemTimerRef.current), [])

  function goToProblem(next: readonly TemplateProblem[]) {
    const [first] = next
    if (!first) {
      return
    }
    setView("edit")
    if (first.part === "subject") {
      subjectRef.current?.focus()
    } else {
      bodyRef.current?.goTo(first.line, first.column)
    }
  }

  /**
   * Shows problems as soon as staff have paused typing. Save and Send test show them at once and go to the first,
   * rather than going ahead.
   */
  function showProblems(next: readonly TemplateProblem[], { now = false, focus = false } = {}) {
    clearTimeout(problemTimerRef.current)
    const wait = now ? 0 : Math.max(0, lastEditRef.current + problemDelayMs - Date.now())
    const show = () => {
      setProblems(next)
      if (focus) {
        goToProblem(next)
      }
    }
    if (wait === 0) {
      show()
    } else {
      problemTimerRef.current = setTimeout(show, wait)
    }
  }

  // The preview follows the draft a moment after staff stop typing. An answer that's no longer the latest is dropped.
  useEffect(() => {
    if (!ready) {
      return
    }
    const controller = new AbortController()
    const timer = setTimeout(() => {
      previewTemplate(api, kind.kind, draft, source, controller.signal)
        .then((answer) => {
          setRendered(answer)
          setPreviewFailed(false)
          showProblems([], { now: true })
          if (answer.source !== source) {
            setSource(answer.source)
          }
        })
        .catch((error: unknown) => {
          if (controller.signal.aborted) {
            return
          }
          if (error instanceof TemplateProblemsError) {
            showProblems(error.problems)
          } else {
            setPreviewFailed(true)
          }
        })
    }, previewDelayMs)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [api, kind.kind, ready, draft, source, previewAttempt])

  function edit(part: TemplatePart, text: string) {
    lastEditRef.current = Date.now()
    setDraft((current) => ({ ...current, [part]: text }))
  }

  async function save() {
    if (!loaded || saving || lowContrast) {
      return
    }
    setSaving(true)
    setSaveError(undefined)
    try {
      const answer = await saveTemplate(api, kind.kind, draft, loaded.updatedAt)
      remember(undefined)
      setLoaded({ ...loaded, saved: draft, custom: answer.custom, updatedAt: answer.updatedAt })
      setProblems([])
    } catch (error) {
      if (error instanceof TemplateProblemsError) {
        showProblems(error.problems, { now: true, focus: true })
      } else if (error instanceof TemplateChangedError) {
        // The next save replaces the version saved since, which staff have now been told about.
        setLoaded({ ...loaded, updatedAt: error.updatedAt })
        setSaveError("changed")
      } else {
        setSaveError("failed")
      }
    } finally {
      setSaving(false)
    }
  }

  function discard() {
    if (loaded) {
      remember(undefined)
      setDraft(loaded.saved)
      setProblems([])
      setSaveError(undefined)
    }
  }

  function resetToDefault() {
    if (!loaded) {
      return
    }
    if (kind.kind === "order-merge") {
      remember(draft)
    }
    setDraft(loaded.defaultTemplate)
    setProblems([])
    setView("edit")
    subjectRef.current?.focus()
    setAnnouncement(t("emails.editor.reset.announce"))
  }

  async function sendTest() {
    if (sendingTest || lowContrast || !rendered?.testRecipient) {
      return
    }
    setSendingTest(true)
    try {
      const { to } = await sendTestEmail(api, kind.kind, draft, source, rendered.testRecipient)
      api.toast.show(t("emails.editor.test.sent", { email: to }))
    } catch (error) {
      if (error instanceof TemplateProblemsError) {
        showProblems(error.problems, { now: true, focus: true })
      } else if (error instanceof WorkerError && error.code === "too-many") {
        api.toast.show(t("emails.editor.test.tooMany"), { isError: true })
      } else {
        api.toast.show(t("emails.editor.test.failed"), { isError: true })
      }
    } finally {
      setSendingTest(false)
    }
  }

  async function pickVariant() {
    const variant = await api.pickVariant()
    if (variant) {
      const choice = { id: `variant:${variant.id}`, label: variant.title }
      setPicked(choice)
      setSource(choice.id)
    }
  }

  function insert(expression: string) {
    const text = variableInsert({ expression })
    setView("edit")
    if (lastEditorRef.current === "subject") {
      subjectRef.current?.insert(text)
    } else if (lastEditorRef.current === "html") {
      bodyRef.current?.insert(text)
    } else {
      bodyRef.current?.goTo()
      bodyRef.current?.insert(text)
    }
  }

  const back = <s-link slot="breadcrumb-actions" href={kind.back} accessibilityLabel={t(`${words}.back`)} />

  if (!loaded) {
    return (
      <s-page heading={name} inlineSize="large">
        {back}
        {loadFailed ? (
          <s-banner tone="critical" heading={t("emails.editor.loadFailed.heading")}>
            {t("emails.editor.loadFailed.body")}
          </s-banner>
        ) : (
          <LoadingCards t={t} />
        )}
      </s-page>
    )
  }

  const subjectProblem = problemIn(problems, "subject")
  const bodyProblem = problemIn(problems, "html")
  const variables = kind.variables.map(({ expression }) => variableName(expression))
  const showReset = (loaded.custom || kind.kind === "order-merge") && !sameTemplate(draft, loaded.defaultTemplate)

  const template = (
    <s-stack gap="base">
      {/<img\b[^>]*\bsrc\s*=\s*["']?https?:|url\(\s*["']?https?:/i.test(draft.html) && (
        <s-banner tone="warning" heading={t("emails.fixedImage")} />
      )}
      <EmailColorsCard
        t={t}
        brand={loaded.brandStatus}
        html={draft.html}
        original={loaded.defaultTemplate.html}
        dark={dark}
        onDark={setDark}
        onChange={(html) => edit("html", html)}
        disabled={saving}
      />
      <s-section heading={t("emails.editor.template")}>
        <s-stack gap="base">
          <s-stack gap="small-300">
            <s-text id={ids.subjectLabel} type="strong">
              {t("emails.editor.subject")}
            </s-text>
            {CodeEditor ? (
              <CodeEditor
                singleLine
                value={draft.subject}
                onChange={(text) => edit("subject", text)}
                onSave={() => void save()}
                onFocus={() => {
                  lastEditorRef.current = "subject"
                }}
                labelledBy={ids.subjectLabel}
                describedBy={subjectProblem ? ids.subjectError : undefined}
                invalid={subjectProblem !== undefined}
                variables={variables}
                handleRef={subjectRef}
              />
            ) : (
              <EditorPlaceholder t={t} />
            )}
            <FieldError
              id={ids.subjectError}
              message={subjectProblem && problemMessage(t, kind.kind, subjectProblem)}
            />
          </s-stack>
          <s-stack gap="small-300">
            <s-text id={ids.bodyLabel} type="strong">
              {t("emails.editor.body")}
            </s-text>
            {CodeEditor ? (
              <CodeEditor
                value={draft.html}
                onChange={(text) => edit("html", text)}
                onSave={() => void save()}
                onFocus={() => {
                  lastEditorRef.current = "html"
                }}
                labelledBy={ids.bodyLabel}
                describedBy={bodyProblem ? `${ids.bodyError} ${ids.bodyHelp}` : ids.bodyHelp}
                invalid={bodyProblem !== undefined}
                variables={variables}
                problem={bodyProblem}
                handleRef={bodyRef}
              />
            ) : (
              <EditorPlaceholder t={t} />
            )}
            <FieldError id={ids.bodyError} message={bodyProblem && problemMessage(t, kind.kind, bodyProblem)} />
            <s-text id={ids.bodyHelp} color="subdued">
              {t("emails.editor.bodyHelp")}
            </s-text>
          </s-stack>
        </s-stack>
      </s-section>
      <VariablesCard t={t} kind={kind} printed={rendered?.printed} wide={wide} onInsert={insert} />
    </s-stack>
  )

  const preview = (
    <EmailPreview
      t={t}
      kind={kind}
      recent={recent}
      picked={picked}
      source={source}
      onSource={setSource}
      onPick={() => void pickVariant()}
      rendered={rendered}
      paused={problems.length > 0}
      failed={previewFailed}
      onRetry={() => setPreviewAttempt((count) => count + 1)}
      device={device}
      onDevice={setDevice}
      dark={dark}
      onDark={setDark}
      capHeight={wide}
    />
  )

  return (
    <s-page heading={name} inlineSize="large">
      {back}
      <s-badge slot="accessory" tone={loaded.custom ? "info" : "neutral"}>
        {t(loaded.custom ? "emails.status.custom" : "emails.status.default")}
      </s-badge>
      {loaded.starters && (
        <MergeTemplatePicker
          t={t}
          templates={loaded.starters}
          draft={draft}
          busy={saving}
          preview={(template, signal) => previewTemplate(api, kind.kind, template, "sample", signal)}
          replace={(template) => {
            remember(draft)
            setDraft(template)
            setProblems([])
            setSaveError(undefined)
            setView("edit")
            setAnnouncement("Template applied to your draft.")
          }}
        />
      )}
      {previous && (
        <s-button
          slot="secondary-actions"
          disabled={saving}
          onClick={() => {
            setDraft(previous)
            remember(undefined)
            setProblems([])
            setSaveError(undefined)
            setAnnouncement("Previous draft restored.")
          }}
        >
          Undo replacement
        </s-button>
      )}
      {showReset &&
        (kind.kind === "order-merge" ? (
          <>
            <s-button slot="secondary-actions" commandFor="reset-merge-email" disabled={saving}>
              {t("emails.editor.reset.button")}
            </s-button>
            <s-modal id="reset-merge-email" heading="Reset the email draft?">
              <s-paragraph>
                The default subject and message will replace your draft. Your saved email stays in use until you save.
                You can undo this change.
              </s-paragraph>
              <s-button slot="secondary-actions" commandFor="reset-merge-email" command="--hide">
                Cancel
              </s-button>
              <s-button
                slot="primary-action"
                variant="primary"
                commandFor="reset-merge-email"
                command="--hide"
                onClick={resetToDefault}
              >
                Reset draft
              </s-button>
            </s-modal>
          </>
        ) : (
          <s-button slot="secondary-actions" onClick={resetToDefault}>
            {t("emails.editor.reset.button")}
          </s-button>
        ))}
      <s-button
        slot="secondary-actions"
        onClick={() => void sendTest()}
        disabled={!rendered?.testRecipient || previewFailed || lowContrast}
        loading={sendingTest}
      >
        {t("emails.editor.test.button")}
      </s-button>

      <SaveBar
        id={saveBarId}
        api={api}
        dirty={dirty}
        disabled={lowContrast}
        saving={saving}
        onSave={() => void save()}
        onDiscard={discard}
        discardConfirmation
      />

      {rendered?.testRecipient && (
        <s-text color="subdued">{t("emails.editor.test.recipient", { email: rendered.testRecipient })}</s-text>
      )}
      <div aria-live="polite" className="visually-hidden">
        {announcement}
      </div>

      <s-stack gap="base">
        {saveError === "failed" ? <s-banner tone="critical" heading={t("emails.editor.saveFailed")} /> : null}
        {saveError === "changed" ? (
          <s-banner tone="warning" heading={t("emails.editor.changed.heading")}>
            {t("emails.editor.changed.body")}
          </s-banner>
        ) : null}

        {!wide && (
          <div ref={switcher}>
            <SectionSwitcher<View>
              label={t("emails.editor.view.label")}
              selected={view}
              selectedLabel={(section) => t("emails.editor.view.selected", { section })}
              onSelect={setView}
              options={[
                { id: "edit", label: t("emails.editor.view.edit") },
                { id: "preview", label: t("emails.editor.view.preview") }
              ]}
            />
          </div>
        )}
        {/* Keep both editors mounted across view and viewport changes to preserve history and cursor position. */}
        <div className="email-editor__columns">
          <section id={ids.editPanel} aria-label={t("emails.editor.view.edit")} hidden={!wide && view !== "edit"}>
            {template}
          </section>
          <section
            id={ids.previewPanel}
            className="email-editor__preview"
            aria-label={t("emails.editor.view.preview")}
            hidden={!wide && view !== "preview"}
          >
            {preview}
          </section>
        </div>
      </s-stack>
    </s-page>
  )
}

/** A field's error under it, announced politely as it appears. */
function FieldError({ id, message }: { id: string; message: string | undefined }) {
  return (
    <div id={id} aria-live="polite">
      {message ? (
        <s-stack direction="inline" alignItems="center" gap="small-300">
          <s-icon type="alert-circle" tone="critical" />
          <s-text tone="critical">{message}</s-text>
        </s-stack>
      ) : null}
    </div>
  )
}

function EditorPlaceholder({ t }: { t: Translate }) {
  return (
    <s-box padding="large" border="base" borderRadius="base">
      <s-spinner accessibilityLabel={t("emails.editor.loadingEditor")} />
    </s-box>
  )
}

/** The cards' outline while the email loads. */
function LoadingCards({ t }: { t: Translate }) {
  const bar = (inlineSize: `${number}%`, blockSize: `${number}px` = "12px") => (
    <s-box inlineSize={inlineSize} blockSize={blockSize} background="strong" borderRadius="base" />
  )
  return (
    <div className="email-editor__columns" aria-busy="true" aria-label={t("emails.editor.loading")}>
      <s-section>
        <s-stack gap="base">
          {bar("30%")}
          {bar("100%", "32px")}
          {bar("40%")}
          {bar("100%", "160px")}
        </s-stack>
      </s-section>
      <s-section>
        <s-stack gap="base">
          {bar("25%")}
          {bar("100%", "48px")}
          {bar("100%", "200px")}
        </s-stack>
      </s-section>
    </div>
  )
}
