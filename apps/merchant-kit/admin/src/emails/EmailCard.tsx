// An email's card on the page it belongs to, such as Back in stock: where it's sent from, its saved subject and opening
// as an inbox shows them with the first sample, a test send, and the way into the email editor. A page adds its own
// controls, such as a switch, as children. See docs/emails.md.
import type { ComponentChildren } from "preact"
import { useEffect, useState } from "preact/hooks"
import type { EmailKind } from "../../../shared/emailKinds"
import { emailKinds } from "../../../shared/emailKinds"
import type { Translate } from "../../../shared/PackPriceTable"
import type { AdminApi } from "../adminApi"
import { WorkerError } from "../workerApi"
import { type EmailTemplate, loadTemplate, previewTemplate, type Rendered, sendTestEmail } from "./emailsApi"

type Shown = { template: EmailTemplate; canSend: boolean; rendered: Rendered | null }

/** The address in a From header, such as `alerts@fencing.club` in `"Fencing Club" <alerts@fencing.club>`. */
const fromAddress = (from: string) => /<([^<>]+)>\s*$/.exec(from)?.[1] ?? from

export function EmailCard({
  api,
  t,
  kind,
  children
}: {
  api: AdminApi
  t: Translate
  kind: EmailKind
  children?: ComponentChildren
}) {
  const words = `emails.kinds.${kind}`
  const sample = emailKinds[kind].samples[0]
  const [shown, setShown] = useState<Shown>()
  const [failed, setFailed] = useState(false)
  const [sending, setSending] = useState(false)

  useEffect(() => {
    let current = true
    loadTemplate(api, kind)
      .then(async ({ template, canSend }) => {
        const rendered = await previewTemplate(api, kind, template, sample).catch(() => null)
        if (current) {
          setShown({ template, canSend, rendered })
        }
      })
      .catch(() => {
        if (current) {
          setFailed(true)
        }
      })
    return () => {
      current = false
    }
  }, [api, kind, sample])

  async function sendTest() {
    if (!shown || sending) {
      return
    }
    setSending(true)
    try {
      const { to } = await sendTestEmail(api, kind, shown.template, sample)
      api.toast.show(t("emails.editor.test.sent", { email: to }))
    } catch (error) {
      const tooMany = error instanceof WorkerError && error.code === "too-many"
      api.toast.show(t(tooMany ? "emails.editor.test.tooMany" : "emails.editor.test.failed"), { isError: true })
    } finally {
      setSending(false)
    }
  }

  const from = shown?.rendered?.from

  return (
    <s-section>
      <s-stack gap="base">
        <s-stack direction="inline" justifyContent="space-between" alignItems="center" gap="small">
          <s-heading>{t(`${words}.name`)}</s-heading>
          <s-button onClick={() => void sendTest()} disabled={!shown?.canSend} loading={sending}>
            {t("emails.card.sendTest")}
          </s-button>
        </s-stack>
        {children}
        <s-stack direction="inline" justifyContent="space-between" alignItems="center" gap="small">
          <s-text color="subdued">
            {from ? t(`${words}.sentFrom`, { address: fromAddress(from) }) : t("emails.card.noSender")}
          </s-text>
          <s-link href="/settings">{t("emails.card.settings")}</s-link>
        </s-stack>
        {failed ? <s-banner tone="critical" heading={t("emails.card.loadFailed")} /> : null}
        <s-box padding="base" border="base" borderRadius="base">
          <s-stack direction="inline" justifyContent="space-between" alignItems="center" gap="base">
            <s-stack direction="inline" alignItems="start" gap="small">
              <s-icon type="email" />
              <s-stack gap="small-500">
                <s-text type="strong">{shown?.rendered?.subject ?? t(`${words}.name`)}</s-text>
                {shown?.rendered ? <s-text color="subdued">{shown.rendered.snippet}</s-text> : null}
              </s-stack>
            </s-stack>
            <s-button href={`/emails/${kind}`}>{t("emails.card.edit")}</s-button>
          </s-stack>
        </s-box>
      </s-stack>
    </s-section>
  )
}
