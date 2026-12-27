import { useRef, useState } from "preact/hooks"
import type { Translate } from "../../../shared/translate"
import {
  maxDetailLength,
  maxTextLength,
  type TrustSignal,
  type TrustSignalTranslation,
  translationProblems,
  translationState
} from "../../../shared/trustSignals"
import type { ShopLocale } from "./trustSignalsApi"

const translationModalId = "trust-signal-translation"

type TranslationsProps = {
  t: Translate
  draft: TrustSignal
  locales: readonly ShopLocale[]
  onChange(code: string, translation: TrustSignalTranslation): void
}

const translationStatus = {
  current: { tone: "success", label: "translated", action: "editAction", accessibleName: "editNamed" },
  outdated: { tone: "warning", label: "outdated", action: "updateAction", accessibleName: "updateNamed" },
  missing: { tone: "neutral", label: "missing", action: "translateAction", accessibleName: "translateNamed" }
} as const

/** Each published language's translation, and a dialog to write or update one against the default language's text. */
export function TranslationsSection({ t, draft, locales, onChange }: TranslationsProps) {
  const modal = useRef<HTMLElementTagNameMap["s-modal"]>(null)
  const primary = locales.find((each) => each.primary)
  const others = locales.filter((each) => !each.primary)
  const [editing, setEditing] = useState<{
    code: string
    text: string
    detail: string
    tried: boolean
  }>()
  const language = primary?.name ?? ""
  const current = editing ? draft.translations[editing.code] : undefined
  const state = editing ? translationState(draft, editing.code) : "missing"
  const problems = editing
    ? translationProblems(draft, {
        text: editing.text,
        detail: editing.detail,
        sourceText: "",
        sourceDetail: ""
      })
    : []
  const problemFor = (field: "text" | "detail") => {
    const problem = editing?.tried ? problems.find((each) => each.field === field) : undefined
    return problem
      ? t("problem.translationValue", {
          token: problem.name.includes(".") ? "{{ " + problem.name + " }}" : `{${problem.name}}`
        })
      : undefined
  }
  const editingName = others.find((each) => each.locale === editing?.code)?.name ?? ""

  return (
    <section className="trust-card">
      <h2>{t("translations.heading")}</h2>
      <s-paragraph color="subdued">{t("translations.help", { language })}</s-paragraph>
      <s-stack gap="none">
        {others.map(({ locale: code, name }) => {
          const status = translationStatus[translationState(draft, code)]
          return (
            <s-box key={code} paddingBlock="small-300">
              <s-grid gridTemplateColumns="1fr auto" gap="small-200" alignItems="center">
                <s-stack direction="inline" gap="small-200" alignItems="center">
                  <s-text type="strong">{name}</s-text>
                  <s-badge tone={status.tone}>{t(`translations.${status.label}`)}</s-badge>
                </s-stack>
                <s-button
                  commandFor={translationModalId}
                  command="--show"
                  accessibilityLabel={t(`translations.${status.accessibleName}`, { language: name })}
                  onClick={() => {
                    const saved = draft.translations[code]
                    setEditing({
                      code,
                      text: saved?.text ?? "",
                      detail: saved?.detail ?? "",
                      tried: false
                    })
                  }}
                >
                  {t(`translations.${status.action}`)}
                </s-button>
              </s-grid>
            </s-box>
          )
        })}
      </s-stack>

      <s-modal
        id={translationModalId}
        ref={modal}
        heading={
          state === "outdated"
            ? t("translations.updateTitle", { language: editingName })
            : t("translations.editTitle", { language: editingName })
        }
      >
        {editing ? (
          <s-stack gap="base">
            <s-stack gap="small-200">
              <s-text-field
                label={t("translations.sentenceLabel")}
                value={editing.text}
                maxLength={maxTextLength}
                error={problemFor("text")}
                onInput={(event) => setEditing({ ...editing, text: event.currentTarget.value })}
              />
              <SourceLines
                t={t}
                language={language}
                now={draft.text}
                then={state === "outdated" ? current?.sourceText : undefined}
              />
            </s-stack>
            <s-stack gap="small-200">
              <s-text-field
                label={t("translations.detailLabel")}
                value={editing.detail}
                maxLength={maxDetailLength}
                error={problemFor("detail")}
                onInput={(event) => setEditing({ ...editing, detail: event.currentTarget.value })}
              />
              {draft.detail ? (
                <SourceLines
                  t={t}
                  language={language}
                  now={draft.detail}
                  then={state === "outdated" ? current?.sourceDetail : undefined}
                />
              ) : null}
            </s-stack>
            <s-text color="subdued">{t("translations.valuesHelp")}</s-text>
          </s-stack>
        ) : null}
        <s-button
          slot="primary-action"
          variant="primary"
          onClick={() => {
            if (!editing) {
              return
            }
            if (problems.length > 0) {
              setEditing({ ...editing, tried: true })
              return
            }
            onChange(editing.code, {
              text: editing.text.trim(),
              detail: editing.detail.trim(),
              sourceText: draft.text.trim(),
              sourceDetail: draft.detail.trim()
            })
            modal.current?.hideOverlay()
          }}
        >
          {t("edit.done")}
        </s-button>
        <s-button slot="secondary-actions" commandFor={translationModalId} command="--hide">
          {t("edit.cancel")}
        </s-button>
      </s-modal>
    </section>
  )
}

/** The default language's text under a translation field: as it is now, and as it was when translated if it changed. */
function SourceLines({
  t,
  language,
  now,
  then
}: {
  t: Translate
  language: string
  now: string
  then: string | undefined
}) {
  if (then === undefined) {
    return <s-text color="subdued">{t("translations.source", { language, text: now })}</s-text>
  }
  if (then === now) {
    return <s-text color="subdued">{t("translations.unchanged", { language, text: now })}</s-text>
  }
  return (
    <s-stack gap="small-500">
      <s-text color="subdued">{t("translations.now", { language, text: now })}</s-text>
      <s-text color="subdued">{t("translations.then", { language, text: then })}</s-text>
    </s-stack>
  )
}
