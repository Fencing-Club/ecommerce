import { numericId } from "../../../shared/adminApi"
import type { Translate } from "../../../shared/translate"
import { type VacationEmailPage, vacationEmailsPerPage } from "../../../shared/vacation"
import type { AdminApi } from "../adminApi"

/**
 * The emails a vacation sent, newest first, a page at a time: each order, linked to it in the admin, and when its email
 * went out, in the store's time zone. Show a distinct empty state. See docs/vacation-email.md.
 */
export function VacationEmails(props: {
  api: Pick<AdminApi, "i18n">
  t: Translate
  timeZone: string
  emails: VacationEmailPage | "failed"
  page: number
  loading: boolean
  onPage(page: number): void
}) {
  const { api, t, timeZone, emails, page, loading, onPage } = props
  if (emails === "failed") {
    return (
      <s-section heading={t("sentEmails.heading")}>
        <s-stack direction="inline" gap="base" alignItems="center" justifyContent="space-between">
          <s-text color="subdued">{t("sentEmails.loadFailed")}</s-text>
          <s-button loading={loading} onClick={() => onPage(page)}>
            {api.i18n.translate("tryAgain")}
          </s-button>
        </s-stack>
      </s-section>
    )
  }
  if (emails.total === 0) {
    return (
      <s-section heading={t("sentEmails.heading")}>
        <s-text color="subdued">{t("sentEmails.empty")}</s-text>
      </s-section>
    )
  }
  const sentAt = (time: number) =>
    api.i18n.formatDate(new Date(time), {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZone
    })
  return (
    <s-section heading={t("sentEmails.heading")}>
      <s-stack gap="small">
        <s-text color="subdued">{t("sentEmails.info", { zone: api.i18n.formatTimeZone(timeZone) })}</s-text>
        <s-text>
          {t("sentEmails.range", {
            first: (page - 1) * vacationEmailsPerPage + 1,
            last: (page - 1) * vacationEmailsPerPage + emails.emails.length,
            count: emails.total
          })}
        </s-text>
        <s-table
          paginate={emails.total > vacationEmailsPerPage}
          hasPreviousPage={page > 1}
          hasNextPage={page * vacationEmailsPerPage < emails.total}
          loading={loading}
          onPreviousPage={() => onPage(page - 1)}
          onNextPage={() => onPage(page + 1)}
        >
          <s-table-header-row>
            <s-table-header listSlot="primary">{t("sentEmails.order")}</s-table-header>
            <s-table-header listSlot="inline">{t("sentEmails.sent")}</s-table-header>
          </s-table-header-row>
          <s-table-body>
            {emails.emails.map((email) => (
              <s-table-row key={email.orderId}>
                <s-table-cell>
                  <s-link href={`shopify://admin/orders/${numericId(email.orderId)}`} target="_top">
                    {email.orderName}
                  </s-link>
                </s-table-cell>
                <s-table-cell>{sentAt(email.sentAt)}</s-table-cell>
              </s-table-row>
            ))}
          </s-table-body>
        </s-table>
      </s-stack>
    </s-section>
  )
}
