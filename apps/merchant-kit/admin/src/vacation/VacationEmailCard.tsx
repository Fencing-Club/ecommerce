// The order email on the Vacation page: its subject and preview line as customers see them in their inbox, rendered
// from the store's template with a sample order, and a link to the shared email editor. See docs/vacation-email.md.
import { useEffect, useState } from "preact/hooks"
import type { AdminApi } from "../adminApi"
import { loadTemplate, previewTemplate } from "../emails/emailsApi"

const kind = "vacation"

type Inbox = { subject: string; preheader: string }

/** The hidden line an inbox shows after the subject, or nothing when the email has none. */
function preheader(html: string) {
  const body = new DOMParser().parseFromString(html, "text/html").body
  const hidden = [...body.querySelectorAll<HTMLElement>("div, span")].find(
    (element) => element.style.display === "none"
  )
  return hidden?.textContent?.trim() ?? ""
}

/** The email's card. Until the Worker renders it, or when it can't, the card holds only the link to edit it. */
export function VacationEmailCard({ api, editLabel }: { api: AdminApi; editLabel: string }) {
  const [inbox, setInbox] = useState<Inbox | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    loadTemplate(api, kind)
      .then(({ template }) => previewTemplate(api, kind, template, undefined, controller.signal))
      .then((rendered) => setInbox({ subject: rendered.subject, preheader: preheader(rendered.html) }))
      .catch(() => setInbox(null))
    return () => controller.abort()
  }, [api])

  const edit = (
    <s-stack direction="inline">
      <s-button href={`/emails/${kind}`}>{editLabel}</s-button>
    </s-stack>
  )
  if (!inbox) {
    return edit
  }
  return (
    <s-box border="base" borderRadius="base" padding="base">
      <s-query-container>
        <s-grid
          gridTemplateColumns="@container (inline-size > 480px) auto 1fr auto, 1fr"
          gap="base"
          alignItems="center"
        >
          <s-icon type="email" />
          <s-stack gap="small-500">
            <s-text type="strong">{inbox.subject}</s-text>
            {inbox.preheader ? <s-text color="subdued">{inbox.preheader}</s-text> : null}
          </s-stack>
          {edit}
        </s-grid>
      </s-query-container>
    </s-box>
  )
}
