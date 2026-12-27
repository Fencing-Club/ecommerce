import { useEffect, useState } from "preact/hooks"
import {
  listingPageSize,
  merchantFilters,
  merchantHome,
  properties,
  type ListingPage,
  type ProductComparison,
  type Property
} from "../../../shared/googleComparisons"
import { SectionSwitcher } from "../SectionSwitcher"
import { workerJson, WorkerError } from "../workerApi"
import {
  words,
  dateText,
  googlePath,
  marketText,
  optionText,
  priceText,
  errorText,
  type Connected,
  type ReportProps
} from "./googleUi"

type MerchantProductsProps = ReportProps & { merchant: Connected }
const tones = {
  disapproved: "critical",
  limited: "warning",
  approved: "success",
  pending: "info",
  unknown: "neutral"
} as const

export function MerchantProducts({
  api,
  merchant,
  overview,
  t,
  busy,
  zone,
  onRefresh,
  onCoverage,
  onBack,
  filter,
  scope
}: MerchantProductsProps) {
  const { i18n } = api
  const [group, setGroup] = useState(
    merchantFilters.find((key) => key === filter) ??
      (scope ? "all" : (merchantFilters.find((k) => merchant.counts[k]) ?? "all"))
  )
  const [field, setField] = useState("")
  const [query, setQuery] = useState("")
  const [target, setTarget] = useState(scope)
  const [start, setStart] = useState(0)
  const [list, setList] = useState<ListingPage>()
  const [error, setError] = useState("")
  const [reload, setReload] = useState(0)
  const [detail, setDetail] = useState<ProductComparison>()
  const { updatedAt, market } = merchant
  useEffect(() => {
    const controller = new AbortController()
    const translate = words(api)
    const params = new URLSearchParams({ at: String(updatedAt), group, field, q: query, start: String(start) })
    if (target?.variant) {
      params.set("variant", target.variant)
    }
    if (target?.path) {
      params.set("path", target.path)
    }
    setList(undefined)
    setError("")
    setDetail(undefined)
    const timer = window.setTimeout(
      () => {
        workerJson<ListingPage>(api, googlePath + "/listings?" + params, { signal: controller.signal })
          .then((found) => {
            if (controller.signal.aborted) {
              return
            }
            if (start && start >= found.total) {
              setStart(0)
              return
            }
            setList(found)
            if (target?.variant && found.total === 1) {
              setDetail(found.rows[0])
            }
          })
          .catch((err) => {
            if (!controller.signal.aborted) {
              setError(
                err instanceof WorkerError && err.status === 409 ? translate("stale") : errorText(err, translate)
              )
            }
          })
      },
      query ? 260 : 0
    )
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [group, field, query, start, api, target, reload, updatedAt])
  const back = () => {
    if (detail) {
      setDetail(undefined)
    } else {
      onBack()
    }
  }
  const refresh =
    overview.owner && merchant.status === "connected" ? (
      <s-button icon="refresh" loading={busy} disabled={busy || merchant.syncing} onClick={() => onRefresh("merchant")}>
        {t(merchant.syncing ? "syncing" : "refresh")}
      </s-button>
    ) : null
  const marketLabel = marketText(i18n, market, t)
  const status = (row: ProductComparison) => <s-badge tone={tones[row.approval]}>{t("status." + row.approval)}</s-badge>
  const product = (row: ProductComparison) => (
    <div className="sg-identity">
      <span className="sd-thumbnail">
        {row.image ? <s-thumbnail size="small" src={row.image} alt="" /> : <s-icon type="image" />}
      </span>
      <div>
        <strong>{row.title}</strong>
        <small>{optionText(row)}</small>
      </div>
    </div>
  )
  function format(key: Property, value?: string, currency?: string) {
    if (!value) {
      return t("missingValue")
    }
    if (key === "price") {
      return priceText(i18n, value, currency)
    }
    if (key === "availability" || key === "itemCondition") {
      return [
        "InStock",
        "OutOfStock",
        "PreOrder",
        "BackOrder",
        "NewCondition",
        "UsedCondition",
        "RefurbishedCondition"
      ].includes(value)
        ? t("value." + value)
        : value
    }
    return value
  }
  const overviewLabel = merchant.multiple ? "allListings" : "allVariants"
  const propertiesFor = (row: ProductComparison) => i18n.formatList(row.differences.map((k) => t("property." + k)))
  return (
    <>
      <div>
        <s-button icon="arrow-left" variant="tertiary" onClick={back}>
          {t(detail ? "products" : "connections")}
        </s-button>
      </div>
      {merchant.failure || merchant.status === "lost" ? (
        <s-banner tone="warning">{t(merchant.status === "lost" ? "lost" : (merchant.failure ?? "failed"))}</s-banner>
      ) : null}
      {detail ? (
        <>
          <section className="sd-card sg-stack">
            <div className="sg-row">
              <h2 tabIndex={-1}>{product(detail)}</h2>
              {status(detail)}
            </div>
            {detail.issues.length || detail.approval === "disapproved" ? (
              <s-banner tone={detail.approval === "disapproved" ? "critical" : "warning"} heading={t("googleFinding")}>
                {detail.issues.length ? detail.issues.map((issue) => <div key={issue}>{issue}</div>) : t("seeListing")}
                <s-link href={merchantHome} target="_blank">
                  {t("open", { service: t("merchant") })}
                </s-link>
              </s-banner>
            ) : null}
            {detail.reason ? <s-banner tone="warning">{t("reason." + detail.reason)}</s-banner> : null}
            <div className="sg-row">
              <div>
                <strong>{marketLabel}</strong>
                <small>{t("offer", { label: market.label, offer: detail.offer })}</small>
              </div>
              {refresh}
            </div>
            <table className="sg-table">
              <thead>
                <tr>
                  {["propertyLabel", "shopify", "markup", "merchantShort", "comparison"].map((k) => (
                    <th key={k} scope="col">
                      {t(k)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {properties.map((key) => {
                  const values = Array.from(new Set(detail.markup.map((m) => format(key, m[key], m.priceCurrency))))
                  const different = detail.differences.includes(key)
                  const missing =
                    values.includes(t("missingValue")) ||
                    !detail.google[key] ||
                    (!detail.shopify[key] && key !== "itemCondition")
                  const unknown = detail.reason || !values.length
                  let verdict = key === "itemCondition" ? "bothAgree" : "matches"
                  if (unknown) {
                    verdict = "unverified"
                  } else if (missing) {
                    verdict = "missingValue"
                  } else if (different) {
                    verdict = "different"
                  }
                  const mismatchTone = verdict === "unverified" ? "neutral" : "warning"
                  return (
                    <tr key={key}>
                      <th scope="row">{t("property." + key)}</th>
                      <td data-label={t("shopify")}>
                        {key === "itemCondition" || !detail.product
                          ? t("notCompared")
                          : format(key, detail.shopify[key], detail.shopify.priceCurrency)}
                      </td>
                      <td data-label={t("markup")}>{i18n.formatList(values) || t("notCompared")}</td>
                      <td data-label={t("merchantShort")}>
                        {format(key, detail.google[key], detail.google.priceCurrency)}
                      </td>
                      <td data-label={t("comparison")}>
                        <s-badge tone={verdict === "matches" || verdict === "bothAgree" ? "success" : mismatchTone}>
                          {t(verdict)}
                        </s-badge>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            <div className="sg-actions">
              {detail.path ? (
                <s-button variant="primary" onClick={() => onCoverage(detail.path ?? "/")}>
                  {t("reviewMarkup")}
                </s-button>
              ) : null}
              {detail.product ? (
                <s-button href={"shopify://admin/products/" + detail.product + "/variants/" + detail.variant}>
                  {t("edit")}
                </s-button>
              ) : null}
            </div>
          </section>
          <div className="sd-columns">
            <section className="sd-card sg-stack">
              <h2>{t("resolve")}</h2>
              <ol className="sg-steps">
                {["checkVariant", "checkSource", "checkAgain"].map((k) => (
                  <li key={k}>{t(k)}</li>
                ))}
              </ol>
              {detail.path && detail.variant ? (
                <s-link
                  href={new URL(detail.path + "?variant=" + detail.variant, merchant.storefront).href}
                  target="_blank"
                >
                  {t("visit")}
                </s-link>
              ) : null}
            </section>
            <aside className="sd-card sg-stack">
              <h2>{t("lastChecked")}</h2>
              {(
                [
                  ["shopify", detail.shopifyAt],
                  ["markup", detail.markupAt],
                  ["merchantShort", detail.googleAt]
                ] as const
              ).map(([key, at]) => (
                <div className="sg-row" key={key}>
                  <span>{t(key)}</span>
                  <small>{at ? dateText(i18n, at, zone) : t("notCompared")}</small>
                </div>
              ))}
              <small>{t("complete", { date: dateText(i18n, updatedAt, zone) })}</small>
            </aside>
          </div>
        </>
      ) : (
        <section className="sd-card sg-stack">
          <div className="sg-row">
            <div>
              <h2 tabIndex={-1}>{t("products")}</h2>
              <small>
                {merchant.name} ({merchant.account})
              </small>
            </div>
            {refresh}
          </div>
          <div>
            <strong>{marketLabel}</strong>
            <small>{t("selectionDate", { label: market.label, date: dateText(i18n, updatedAt, zone) })}</small>
          </div>
          <s-divider />
          <SectionSwitcher
            label={t("filterProducts")}
            options={merchantFilters.map((id) => ({
              id,
              label: t(id === "all" ? overviewLabel : id) + " (" + i18n.formatNumber(merchant.counts[id]) + ")"
            }))}
            selected={group}
            onSelect={(id) => {
              setGroup(id)
              setStart(0)
              setTarget(undefined)
            }}
            selectedLabel={(section) => t("selected", { section })}
          />
          <div className="sg-tools">
            <s-search-field
              labelAccessibilityVisibility="exclusive"
              label={t("findProduct")}
              placeholder={t("findProduct")}
              value={query}
              onInput={(e) => {
                setQuery(e.currentTarget.value)
                setStart(0)
              }}
            />
            <s-select
              label={t("propertyLabel")}
              labelAccessibilityVisibility="exclusive"
              value={field}
              onChange={(e) => {
                setField(e.currentTarget.value)
                setStart(0)
              }}
            >
              <s-option value="">{t("allProperties")}</s-option>
              {properties.map((k) => (
                <s-option key={k} value={k}>
                  {t("property." + k)}
                </s-option>
              ))}
            </s-select>
          </div>
          {target ? (
            <div className="sg-row">
              <span>{target.path}</span>
              <s-button onClick={() => setTarget(undefined)}>{t("clear")}</s-button>
            </div>
          ) : null}
          {error ? (
            <s-banner tone="critical">
              {error}
              <s-button slot="secondary-actions" onClick={() => setReload((r) => r + 1)}>
                {t("retry")}
              </s-button>
            </s-banner>
          ) : null}
          {!error && !list && <s-spinner accessibilityLabel={t("loading")} />}
          {!error && list && !list.total && (
            <div className="sg-row">
              {t(target ? "noOffer" : "noResults")}
              <s-button
                onClick={() => {
                  setQuery("")
                  setField("")
                  setGroup("all")
                  setTarget(undefined)
                  setStart(0)
                }}
              >
                {t("clear")}
              </s-button>
            </div>
          )}
          {!error && list && list.total > 0 && (
            <>
              <table className="sg-table">
                <thead>
                  <tr>
                    <th scope="col">{t("variant")}</th>
                    <th scope="col">{t("differences")}</th>
                    <th scope="col">{t("googleStatus")}</th>
                    <th aria-label={t("actions")} />
                  </tr>
                </thead>
                <tbody>
                  {list.rows.map((row) => (
                    <tr key={row.offer}>
                      <th scope="row">{product(row)}</th>
                      <td data-label={t("differences")}>
                        {row.reason ? t("unverified") : propertiesFor(row) || t("matches")}
                      </td>
                      <td data-label={t("googleStatus")}>{status(row)}</td>
                      <td>
                        <s-button
                          variant="tertiary"
                          accessibilityLabel={t("reviewRow", { product: row.title + " " + optionText(row) })}
                          onClick={() => {
                            setDetail(row)
                            requestAnimationFrame(() => document.querySelector<HTMLElement>(".sd-google h2")?.focus())
                          }}
                        >
                          {t("reviewAction")}
                        </s-button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="sg-row">
                <small aria-live="polite">
                  {t("range", { start: start + 1, end: start + list.rows.length, total: list.total })}
                </small>
                <div className="sg-actions">
                  <s-button disabled={!start} onClick={() => setStart(start - listingPageSize)}>
                    {t("prev")}
                  </s-button>
                  <s-button
                    disabled={start + listingPageSize >= list.total}
                    onClick={() => setStart(start + listingPageSize)}
                  >
                    {t("next")}
                  </s-button>
                </div>
              </div>
            </>
          )}
          <small>{t("approvalNote")}</small>
        </section>
      )}
    </>
  )
}
