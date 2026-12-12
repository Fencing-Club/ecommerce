// The Issues page's Search Console card, in its aside: connect, Google's verdict on the store's pages and how often its
// products showed as rich results, or what to do when the account has no property for the store or Merchant Kit lost
// access. See docs/search-console.md.
import { type SearchConsoleView, searchConsoleLink } from "../../../../shared/searchConsole"
import type { I18n } from "../../adminApi"
import { onDayPhrase } from "./issueWords"

type Translate = (name: string, options?: Record<string, string | number>) => string

const menuId = "search-console-menu"

/** A note with its icon, for the missing and lost states. */
function Note({ text }: { text: string }) {
  return (
    <s-grid gridTemplateColumns="auto 1fr" gap="small-200" alignItems="start">
      <s-icon type="alert-triangle" tone="warning" />
      <s-text>{text}</s-text>
    </s-grid>
  )
}

/** A link to Search Console, which opens in a new tab. */
function SearchConsoleLink({ t, siteUrl }: { t: Translate; siteUrl?: string }) {
  return (
    <s-stack direction="inline" gap="small-100" alignItems="center">
      <s-link href={searchConsoleLink(siteUrl)} target="_blank">
        {t("google.open")}
      </s-link>
      <s-icon type="external" tone="neutral" size="small" />
    </s-stack>
  )
}

export function GoogleSection({
  t,
  i18n,
  now,
  timeZone,
  view,
  onConnect,
  onDisconnect
}: {
  t: Translate
  i18n: Pick<I18n, "formatDate" | "formatNumber">
  now: number
  timeZone: string
  view: SearchConsoleView
  onConnect(): void
  onDisconnect(): void
}) {
  const heading = t("google.heading")
  if (view.status === "off") {
    return (
      <s-section heading={heading}>
        <s-stack gap="base">
          <s-paragraph color="subdued">{t("google.connectBody")}</s-paragraph>
          <s-stack gap="small-200" alignItems="start">
            <s-button onClick={onConnect}>{t("google.connect")}</s-button>
            <s-text color="subdued">{t("google.readOnly")}</s-text>
          </s-stack>
        </s-stack>
      </s-section>
    )
  }
  if (view.status === "missing") {
    return (
      <s-section heading={heading}>
        <s-stack gap="base">
          <Note text={t("google.missing", { host: view.host })} />
          <s-stack gap="small-200" alignItems="start">
            <s-button onClick={onConnect}>{t("google.another")}</s-button>
            <SearchConsoleLink t={t} />
          </s-stack>
        </s-stack>
      </s-section>
    )
  }
  if (view.status === "lost") {
    return (
      <s-section heading={heading}>
        <s-stack gap="base">
          <Note text={t("google.lost", { when: onDayPhrase(t, i18n, view.lostAt, now, timeZone) })} />
          <s-stack alignItems="start">
            <s-button onClick={onConnect}>{t("google.reconnect")}</s-button>
          </s-stack>
        </s-stack>
      </s-section>
    )
  }
  const { pages } = view
  const inspected = pages.valid + pages.errors + pages.notIndexed + pages.noMarkup
  const lines = [
    ["check-circle", "success", "valid", pages.valid],
    ["x-circle", "critical", "errors", pages.errors],
    ["circle-dashed", "neutral", "notIndexed", pages.notIndexed],
    ["minus", "neutral", "noMarkup", pages.noMarkup]
  ] as const
  return (
    <s-section>
      <s-stack gap="base">
        <s-stack direction="inline" justifyContent="space-between" alignItems="center" gap="small-200">
          <s-heading>{heading}</s-heading>
          <s-button
            variant="tertiary"
            icon="menu-horizontal"
            commandFor={menuId}
            accessibilityLabel={t("google.menu")}
          />
          <s-menu id={menuId} accessibilityLabel={t("google.menu")}>
            <s-button icon="external" href={searchConsoleLink(view.siteUrl)} target="_blank">
              {t("google.open")}
            </s-button>
            <s-button icon="exit" tone="critical" onClick={onDisconnect}>
              {t("google.disconnect")}
            </s-button>
          </s-menu>
        </s-stack>
        {view.impressions === null ? null : (
          <s-stack gap="small-100">
            <s-heading>{i18n.formatNumber(view.impressions)}</s-heading>
            <s-text color="subdued">{t("google.impressions")}</s-text>
          </s-stack>
        )}
        {inspected > 0 ? (
          <s-stack gap="small-200">
            {lines.map(([icon, tone, key, count]) => (
              <s-grid key={key} gridTemplateColumns="auto 1fr" gap="small-200" alignItems="center">
                <s-icon type={icon} tone={tone} />
                <s-text>{t(`google.pages.${key}`, { count })}</s-text>
              </s-grid>
            ))}
          </s-stack>
        ) : (
          <s-text color="subdued">{t("google.waiting")}</s-text>
        )}
        {view.updatedAt === null ? null : (
          <s-text color="subdued">
            {t("google.updated", { when: onDayPhrase(t, i18n, view.updatedAt, now, timeZone) })}
          </s-text>
        )}
      </s-stack>
    </s-section>
  )
}
