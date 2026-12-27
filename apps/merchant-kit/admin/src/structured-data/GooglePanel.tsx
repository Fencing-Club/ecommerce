import { useEffect, useRef, useState } from "preact/hooks"
import { merchantHome, pageGroups, type GoogleOverview, type Service } from "../../../shared/googleComparisons"
import { emailReportsSection } from "../../../shared/issuesApi"
import { searchConsoleLink } from "../../../shared/searchConsole"
import { sendJson, workerJson } from "../workerApi"
import { GoogleSetup } from "./GoogleSetup"
import { type GoogleProps, type View, dateText, errorText, googlePath, marketText, words } from "./googleUi"
import { MerchantProducts } from "./MerchantProducts"
import { SearchPages } from "./SearchPages"
import "./google.css"

type GooglePanelProps = GoogleProps & { initial?: View; dirty: boolean }
type Modal = { service: Service; mode: "connect" | "edit" | "disconnect"; popup?: Window | null }

export function GooglePanel({ api, zone, initial, onCoverage, dirty }: GooglePanelProps) {
  const t = words(api)
  const { i18n } = api
  const [view, setView] = useState<View>(initial ?? { page: "connections" })
  const [overview, setOverview] = useState<GoogleOverview>()
  const [reload, setReload] = useState(0)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState<Service>()
  const [modal, setModal] = useState<Modal>()
  const confirmation = useRef<HTMLElementTagNameMap["s-modal"]>(null)
  const again = () => setReload((n) => n + 1)
  useEffect(() => {
    const controller = new AbortController()
    let timer: number | undefined
    workerJson<GoogleOverview>(api, googlePath, { signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) {
          return
        }
        setOverview(data)
        setError("")
        if ("syncing" in data.merchant && data.merchant.syncing) {
          timer = window.setTimeout(again, 15000)
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setError(errorText(err, words(api)))
          if (err?.status === 401 || err?.status === 403 || err?.code === "authorization") {
            setOverview(undefined)
            setModal(undefined)
          }
        }
      })
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [api, reload])
  useEffect(() => {
    if (modal?.mode === "disconnect") {
      confirmation.current?.showOverlay()
    }
  }, [modal])
  const go = (next: View) => {
    setView(next)
    requestAnimationFrame(() => document.querySelector<HTMLElement>(".sd-google h2")?.focus())
  }
  async function change(service: Service, action: "disconnect" | "refresh") {
    if (busy) {
      return
    }
    setBusy(service)
    setError("")
    try {
      await workerJson(api, googlePath + "/" + action, sendJson("POST", { service }))
      if (action === "disconnect") {
        setOverview(undefined)
        setView({ page: "connections" })
        api.toast.show(t("disconnected", { service: t(service) }))
      } else {
        api.toast.show(t("refreshing"))
      }
      again()
    } catch (err) {
      setError(errorText(err, words(api)))
    } finally {
      setBusy(undefined)
    }
  }
  const warning = error ? (
    <s-banner tone="critical">
      {error}
      <s-button slot="secondary-actions" onClick={again}>
        {t("retry")}
      </s-button>
    </s-banner>
  ) : null
  if (!overview) {
    return (
      warning ?? (
        <section className="sd-card">
          <s-spinner accessibilityLabel={t("loading")} />
        </section>
      )
    )
  }
  const { merchant, search, owner, frequency, pages } = overview
  const mc = "market" in merchant ? merchant : undefined
  const sc = search.status === "connected" ? search : undefined
  const details = {
    api,
    t,
    zone,
    onCoverage,
    overview,
    busy: !!busy,
    onRefresh: (s: Service) => void change(s, "refresh"),
    onBack: () => go({ page: "connections" })
  }
  const accountLabel = mc ? mc.name + " (" + mc.account + ")" : t("current")
  const propertyKind = sc?.siteUrl.startsWith("sc-domain:") ? "domainProperty" : "prefixProperty"
  const groups = pages.map(pageGroups)
  function connection(service: Service) {
    const isMerchant = service === "merchant"
    const source = isMerchant ? merchant : search
    const active = isMerchant ? mc : sc
    const present = source.status !== "off" && source.status !== "disabled"
    const syncing = !!(isMerchant && mc?.syncing)
    const blocked = source.status === "disabled"
    const open = isMerchant ? merchantHome : searchConsoleLink(sc?.siteUrl)
    const connectionTone = source.status === "connected" ? "success" : "warning"
    const summaryState = source.status === "connected" ? "connected" : "attention"
    const serviceName = t(service)
    const menu = "sd-" + service + "-menu"
    const connect = () => setModal({ service, mode: "connect", popup: window.open("about:blank", "_blank") })
    const metrics = isMerchant
      ? ([
          ["all", mc?.multiple ? "totalListings" : "totalVariants", mc?.counts.all, "chart-vertical", "neutral"],
          ["disapproved", "disapproved", mc?.counts.disapproved, "alert-circle", "critical"],
          ["differences", "differences", mc?.counts.differences, "alert-triangle", "warning"],
          ["unverified", "unverified", mc?.counts.unverified, "circle-dashed", "neutral"]
        ] as const)
      : ([
          ["all", "totalPages", pages.length, "clipboard-checklist", "neutral"],
          ["errors", "errors", groups.filter((g) => g.errors).length, "alert-circle", "critical"],
          ["excluded", "excluded", groups.filter((g) => g.excluded).length, "alert-triangle", "warning"],
          ["newer", "newer", groups.filter((g) => g.newer).length, "clock", "neutral"]
        ] as const)
    const heading = t("menu", { service: serviceName })
    const canReview = active && (!isMerchant || mc?.updatedAt)
    const compare = (filter?: string) => go({ page: service, filter })
    return (
      <section className="sd-card sg-stack">
        <div className="sg-row">
          <h2 tabIndex={-1}>{serviceName}</h2>
          {present ? (
            <div className="sg-actions">
              <s-badge tone={syncing ? "info" : connectionTone}>{t(syncing ? "syncing" : summaryState)}</s-badge>
              <s-button icon="menu-horizontal" variant="tertiary" accessibilityLabel={heading} commandFor={menu} />
              <s-menu id={menu} accessibilityLabel={heading}>
                <s-button href={open} target="_blank">
                  {t("open", { service: serviceName })}
                </s-button>
                {owner && isMerchant && source.status === "connected" ? (
                  <s-button onClick={() => setModal({ service, mode: "edit" })}>{t("selection")}</s-button>
                ) : null}
                {owner ? (
                  <>
                    <s-button onClick={connect}>{t("switch")}</s-button>
                    <s-button tone="critical" onClick={() => setModal({ service, mode: "disconnect" })}>
                      {t("disconnect")}
                    </s-button>
                  </>
                ) : null}
              </s-menu>
            </div>
          ) : null}
        </div>
        {active ? (
          <>
            <div className="sg-row">
              <div className="sg-identity">
                <s-icon type={isMerchant ? "store" : "chart-vertical"} />
                <div>
                  <strong>{isMerchant ? mc?.name : sc?.scope && new URL(sc.scope).host}</strong>
                  <small>{isMerchant ? t("account", { id: mc?.account ?? "" }) : t(propertyKind)}</small>
                </div>
              </div>
              {active.updatedAt ? (
                <small>{t("updated", { date: dateText(i18n, active.updatedAt, zone) })}</small>
              ) : null}
            </div>
            {canReview ? (
              <>
                <div className="sg-metrics">
                  {metrics.map(([filter, label, count, icon, tone]) => (
                    <button key={label} type="button" onClick={() => compare(filter)}>
                      <span>
                        <s-icon type={icon} tone={count ? tone : "neutral"} />
                        {t(label)}
                      </span>
                      <strong>{i18n.formatNumber(count ?? 0)}</strong>
                    </button>
                  ))}
                </div>
                <small>
                  {isMerchant && mc
                    ? t(mc.counts.all ? "scope" : "noProducts", { market: marketText(i18n, mc.market, t) })
                    : t("crawlDelay")}
                </small>
              </>
            ) : null}
            {!canReview && syncing ? <s-text>{t("firstSync")}</s-text> : null}
            {isMerchant && mc?.failure && source.status !== "lost" ? (
              <s-banner tone="warning">{t(mc.failure)}</s-banner>
            ) : null}
          </>
        ) : null}
        {!present ? (
          <>
            <s-text>{t(service + "Intro")}</s-text>
            <div className="sg-inset">
              <strong>{t(service + "Consent")}</strong>
              <div>{t(service + "Access")}</div>
            </div>
          </>
        ) : null}
        {present && source.status !== "connected" ? <s-banner tone="warning">{t(source.status)}</s-banner> : null}
        {blocked ? <small>{t("disabled")}</small> : null}
        {!owner && !canReview ? <small>{t("owner")}</small> : null}
        <div className="sg-actions">
          {canReview ? (
            <s-button variant="primary" onClick={() => compare()}>
              {t(isMerchant ? "compare" : "review")}
            </s-button>
          ) : null}
          {owner && !blocked && source.status !== "connected" && (
            <s-button variant={isMerchant ? "primary" : "secondary"} onClick={connect}>
              {t(present ? "reconnect" : "connect", { service: serviceName })}
            </s-button>
          )}
          {owner && !blocked && source.status === "connected" && (
            <s-button
              icon="refresh"
              loading={busy === service}
              disabled={!!busy || syncing}
              onClick={() => void change(service, "refresh")}
            >
              {t("refresh")}
            </s-button>
          )}
        </div>
      </section>
    )
  }
  return (
    <div className="sd-google sg-stack">
      {warning}
      {view.page === "merchant" && mc?.updatedAt ? (
        <MerchantProducts {...details} merchant={mc} filter={view.filter} scope={view.scope} />
      ) : null}
      {view.page === "search" && sc ? (
        <SearchPages {...details} search={sc} filter={view.filter} scope={view.scope} />
      ) : null}
      {!(view.page === "merchant" && mc?.updatedAt) && !(view.page === "search" && sc) && (
        <div className="sd-columns">
          <div className="sd-column">
            {connection("merchant")}
            {connection("search")}
          </div>
          <aside className="sd-column">
            <section className="sd-card sg-stack">
              <div className="sg-row">
                <h2 className="sg-actions">
                  <s-icon type="email" />
                  {t("reports")}
                </h2>
                <s-badge tone={frequency ? "success" : "neutral"}>{t(frequency ?? "off")}</s-badge>
              </div>
              <s-text>{t(frequency ? "reportBody" : "reportOff")}</s-text>
              {!dirty ? (
                <s-link href={"/structured-data/issues?section=" + emailReportsSection}>{t("manage")}</s-link>
              ) : null}
            </section>
            <section className="sd-card sg-stack">
              <h2>{t("feed")}</h2>
              <s-text>{t("feedBody")}</s-text>
              <div>
                <s-button variant="tertiary" onClick={() => onCoverage("/")}>
                  {t("coverage")}
                </s-button>
              </div>
            </section>
          </aside>
        </div>
      )}
      {modal && modal.mode !== "disconnect" ? (
        <GoogleSetup
          api={api}
          service={modal.service}
          popup={modal.popup}
          reuse={modal.mode === "edit"}
          saved={modal.mode === "edit" ? mc?.market : undefined}
          previous={modal.service === "merchant" ? mc?.account : sc?.siteUrl}
          onClose={(done) => {
            setModal(undefined)
            if (done) {
              setOverview(undefined)
              again()
            }
          }}
        />
      ) : null}
      {modal?.mode === "disconnect" ? (
        <s-modal
          ref={confirmation}
          id="sd-unlink"
          heading={t("confirmDisconnect", { service: t(modal.service) })}
          onAfterHide={() => setModal(undefined)}
        >
          <s-paragraph>
            {t(modal.service + "Disconnect", {
              account: modal.service === "merchant" ? accountLabel : (sc?.siteUrl ?? t("current"))
            })}
          </s-paragraph>
          <s-button slot="secondary-actions" commandFor="sd-unlink" command="--hide">
            {t("cancel")}
          </s-button>
          <s-button
            slot="primary-action"
            variant="primary"
            tone="critical"
            commandFor="sd-unlink"
            command="--hide"
            onClick={() => void change(modal.service, "disconnect")}
          >
            {t("disconnect")}
          </s-button>
        </s-modal>
      ) : null}
    </div>
  )
}
