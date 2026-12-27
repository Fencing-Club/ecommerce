// The Issues page's Search Console card, in its aside: connect, Google's verdict on the store's pages and how often its
// products showed as rich results, or what to do when the account has no property for the store or Merchant Kit lost
// access. See docs/search-console.md.

import { addSiteLink, type SearchConsoleView, searchConsoleLink } from "../../../../shared/searchConsole"
import type { Translate } from "../../../../shared/translate"
import type { I18n } from "../../adminApi"
import { onDayPhrase } from "./issueWords"

const menuId = "search-console-menu"

/** A note with its icon, for the missing and lost states. */
function Note({ text }: { text: string }) {
  return (
    <s-grid gridTemplateColumns="auto 1fr" gap="small-200" alignItems="start">
      <span className="sd-result-icon">
        <s-icon type="alert-triangle" tone="warning" />
      </span>
      <s-text>{text}</s-text>
    </s-grid>
  )
}

export function GoogleSection({
  t,
  i18n,
  now,
  timeZone,
  view,
  canManage,
  connecting,
  onConnect,
  onDisconnect
}: {
  t: Translate
  i18n: Pick<I18n, "formatDate" | "formatNumber">
  now: number
  timeZone: string
  view: SearchConsoleView
  canManage: boolean
  connecting: boolean
  onConnect(): void
  onDisconnect(): void
}) {
  const heading = t("google.heading")
  if (!canManage && view.status !== "connected") {
    return (
      <section className="sd-card">
        <s-stack gap="base">
          <h2>{heading}</h2>
          {view.status === "lost" ? (
            <Note text={t("google.lost", { when: onDayPhrase(t, i18n, view.lostAt, now, timeZone) })} />
          ) : null}
          {view.status === "missing" ? <Note text={t("google.missing", { host: view.host })} /> : null}
          <s-text color="subdued">{t("google.owner")}</s-text>
        </s-stack>
      </section>
    )
  }
  if (view.status === "off") {
    return (
      <section className="sd-card">
        <s-stack gap="base">
          <h2>{heading}</h2>
          <s-paragraph color="subdued">{t("google.connectBody")}</s-paragraph>
          <s-box>
            <s-button loading={connecting} onClick={onConnect}>
              {t("google.connect")}
            </s-button>
          </s-box>
        </s-stack>
      </section>
    )
  }
  const header = (
    <div className="sd-card-header">
      <h2>{heading}</h2>
      <s-button variant="tertiary" commandFor={menuId} accessibilityLabel={t("google.menu")} icon="menu-horizontal" />
      <s-menu id={menuId} accessibilityLabel={t("google.menu")}>
        {view.status === "connected" ? (
          <s-button href={searchConsoleLink(view.siteUrl)} target="_blank">
            {t("google.open")}
          </s-button>
        ) : null}
        {canManage ? (
          <s-button tone="critical" onClick={onDisconnect}>
            {t("google.disconnect")}
          </s-button>
        ) : null}
      </s-menu>
    </div>
  )
  if (view.status === "missing") {
    return (
      <section className="sd-card">
        <s-stack gap="base">
          {header}
          <s-stack gap="base">
            <s-text color="subdued">{t("google.crawl")}</s-text>
            <Note text={t("google.missing", { host: view.host })} />
            <s-stack gap="small-200" alignItems="start">
              <s-button loading={connecting} onClick={onConnect}>
                {t("google.another")}
              </s-button>
              <s-button href={addSiteLink} target="_blank" icon="external">
                {t("google.add")}
              </s-button>
            </s-stack>
          </s-stack>
        </s-stack>
      </section>
    )
  }
  if (view.status === "lost") {
    return (
      <section className="sd-card">
        <s-stack gap="base">
          {header}
          <s-stack gap="base">
            <Note text={t("google.lost", { when: onDayPhrase(t, i18n, view.lostAt, now, timeZone) })} />
            <s-stack alignItems="start">
              <s-button loading={connecting} onClick={onConnect}>
                {t("google.reconnect")}
              </s-button>
            </s-stack>
          </s-stack>
        </s-stack>
      </section>
    )
  }
  const { pages } = view
  const inspected = pages.valid + pages.errors + pages.notIndexed + pages.noMarkup
  const lines = [
    ["check-circle", "success", "valid", pages.valid],
    ["alert-circle", "critical", "errors", pages.errors],
    ["circle-dashed", "neutral", "notIndexed", pages.notIndexed],
    ["minus", "neutral", "noMarkup", pages.noMarkup]
  ] as const
  return (
    <section className="sd-card">
      <s-stack gap="base">
        <s-stack gap="base">
          {header}
          <s-text color="subdued">{t("google.crawl")}</s-text>
          {view.scope ? (
            <s-text color="subdued">{t("google.scope", { property: view.siteUrl, scope: view.scope })}</s-text>
          ) : null}
          {view.impressions === null ? null : (
            <s-stack gap="small-100">
              <s-heading>{i18n.formatNumber(view.impressions)}</s-heading>
              <s-text color="subdued">{t("google.impressions")}</s-text>
              {view.byAppearance ? (
                <s-text>
                  {t("google.breakdown", {
                    snippets: i18n.formatNumber(view.byAppearance.snippets),
                    listings: i18n.formatNumber(view.byAppearance.listings)
                  })}
                </s-text>
              ) : null}
              {view.impressionsAt ? (
                <s-text color="subdued">
                  {t("google.impressionsAt", { when: onDayPhrase(t, i18n, view.impressionsAt, now, timeZone) })}
                </s-text>
              ) : null}
            </s-stack>
          )}
          {inspected > 0 ? (
            <s-stack gap="small-200">
              {lines.map(([icon, tone, key, count]) => (
                <s-grid key={key} gridTemplateColumns="auto 1fr" gap="small-200" alignItems="center">
                  <span className="sd-result-icon">
                    <s-icon type={icon} tone={tone} />
                  </span>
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
      </s-stack>
    </section>
  )
}
