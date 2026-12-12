// The Structured data page's Issues card: what the latest check found, and a link to the Issues page. See
// docs/structured-data-issues-page.md.
import { useEffect, useState } from "preact/hooks"
import type { IssuesSummary } from "../../../../shared/issuesApi"
import type { AdminApi } from "../../adminApi"
import { fetchIssuesSummary } from "./issuesApi"
import { whenPhrase } from "./issueWords"

export function IssuesCard({ api, timeZone }: { api: AdminApi; timeZone: string }) {
  const t = (name: string, options?: Record<string, string | number>) =>
    api.i18n.translate(`structuredData.issuesCard.${name}`, options)
  const when = (name: string, options?: Record<string, string | number>) =>
    api.i18n.translate(`structuredData.issues.${name}`, options)
  const [summary, setSummary] = useState<IssuesSummary | "failed">()
  /** When the card read the summary, the "now" that today and yesterday are said against. */
  const [loadedAt, setLoadedAt] = useState(0)
  useEffect(() => {
    let current = true
    fetchIssuesSummary(api).then(
      (found) => {
        if (current) {
          setSummary(found)
          setLoadedAt(Date.now())
        }
      },
      () => current && setSummary("failed")
    )
    return () => {
      current = false
    }
  }, [api])
  const pages = (count: number) => t("pages", { count })
  const lines =
    typeof summary === "object" && summary.checkedAt !== null
      ? [
          summary.errors.issues > 0
            ? {
                icon: "x-circle" as const,
                tone: "critical" as const,
                text: t("errors", { count: summary.errors.issues, pages: pages(summary.errors.pages) })
              }
            : undefined,
          summary.warnings.issues > 0
            ? {
                icon: "alert-triangle" as const,
                tone: "warning" as const,
                text: t("warnings", { count: summary.warnings.issues, pages: pages(summary.warnings.pages) })
              }
            : undefined
        ].filter((line) => line !== undefined)
      : []
  let note: string | undefined
  if (summary === "failed") {
    note = t("failed")
  } else if (summary?.password) {
    note = t("password")
  } else if (summary?.running && summary.checkedAt === null) {
    note = t("running")
  } else if (summary && summary.checkedAt !== null) {
    note = t("checked", {
      pages: pages(summary.checked),
      when: whenPhrase(when, api.i18n, summary.checkedAt, loadedAt, timeZone)
    })
  }
  return (
    <s-section>
      <s-stack gap="base">
        <s-stack direction="inline" justifyContent="space-between" alignItems="center">
          <s-heading>{t("heading")}</s-heading>
          <s-link href="/structured-data/issues">{t("viewAll")}</s-link>
        </s-stack>
        {lines.map((line) => (
          <s-grid key={line.icon} gridTemplateColumns="auto 1fr" gap="small-200" alignItems="center">
            <s-icon type={line.icon} tone={line.tone} />
            <s-text>{line.text}</s-text>
          </s-grid>
        ))}
        {typeof summary === "object" && summary.checkedAt !== null && lines.length === 0 ? (
          <s-grid gridTemplateColumns="auto 1fr" gap="small-200" alignItems="center">
            <s-icon type="check-circle" tone="success" />
            <s-text>{t("none", { pages: pages(summary.checked) })}</s-text>
          </s-grid>
        ) : null}
        {note ? <s-text color="subdued">{note}</s-text> : null}
      </s-stack>
    </s-section>
  )
}
