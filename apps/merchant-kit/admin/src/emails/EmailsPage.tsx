// Lists the emails the app sends shoppers, each with whether the shop edited it, and opens one in the editor.
import { useEffect, useState } from "preact/hooks"
import type { Translate } from "../../../shared/PackPriceTable"
import type { AdminApi } from "../adminApi"
import { emailKinds } from "./emailKinds"
import { loadTemplate } from "./emailsApi"

type Loaded = {
  /** The kinds the shop edited. */
  custom: ReadonlySet<string>
  canSend: boolean
}

export function EmailsPage({ api }: { api: AdminApi }) {
  const t: Translate = (key, options) => api.i18n.translate(key, options)
  const [loaded, setLoaded] = useState<Loaded>()
  const [loadFailed, setLoadFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let current = true
    api.loading(true)
    Promise.all(emailKinds.map(({ kind }) => loadTemplate(api, kind).then((answer) => ({ kind, ...answer }))))
      .then((answers) => {
        if (current) {
          setLoaded({
            custom: new Set(answers.filter((answer) => answer.custom).map((answer) => answer.kind)),
            canSend: answers.every((answer) => answer.canSend)
          })
          setLoadFailed(false)
        }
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
  }, [api, attempt])

  return (
    <s-page heading={t("emails.heading")}>
      <s-stack gap="base">
        {loadFailed ? (
          <s-banner tone="critical" heading={t("emails.loadFailed")}>
            <s-button slot="secondary-actions" onClick={() => setAttempt((count) => count + 1)}>
              {t("tryAgain")}
            </s-button>
          </s-banner>
        ) : null}
        {loaded && !loaded.canSend ? (
          <s-banner tone="warning" heading={t("emails.editor.noSender.heading")}>
            {t("emails.editor.noSender.body")}
            <s-button slot="secondary-actions" href="/settings">
              {t("emails.editor.noSender.action")}
            </s-button>
          </s-banner>
        ) : null}
        <s-section heading={t("emails.list.heading")}>
          <s-stack gap="base">
            <s-paragraph color="subdued">{t("emails.list.intro")}</s-paragraph>
            {emailKinds.map(({ kind }) => (
              <s-stack key={kind} direction="inline" justifyContent="space-between" alignItems="center" gap="base">
                <s-stack gap="small-500">
                  <s-link href={`/emails/${kind}`}>{t(`emails.kinds.${kind}.name`)}</s-link>
                  <s-text color="subdued">{t(`emails.kinds.${kind}.description`)}</s-text>
                </s-stack>
                {loaded?.custom.has(kind) ? <s-badge tone="info">{t("emails.status.custom")}</s-badge> : null}
              </s-stack>
            ))}
          </s-stack>
        </s-section>
      </s-stack>
    </s-page>
  )
}
