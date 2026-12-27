import type { StorefrontCheck } from "../../../shared/storefrontCheck"
import type { Translate } from "../../../shared/translate"
import { Accordion } from "./Accordion"
import { dialogIds } from "./StructuredDataDialogs"

export function EmbedBanners({
  t,
  showActivation = true,
  check,
  themeName,
  embedLink,
  onShowCode
}: {
  t: Translate
  showActivation?: boolean
  check: Extract<StorefrontCheck, { status: "checked" }> | undefined
  themeName: string | undefined
  embedLink: string
  onShowCode(code: { heading: string; code: string }): void
}) {
  if (!check) {
    return null
  }
  // A theme description alone prevents a second publication. It isn't a duplicate.
  const home = check.embed ? check.home : null
  const { product } = check
  let conflict: { heading: string; body: string; code: string } | undefined
  if (home && product) {
    conflict = {
      heading: t("banners.both.heading"),
      body: t("banners.both.body"),
      code: `${home.code}\n\n${product.code}`
    }
  } else if (home) {
    conflict = {
      heading: t("banners.home.heading"),
      body:
        home.returnDays === undefined
          ? t("banners.home.body")
          : t("banners.home.bodyWithDays", { count: home.returnDays }),
      code: home.code
    }
  } else if (product) {
    let kind = "shipping"
    if (product.returns) {
      kind = product.shipping ? "both" : "returns"
    }
    conflict = {
      heading: t(`banners.product.${kind}Heading`),
      body:
        kind === "returns" && product.returnDays !== undefined
          ? t("banners.product.returnsBodyWithDays", { count: product.returnDays })
          : t(`banners.product.${kind}Body`),
      code: product.code
    }
  }
  return (
    <>
      {!showActivation || check.configured !== false || check.active || check.embed ? null : (
        <s-banner tone="critical" heading={t("banners.embedOff.heading")}>
          {themeName ? t("banners.embedOff.body", { theme: themeName }) : t("banners.embedOff.bodyNoTheme")}
          <s-button slot="secondary-actions" href={embedLink}>
            {t("embed.turnOn")}
          </s-button>
        </s-banner>
      )}
      {conflict ? (
        <s-banner tone="warning" heading={conflict.heading}>
          {conflict.body}
          <s-button
            slot="secondary-actions"
            commandFor={dialogIds.code}
            command="--show"
            onClick={() => onShowCode({ heading: t("code.conflictHeading"), code: conflict.code })}
          >
            {t("banners.viewCode")}
          </s-button>
        </s-banner>
      ) : null}
    </>
  )
}

export function EmbedCard({
  onReview,
  onRetry,
  t,
  check,
  themeName,
  shopUrl,
  dirty,
  embedLink,
  onShowCode
}: {
  t: Translate
  onReview?(): void
  onRetry(): void
  check: StorefrontCheck | "failed" | undefined
  themeName: string | undefined
  shopUrl: string
  dirty: boolean
  embedLink: string
  onShowCode(code: { heading: string; code: string }): void
}) {
  const checked = typeof check === "object" && check.status === "checked" ? check : undefined
  let badge: { tone: "success" | "neutral"; label: string } | undefined
  const ready = checked?.active && !checked.embed && onReview
  let body = t("embed.checking")
  if (checked?.embed) {
    badge = { tone: "success", label: t("embed.on") }
    body = themeName ? t("embed.onBody", { theme: themeName }) : t("embed.onBodyNoTheme")
  } else if (checked?.active || checked?.configured) {
    badge = { tone: "neutral", label: t("embed.on") }
    const diagnostic = checked.active ? "embed.noOutput" : "embed.noMarker"
    body = t(ready ? "embed.ready" : diagnostic)
  } else if (checked?.configured === false) {
    badge = { tone: "neutral", label: t("embed.off") }
    body = t("embed.offBody")
  } else if (checked) {
    body = t("embed.unconfirmed")
  } else if (check === "failed" || (typeof check === "object" && check.status === "unreachable")) {
    body = t("embed.unreachable")
  } else if (typeof check === "object" && check.status === "password") {
    body = t("embed.password")
  } else if (typeof check === "object" && check.status === "busy") {
    body = t("embed.busy")
  }
  const testUrl = `https://search.google.com/test/rich-results?url=${encodeURIComponent(shopUrl)}`
  let action = (
    <s-button href={testUrl} target="_blank" icon="external">
      {t("embed.test")}
    </s-button>
  )
  if (ready) {
    action = <s-button onClick={ready}>{t("embed.review")}</s-button>
  } else if (checked?.configured === false && !checked.embed && !checked.active) {
    action = <s-button href={embedLink}>{t("embed.turnOn")}</s-button>
  } else if (
    (checked && !checked.embed) ||
    checked?.protectedStore ||
    (typeof check === "object" && check.status === "password")
  ) {
    // Google can't read a store behind a password either, so the theme editor is the place to look.
    action = <s-button href={embedLink}>{t("embed.checkInEditor")}</s-button>
  }
  const embedCode = checked?.embed
  const retry = check ? <s-button onClick={onRetry}>{t("retry")}</s-button> : null
  return (
    <section className="sd-card">
      <s-stack gap="base">
        <s-stack direction="inline" justifyContent="space-between" alignItems="center">
          <h2>{t("embed.heading")}</h2>
          {badge ? <s-badge tone={badge.tone}>{badge.label}</s-badge> : null}
        </s-stack>
        <s-paragraph>{body}</s-paragraph>
        <s-stack direction="inline" gap="small-200">
          {checked || (typeof check === "object" && check.status === "password") ? action : retry}
          {embedCode ? (
            <s-button
              commandFor={dialogIds.code}
              command="--show"
              onClick={() => onShowCode({ heading: t("code.embedHeading"), code: embedCode })}
              icon="code"
            >
              {t("embed.viewCode")}
            </s-button>
          ) : null}
        </s-stack>
        {checked?.samples ? (
          <Accordion label={t("embed.sample")}>
            <s-stack gap="small-200">
              <s-text>{t("embed.scope", { url: shopUrl })}</s-text>
              {checked.samples.map((s) => (
                <s-text key={s.path}>
                  {[
                    s.path,
                    s.loaded ? (s.template ?? t("embed.unknownTemplate")) : t("embed.notLoaded"),
                    s.country,
                    s.locale
                  ]
                    .filter(Boolean)
                    .join(", ")}
                </s-text>
              ))}
              {checked.catalog !== "sampled" ? (
                <s-text>{t(checked.catalog === "empty" ? "embed.empty" : "embed.unavailable")}</s-text>
              ) : null}
            </s-stack>
          </Accordion>
        ) : null}
        {dirty && checked?.embed ? <s-text color="subdued">{t("embed.saveFirst")}</s-text> : null}
      </s-stack>
    </section>
  )
}
