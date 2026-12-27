import { useState } from "preact/hooks"
import type { Translate } from "../../../shared/translate"
import "./publicationSetup.css"

type Props = {
  t: Translate
  shopUrl: string
  embedLink: string
  active: boolean
  blocked?: "publish.provided" | "publish.blocked"
  onRetry(): void
  onReview(): void
}

function EmbedExample({ t }: { t: Translate }) {
  return (
    <div className="sd-embed-example" aria-hidden="true">
      <div>
        <div className="sd-embed-toolbar">
          <s-icon type="layout-sidebar-left" color="subdued" />
          <strong>{t("setup.appEmbeds")}</strong>
          <s-icon type="search" color="subdued" />
        </div>
        <div className="sd-embed-entry">
          <span>
            <s-icon type="app-extension" color="subdued" />
          </span>
          <div>
            <strong>{t("heading")}</strong>
            <div>Structured Data</div>
          </div>
          <span className="sd-embed-switch">
            <s-icon type="cursor" />
          </span>
        </div>
      </div>
    </div>
  )
}

function CompletedStep() {
  return (
    <span className="sd-step-number sd-step-done" aria-hidden="true">
      <s-icon type="check" />
    </span>
  )
}

export function ProductStatus({ t, compact = false }: { t: Translate; compact?: boolean }) {
  return (
    <div className="sd-setup-label">
      {compact ? <s-icon type="check-circle" tone="success" /> : <CompletedStep />}
      <h2>{t("setup.product")}</h2>
      <s-badge tone="success">{t("setup.active")}</s-badge>
    </div>
  )
}

const reviewKey = (shopUrl: string) => "merchant-kit:structured-data:review-later:" + shopUrl

export function deferReview(shopUrl: string, value: boolean) {
  try {
    if (value) {
      localStorage.setItem(reviewKey(shopUrl), "true")
    } else {
      localStorage.removeItem(reviewKey(shopUrl))
    }
  } catch {
    // Embedded admins can disallow storage.
  }
}

export function PublicationSetup({ t, shopUrl, embedLink, active, blocked, onRetry, onReview }: Props) {
  const [deferred, setDeferred] = useState(() => {
    try {
      return localStorage.getItem(reviewKey(shopUrl)) === "true"
    } catch {
      return false
    }
  })
  function skip() {
    setDeferred(true)
    deferReview(shopUrl, true)
    requestAnimationFrame(() => document.querySelector<HTMLButtonElement>(".sd-publication-status button")?.focus())
  }

  const provided = blocked === "publish.provided"
  if (active && deferred && !blocked) {
    return (
      <section className="sd-card sd-publication-status" aria-label={t("setup.heading")}>
        <ProductStatus t={t} compact />
        <div className="sd-setup-label">
          <s-icon type="store" tone="neutral" />
          <h2>{t("store.heading")}</h2>
          <s-badge>{t("setup.unpublished")}</s-badge>
        </div>
        <button type="button" className="sd-edit" onClick={onReview}>
          {t("embed.review")}
          <s-text>
            <s-icon type="arrow-right" size="small" />
          </s-text>
        </button>
      </section>
    )
  }
  return (
    <section className="sd-card sd-setup" aria-label={t("setup.heading")}>
      {active ? (
        <div className="sd-setup-complete">
          <div>
            <ProductStatus t={t} />
            <p>{t("setup.activeBody")}</p>
          </div>
          <s-link href={embedLink}>
            <span className="sd-editor-link">
              {t("setup.editor")}
              <s-text>
                <s-icon type="arrow-up-right" size="small" />
              </s-text>
            </span>
          </s-link>
        </div>
      ) : (
        <div className="sd-setup-enable">
          <div className="sd-setup-label">
            <span className="sd-step-number">1</span>
            <h2>{t("setup.enable")}</h2>
            <s-badge tone="warning">{t("setup.off")}</s-badge>
          </div>
          <p>{t("setup.instructions")}</p>
          <EmbedExample t={t} />
          <div className="sd-setup-actions">
            <button className="sd-edit" type="button" onClick={onRetry}>
              <s-text>
                <s-icon type="refresh" size="small" />
              </s-text>
              {t("setup.retry")}
            </button>
            <s-button variant="primary" href={embedLink}>
              <span className="sd-editor-link">
                {t("setup.open")} <s-icon type="arrow-up-right" size="small" />
              </span>
            </s-button>
          </div>
        </div>
      )}
      <div className="sd-setup-review">
        <div>
          <div className="sd-setup-label">
            {provided ? <CompletedStep /> : <span className="sd-step-number">2</span>}
            <h2>{t(provided ? "setup.description" : "setup.review")}</h2>
            <s-badge tone={provided ? "success" : undefined}>
              {t(provided ? "setup.provided" : "setup.optional")}
            </s-badge>
          </div>
          {active ? <p>{t(blocked ?? "setup.reviewBody")}</p> : null}
        </div>
        {active && blocked ? <s-button onClick={onRetry}>{t("setup.retry")}</s-button> : null}
        {active && !blocked ? (
          <div className="sd-setup-actions">
            <button className="sd-edit" type="button" onClick={skip}>
              {t("setup.skip")}
            </button>
            <s-button variant="primary" onClick={onReview}>
              {t("embed.review")}
            </s-button>
          </div>
        ) : null}
      </div>
    </section>
  )
}
