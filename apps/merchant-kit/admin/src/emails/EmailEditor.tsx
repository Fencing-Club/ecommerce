// The editor for one of the app's emails: its subject and HTML body in Liquid, a live preview, a test send, and a reset
// to the app's default. Every email the app sends uses it; emailKinds.ts lists them. See docs/emails.md.
import { useEffect, useRef, useState } from "preact/hooks"
import type { Translate } from "../../../shared/PackPriceTable"
import type { AdminApi } from "../adminApi"
import type { Params } from "../router"
import { SaveBar } from "../SaveBar"
import { WorkerError } from "../workerApi"
import { type EmailKind, findEmailKind, valueInsert } from "./emailKinds"
import {
  type EmailTemplate,
  loadTemplate,
  previewTemplate,
  type Rendered,
  resetTemplate,
  saveTemplate,
  sendTestEmail,
  type TemplateProblem,
  TemplateProblemError
} from "./emailsApi"
import { previewDocument, sameTemplate } from "./preview"
import type { EditorHandle, TemplateCodeEditor } from "./TemplateCodeEditor"

const saveBarId = "email-save-bar"
const resetModalId = "reset-email"
const valuesPopoverId = "email-values"
const bodyLabelId = "email-body-label"
const bodyHelpId = "email-body-help"
/** How long the editor waits after the last keystroke before it renders the preview again. */
const previewDelayMs = 300
/** The width of a phone's screen, which the preview narrows to. */
const phoneWidth = 375

type Loaded = {
  saved: EmailTemplate
  custom: boolean
  defaultTemplate: EmailTemplate
  canSend: boolean
}

type PreviewVariant = { id: string; title: string }

export function EmailEditor({ api, params }: { api: AdminApi; params: Params }) {
  const t: Translate = (key, options) => api.i18n.translate(key, options)
  const kind = findEmailKind(params.kind)
  if (!kind) {
    return (
      <s-page heading={t("emails.heading")}>
        <s-link slot="breadcrumb-actions" href="/emails">
          {t("emails.heading")}
        </s-link>
        <s-banner tone="warning" heading={t("emails.missing.heading")}>
          {t("emails.missing.body")}
        </s-banner>
      </s-page>
    )
  }
  return <Editor api={api} t={t} kind={kind} />
}

function Editor({ api, t, kind }: { api: AdminApi; t: Translate; kind: EmailKind }) {
  const name = t(`emails.kinds.${kind.kind}.name`)
  const [loaded, setLoaded] = useState<Loaded>()
  const [loadFailed, setLoadFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [draft, setDraft] = useState<EmailTemplate>({ subject: "", html: "" })
  const [problem, setProblem] = useState<TemplateProblem>()
  const [rendered, setRendered] = useState<Rendered>()
  const [previewFailed, setPreviewFailed] = useState(false)
  const [previewAttempt, setPreviewAttempt] = useState(0)
  const [previewVariant, setPreviewVariant] = useState<PreviewVariant>()
  const [phone, setPhone] = useState(false)
  const [dark, setDark] = useState(false)
  const [saving, setSaving] = useState(false)
  const [resetting, setResetting] = useState(false)
  const [sendingTest, setSendingTest] = useState(false)
  const [CodeEditor, setCodeEditor] = useState<typeof TemplateCodeEditor>()
  const editorRef = useRef<EditorHandle>(null)
  const resetModalRef = useRef<HTMLElementTagNameMap["s-modal"]>(null)

  const dirty = loaded !== undefined && !sameTemplate(draft, loaded.saved)

  // The code editor is most of the page's script, so it loads apart from the rest of the app.
  useEffect(() => {
    void import("./TemplateCodeEditor").then(({ TemplateCodeEditor }) => setCodeEditor(() => TemplateCodeEditor))
  }, [])

  useEffect(() => {
    let current = true
    api.loading(true)
    loadTemplate(api, kind.kind)
      .then((answer) => {
        if (!current) {
          return
        }
        setLoaded({
          saved: answer.template,
          custom: answer.custom,
          defaultTemplate: answer.default,
          canSend: answer.canSend
        })
        setDraft(answer.template)
        setLoadFailed(false)
      })
      .catch(() => {
        if (current) {
          setLoadFailed(true)
        }
      })
      .finally(() => api.loading(false))
    return () => {
      current = false
    }
  }, [api, kind.kind, attempt])

  // The admin's save bar shows while the draft differs from what's saved, and keeps staff from leaving with it.
  useEffect(() => {
    if (dirty) {
      api.saveBar.show(saveBarId)
    } else {
      api.saveBar.hide(saveBarId)
    }
  }, [api, dirty])
  useEffect(() => () => api.saveBar.hide(saveBarId), [api])

  // The preview follows the draft a moment after staff stop typing. An answer that's no longer the latest is dropped.
  const ready = loaded !== undefined
  useEffect(() => {
    if (!ready) {
      return
    }
    const controller = new AbortController()
    const timer = setTimeout(() => {
      previewTemplate(api, kind.kind, draft, previewVariant?.id, controller.signal)
        .then((answer) => {
          setRendered(answer)
          setProblem(undefined)
          setPreviewFailed(false)
        })
        .catch((error: unknown) => {
          if (controller.signal.aborted) {
            return
          }
          if (error instanceof TemplateProblemError) {
            setProblem(error.problem)
          } else {
            setPreviewFailed(true)
          }
        })
    }, previewDelayMs)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [api, kind.kind, ready, draft, previewVariant?.id, previewAttempt])

  async function save() {
    if (!loaded || saving) {
      return
    }
    setSaving(true)
    try {
      // A draft that matches the default is the default, so it follows the app's later changes to it.
      const custom = !sameTemplate(draft, loaded.defaultTemplate)
      await (custom ? saveTemplate(api, kind.kind, draft) : resetTemplate(api, kind.kind))
      setLoaded({ ...loaded, saved: draft, custom })
      api.toast.show(t("emails.editor.saved"))
    } catch (error) {
      if (error instanceof TemplateProblemError) {
        setProblem(error.problem)
        api.toast.show(t("emails.editor.notSaved"), { isError: true })
      } else {
        api.toast.show(t("emails.editor.saveFailed"), { isError: true })
      }
    } finally {
      setSaving(false)
    }
  }

  async function reset() {
    if (!loaded) {
      return
    }
    setResetting(true)
    try {
      await resetTemplate(api, kind.kind)
      setLoaded({ ...loaded, saved: loaded.defaultTemplate, custom: false })
      setDraft(loaded.defaultTemplate)
      resetModalRef.current?.hideOverlay()
      api.toast.show(t("emails.editor.reset.done"))
    } catch {
      api.toast.show(t("emails.editor.reset.failed"), { isError: true })
    } finally {
      setResetting(false)
    }
  }

  async function sendTest() {
    setSendingTest(true)
    try {
      const { to } = await sendTestEmail(api, kind.kind, draft, previewVariant?.id)
      api.toast.show(t("emails.editor.test.sent", { email: to }))
    } catch (error) {
      if (error instanceof TemplateProblemError) {
        setProblem(error.problem)
        api.toast.show(t("emails.editor.test.problem"), { isError: true })
      } else if (error instanceof WorkerError && error.code === "too-many") {
        api.toast.show(t("emails.editor.test.tooMany"), { isError: true })
      } else if (error instanceof WorkerError && (error.code === "no-domain" || error.code === "unverified")) {
        if (loaded) {
          setLoaded({ ...loaded, canSend: false })
        }
      } else {
        api.toast.show(t("emails.editor.test.failed"), { isError: true })
      }
    } finally {
      setSendingTest(false)
    }
  }

  async function choosePreviewVariant() {
    const variant = await api.pickVariant()
    if (variant) {
      setPreviewVariant(variant)
    }
  }

  const breadcrumb = (
    <s-link slot="breadcrumb-actions" href="/emails">
      {t("emails.heading")}
    </s-link>
  )

  if (!loaded) {
    return (
      <s-page heading={name} inlineSize="large">
        {breadcrumb}
        {loadFailed ? (
          <s-banner tone="critical" heading={t("emails.editor.loadFailed")}>
            <s-button slot="secondary-actions" onClick={() => setAttempt((count) => count + 1)}>
              {t("tryAgain")}
            </s-button>
          </s-banner>
        ) : null}
      </s-page>
    )
  }

  const subjectProblem = problem?.part === "subject" ? problem : undefined
  const bodyProblem = problem && problem.part !== "subject" ? problem : undefined

  return (
    <s-page heading={name} inlineSize="large">
      {breadcrumb}
      {loaded.custom ? (
        <s-badge slot="accessory" tone="info">
          {t("emails.status.custom")}
        </s-badge>
      ) : null}
      <s-button
        slot="secondary-actions"
        onClick={() => void sendTest()}
        disabled={!loaded.canSend}
        loading={sendingTest}
      >
        {t("emails.editor.test.button")}
      </s-button>
      {loaded.custom ? (
        <s-button slot="secondary-actions" commandFor={resetModalId} command="--show">
          {t("emails.editor.reset.button")}
        </s-button>
      ) : null}

      <SaveBar
        id={saveBarId}
        t={t}
        saving={saving}
        onSave={() => void save()}
        onDiscard={() => setDraft(loaded.saved)}
        discardConfirmation
      />

      <s-stack gap="base">
        {loaded.canSend ? null : (
          <s-banner tone="warning" heading={t("emails.editor.noSender.heading")}>
            {t("emails.editor.noSender.body")}
            <s-button slot="secondary-actions" href="/settings">
              {t("emails.editor.noSender.action")}
            </s-button>
          </s-banner>
        )}

        <s-query-container>
          <s-grid
            gridTemplateColumns="@container (inline-size > 880px) minmax(0, 1fr) minmax(0, 1fr), minmax(0, 1fr)"
            gap="base"
            alignItems="start"
          >
            <s-section heading={t("emails.editor.template")}>
              <s-stack gap="base">
                <s-text-field
                  label={t("emails.editor.subject")}
                  value={draft.subject}
                  error={subjectProblem ? problemText(t, subjectProblem) : undefined}
                  onInput={(event) => setDraft({ ...draft, subject: event.currentTarget.value })}
                />
                <s-stack gap="small-200">
                  <s-stack direction="inline" justifyContent="space-between" alignItems="center" gap="small">
                    <s-text id={bodyLabelId} type="strong">
                      {t("emails.editor.body")}
                    </s-text>
                    <s-button variant="tertiary" icon="code" commandFor={valuesPopoverId}>
                      {t("emails.editor.values.button")}
                    </s-button>
                  </s-stack>
                  {bodyProblem ? (
                    <s-banner tone="critical" heading={problemHeading(t, bodyProblem)}>
                      {bodyProblem.error === "too-long" ? t("emails.editor.problem.tooLongBody") : bodyProblem.message}
                      {bodyProblem.line ? (
                        <s-button
                          slot="secondary-actions"
                          onClick={() => editorRef.current?.goTo(bodyProblem.line ?? 1, bodyProblem.column)}
                        >
                          {t("emails.editor.problem.goTo")}
                        </s-button>
                      ) : null}
                    </s-banner>
                  ) : null}
                  {CodeEditor ? (
                    <CodeEditor
                      value={draft.html}
                      onChange={(html) => setDraft((current) => ({ ...current, html }))}
                      onSave={() => void save()}
                      labelledBy={bodyLabelId}
                      describedBy={bodyHelpId}
                      values={kind.values.map((value) => value.name)}
                      problem={bodyProblem}
                      handleRef={editorRef}
                    />
                  ) : (
                    <s-box padding="large" border="base" borderRadius="base">
                      <s-spinner accessibilityLabel={t("emails.editor.loadingEditor")} />
                    </s-box>
                  )}
                  <s-text id={bodyHelpId} color="subdued">
                    {t("emails.editor.bodyHelp")}
                  </s-text>
                </s-stack>
              </s-stack>
            </s-section>

            <s-section heading={t("emails.editor.preview.heading")}>
              <s-stack gap="base">
                <s-stack direction="inline" justifyContent="space-between" alignItems="center" gap="small">
                  <s-stack direction="inline" alignItems="center" gap="small-200">
                    {kind.preview === "variant" ? (
                      <>
                        <s-text color="subdued">
                          {previewVariant
                            ? t("emails.editor.preview.variant", { title: previewVariant.title })
                            : t("emails.editor.preview.sample")}
                        </s-text>
                        <s-button variant="tertiary" onClick={() => void choosePreviewVariant()}>
                          {t("emails.editor.preview.choose")}
                        </s-button>
                        {previewVariant ? (
                          <s-button variant="tertiary" onClick={() => setPreviewVariant(undefined)}>
                            {t("emails.editor.preview.useSample")}
                          </s-button>
                        ) : null}
                      </>
                    ) : null}
                  </s-stack>
                  <s-button-group>
                    <s-press-button
                      icon="mobile"
                      pressed={phone}
                      accessibilityLabel={t("emails.editor.preview.phone")}
                      onClick={() => setPhone(!phone)}
                    />
                    <s-press-button
                      icon="moon"
                      pressed={dark}
                      accessibilityLabel={t("emails.editor.preview.dark")}
                      onClick={() => setDark(!dark)}
                    />
                  </s-button-group>
                </s-stack>

                {previewFailed ? (
                  <s-banner tone="critical" heading={t("emails.editor.preview.failed")}>
                    <s-button slot="secondary-actions" onClick={() => setPreviewAttempt((count) => count + 1)}>
                      {t("tryAgain")}
                    </s-button>
                  </s-banner>
                ) : null}

                {rendered ? (
                  <s-box border="base" borderRadius="base" overflow="hidden">
                    <s-box padding="small-200" paddingInline="base" background="subdued">
                      <s-grid gridTemplateColumns="auto minmax(0, 1fr)" columnGap="base" rowGap="small-400">
                        {rendered.from ? (
                          <>
                            <s-text color="subdued">{t("emails.editor.preview.from")}</s-text>
                            <s-text>{rendered.from}</s-text>
                          </>
                        ) : null}
                        <s-text color="subdued">{t("emails.editor.preview.subject")}</s-text>
                        <s-text type="strong">{rendered.subject}</s-text>
                      </s-grid>
                    </s-box>
                    <s-divider />
                    <s-box background={dark ? "strong" : "subdued"} padding="small-200">
                      <iframe
                        title={t("emails.editor.preview.frame")}
                        sandbox="allow-popups allow-popups-to-escape-sandbox"
                        srcDoc={previewDocument(rendered.html)}
                        style={{
                          display: "block",
                          inlineSize: phone ? `${phoneWidth}px` : "100%",
                          maxInlineSize: "100%",
                          blockSize: "min(70vh, 640px)",
                          marginInline: "auto",
                          border: 0,
                          colorScheme: dark ? "dark" : "light"
                        }}
                      />
                    </s-box>
                  </s-box>
                ) : (
                  <s-box padding="large">
                    <s-spinner accessibilityLabel={t("emails.editor.preview.loading")} />
                  </s-box>
                )}
              </s-stack>
            </s-section>
          </s-grid>
        </s-query-container>
      </s-stack>

      <s-popover id={valuesPopoverId}>
        <s-box padding="small-200" maxInlineSize="360px">
          <s-stack gap="small-400">
            {kind.values.map((value) => (
              <s-clickable
                key={value.name}
                padding="small-200"
                borderRadius="base"
                commandFor={valuesPopoverId}
                command="--hide"
                onClick={() => editorRef.current?.insert(valueInsert(value))}
              >
                <s-stack gap="small-500">
                  <s-text type="strong">
                    <code>{value.name}</code>
                  </s-text>
                  <s-text color="subdued">{t(`emails.kinds.${kind.kind}.values.${value.name}`)}</s-text>
                </s-stack>
              </s-clickable>
            ))}
          </s-stack>
        </s-box>
      </s-popover>

      <s-modal id={resetModalId} ref={resetModalRef} heading={t("emails.editor.reset.heading")}>
        <s-paragraph>{t("emails.editor.reset.body")}</s-paragraph>
        <s-button
          slot="primary-action"
          variant="primary"
          tone="critical"
          loading={resetting}
          onClick={() => void reset()}
        >
          {t("emails.editor.reset.confirm")}
        </s-button>
        <s-button slot="secondary-actions" commandFor={resetModalId} command="--hide">
          {t("emails.editor.reset.cancel")}
        </s-button>
      </s-modal>
    </s-page>
  )
}

/** Where a template problem is, as the heading of its message. */
function problemHeading(t: Translate, problem: TemplateProblem) {
  if (problem.error === "too-long") {
    return t("emails.editor.problem.tooLong")
  }
  return problem.line ? t("emails.editor.problem.atLine", { line: problem.line }) : t("emails.editor.problem.liquid")
}

/** A template problem in one line, for a field's error. */
function problemText(t: Translate, problem: TemplateProblem) {
  return problem.error === "too-long" ? t("emails.editor.problem.tooLong") : problem.message
}
