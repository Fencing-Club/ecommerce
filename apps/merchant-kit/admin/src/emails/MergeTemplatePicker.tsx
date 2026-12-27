import { useRef, useState } from "preact/hooks"
import type { Translate } from "../../../shared/translate"
import { EmailFrame } from "./EmailPreview"
import type { EmailTemplate } from "./emailsApi"
import { sameTemplate } from "./preview"

const choices = [
  ["Shipping together", "A branded message with the original order numbers"],
  ["Short and simple", "A short confirmation with links to each order"],
  ["Returns and refunds", "Where to start a return or check a shipping refund"]
]
type Props = {
  t: Translate
  templates: EmailTemplate[]
  draft: EmailTemplate
  preview: (template: EmailTemplate, signal: AbortSignal) => Promise<EmailTemplate>
  replace: (template: EmailTemplate) => void
  busy: boolean
}

export function MergeTemplatePicker({ t, templates, draft, preview, replace, busy }: Props) {
  const requestRef = useRef<AbortController | null>(null)
  const [choice, select] = useState<EmailTemplate>()
  const [rendered, display] = useState<EmailTemplate>()
  const [failed, fail] = useState(false)
  function reset() {
    requestRef.current?.abort()
    select(undefined)
    display(undefined)
    fail(false)
  }
  async function show(template: EmailTemplate) {
    reset()
    const request = new AbortController()
    requestRef.current = request
    select(template)
    try {
      const sample = await preview(template, request.signal)
      if (!request.signal.aborted) {
        display(sample)
      }
    } catch {
      if (!request.signal.aborted) {
        fail(true)
      }
    }
  }
  return (
    <>
      <s-button slot="secondary-actions" commandFor="merge-template-picker" disabled={busy} onClick={reset}>
        Choose template
      </s-button>
      <s-modal id="merge-template-picker" heading="Choose a starting template">
        <s-stack gap="base">
          <s-paragraph>Preview a subject and message before replacing your draft.</s-paragraph>
          {templates.map((template, i) => {
            const [title, detail] = choices[i] ?? [template.subject, ""]
            return (
              <s-stack key={template.subject} gap="base">
                <s-grid gridTemplateColumns="1fr auto" gap="base" alignItems="center">
                  <s-stack gap="small-300">
                    <s-text type="strong">{title}</s-text>
                    <s-text color="subdued">{detail}</s-text>
                  </s-stack>
                  {sameTemplate(draft, template) ? (
                    <s-badge tone="success">Current</s-badge>
                  ) : (
                    <s-button
                      accessibilityLabel={"Preview " + title}
                      onClick={() => void show(template)}
                      loading={choice === template && !rendered && !failed}
                    >
                      {choice === template && rendered ? "Selected" : "Preview"}
                    </s-button>
                  )}
                </s-grid>
                <s-divider />
              </s-stack>
            )
          })}
          {failed && (
            <s-banner tone="critical" heading="Couldn’t load the preview">
              Select Preview to try again.
            </s-banner>
          )}
          {rendered && (
            <s-stack gap="small">
              <s-text type="strong">{rendered.subject}</s-text>
              <EmailFrame t={t} html={rendered.html} dark={false} capHeight />
            </s-stack>
          )}
          <s-banner heading="Keep your saved version">
            You can undo the replacement until you save. Choosing a template won’t send email.
          </s-banner>
        </s-stack>
        <s-button slot="secondary-actions" commandFor="merge-template-picker" command="--hide" onClick={reset}>
          Cancel
        </s-button>
        <s-button
          slot="primary-action"
          commandFor="merge-template-picker"
          command="--hide"
          variant="primary"
          disabled={busy || !rendered || !choice}
          onClick={() => {
            if (choice && rendered && !busy) {
              replace(choice)
              reset()
            }
          }}
        >
          Use template
        </s-button>
      </s-modal>
    </>
  )
}
