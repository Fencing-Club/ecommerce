// The email editor's list of what a template can print: each variable as Insert adds it, what it's for, what it prints
// in the preview's data, and a button that inserts it. Phones show the first few until staff ask for all.
import { Fragment } from "preact"
import { useState } from "preact/hooks"
import { variableName } from "../../../shared/emailKinds"
import type { Translate } from "../../../shared/PackPriceTable"
import { type EditorKind, variableKey } from "./emailKinds"

/** How many variables phones show before Show all. */
const shownOnPhones = 3

/** The Liquid reference for the tags and filters every email can use. */
const liquidReference = "https://shopify.github.io/liquid/"

type Props = {
  t: Translate
  kind: EditorKind
  /** What each variable prints in the preview's data, by expression, once the preview has rendered. */
  printed: Readonly<Record<string, string>> | undefined
  /** Whether the page is wide enough to list every variable from the start. */
  wide: boolean
  onInsert(expression: string): void
}

export function VariablesCard({ t, kind, printed, wide, onInsert }: Props) {
  const [showAll, setShowAll] = useState(false)
  const shown = wide || showAll ? kind.variables : kind.variables.slice(0, shownOnPhones)

  return (
    <s-section heading={t("emails.editor.variables.heading")}>
      <s-stack gap="base">
        <s-stack gap="small-500">
          <s-text color="subdued">{t("emails.editor.variables.intro")}</s-text>
          <s-link href={liquidReference} target="_blank">
            {t("emails.editor.variables.reference")}
          </s-link>
        </s-stack>
        <s-stack gap="none">
          {shown.map((variable, index) => (
            <Fragment key={variable.expression}>
              {index > 0 ? <s-divider /> : null}
              <s-box paddingBlock="small-200">
                <s-stack direction="inline" justifyContent="space-between" alignItems="center" gap="small">
                  <s-stack gap="small-500">
                    <s-stack direction="inline" alignItems="center" gap="small-300">
                      <code className="email-variable">{variable.expression}</code>
                      {variable.required ? <s-badge>{t("emails.editor.variables.required")}</s-badge> : null}
                    </s-stack>
                    <s-text color="subdued">{t(variableKey(kind.kind, "variables", variable))}</s-text>
                  </s-stack>
                  <s-stack direction="inline" alignItems="center" gap="small">
                    {printed?.[variable.expression] ? (
                      <span className="email-variable-row__sample" title={printed[variable.expression]}>
                        <s-text color="subdued">{printed[variable.expression]}</s-text>
                      </span>
                    ) : null}
                    <s-button
                      accessibilityLabel={t("emails.editor.variables.insertLabel", {
                        name: variableName(variable.expression)
                      })}
                      onClick={() => onInsert(variable.expression)}
                    >
                      {t("emails.editor.variables.insert")}
                    </s-button>
                  </s-stack>
                </s-stack>
              </s-box>
            </Fragment>
          ))}
        </s-stack>
        {shown.length < kind.variables.length ? (
          <s-stack alignItems="center">
            <s-button variant="tertiary" onClick={() => setShowAll(true)}>
              {t("emails.editor.variables.showAll", { count: kind.variables.length })}
            </s-button>
          </s-stack>
        ) : null}
      </s-stack>
    </s-section>
  )
}
