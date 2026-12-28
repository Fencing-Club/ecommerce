import { useEffect, useRef, useState } from "preact/hooks"
import type { CoverageField, CoverageReport } from "../../../shared/structuredDataCoverage"
import type { AdminApi } from "../adminApi"
import { sendJson, workerJson, WorkerError } from "../workerApi"
import "./structuredData.css"
import { dateText, priceText, type View } from "./googleUi"
import { ProductFeedPanel } from "./ProductFeedPanel"
import { SourceReview } from "./SourceReview"
import "./google.css"

const actions = { provided: "details", missing: "reviewGap", unverified: "why", filled: "how" }
function fieldHint(field: CoverageField) {
  if (field.overlap) {
    return "overlap"
  }
  if (field.status === "missing" && field.property === "gtin") {
    return "barcodeHelp"
  }
  if (field.merchantKit && field.status === "unverified") {
    return "owned"
  }
  return field.status + "Hint"
}
function sourceName(field: CoverageField) {
  if (field.overlap) {
    return "both"
  }
  if (field.merchantKit) {
    return "merchant"
  }
  if (field.status === "provided") {
    return "external"
  }
  return field.status === "missing" ? "noneFound" : "unknown"
}
const size = 8
const tones = {
  missing: "warning",
  filled: "success",
  unverified: "neutral",
  provided: "neutral"
} as const
type CoverageSectionProps = { api: AdminApi; initialPath?: string; zone?: string; onGoogle?: (view: View) => void }
export function CoverageSection({ api, initialPath = "/", zone = "UTC", onGoogle }: CoverageSectionProps) {
  const t = (name: string, options?: Record<string, string | number>) =>
    api.i18n.translate("structuredData.coverage." + name, options)
  const [path, setPath] = useState(initialPath)
  const pathField = useRef<HTMLElementTagNameMap["s-text-field"]>(null)
  useEffect(() => {
    const field = pathField.current
    function submitOnEnter(event: KeyboardEvent) {
      if (event.key === "Enter" && !event.isComposing) {
        event.preventDefault()
        field?.closest("form")?.requestSubmit()
      }
    }
    field?.addEventListener("keydown", submitOnEnter)
    return () => field?.removeEventListener("keydown", submitOnEnter)
  }, [])
  const [request, setRequest] = useState({ path: initialPath, render: false })
  const [filter, setFilter] = useState("")
  const [start, setStart] = useState(0)
  const [result, setResult] = useState<CoverageReport>()
  const [failure, setFailure] = useState("")
  const [source, setSource] = useState("")
  const [status, setStatus] = useState("")
  const [pair, setPair] = useState<number>()
  const [code, setCode] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    setFailure("")
    setResult(undefined)
    setStart(0)
    setFilter("")
    setSource("")
    setStatus("")
    setPair(undefined)
    setCode(false)
    workerJson<CoverageReport>(api, "/api/structured-data/coverage", sendJson("POST", request, controller.signal)).then(
      (report) => {
        if (controller.signal.aborted) {
          return
        }
        if (!Array.isArray(report?.entities)) {
          setFailure("failed")
          return
        }
        setResult(report)
      },
      (error) => {
        if (controller.signal.aborted) {
          return
        }
        const code = error instanceof WorkerError ? error.code : undefined
        setFailure(code && ["invalid", "permission", "password"].includes(code) ? code : "failed")
      }
    )
    return () => controller.abort()
  }, [api, request])
  const query = filter.trim().toLowerCase()
  const labels: Record<string, string> = {
    name: "productName",
    price: "price",
    gtin: "barcode",
    availability: "availability",
    ratingValue: "rating",
    bestRating: "maximumRating",
    worstRating: "minimumRating",
    ratingCount: "numberOfRatings",
    reviewCount: "numberOfReviews",
    merchantReturnDays: "days",
    shippingRate: "shippingCost",
    brand: "brand"
  }
  const rows =
    result?.entities
      .flatMap((entity) =>
        entity.fields.map((field) => {
          const owner = sourceName(field)
          const fallback = /^gtin\d+$/.test(field.property) ? t("barcode") : field.property
          const label = Object.hasOwn(labels, field.property) ? labels[field.property] : undefined
          const name = label && !(field.property === "name" && !entity.types.includes("Product")) ? t(label) : fallback
          return { entity, field, owner, name }
        })
      )
      .filter(
        ({ entity, field, name, owner }) =>
          (!source || source === owner || (owner === "both" && ["external", "merchant"].includes(source))) &&
          (!status || field.status === status) &&
          (!query ||
            [...entity.types, entity.id, name, field.property, ...field.values].some((v) =>
              v.toLowerCase().includes(query)
            ))
      ) ?? []
  const htmlStatus = result?.rendered === false ? "htmlOnly" : "limits"
  const busy = !result && !failure
  const inspect = () => setRequest({ path: path.trim(), render: true })
  const pairs = result?.comparisons ?? []
  const when = result?.checkedAt ? dateText(api.i18n, result.checkedAt, zone) : ""
  const variant = result?.variant
  function displayValue(field: CoverageField, fields: CoverageField[], value: string) {
    const single = (name: string) => {
      const related = fields.find((other) => other.property === name)
      return related?.values.length === 1 ? related.values[0] : undefined
    }
    if (field.property === "merchantReturnDays" && /^\d+$/.test(value)) {
      return t("dayCount", { count: Number(value) })
    }
    const max = single("bestRating")
    if (field.property === "ratingValue" && max) {
      return t("outOf", { value, max })
    }
    if (["price", "lowPrice", "highPrice"].includes(field.property)) {
      const currencies = new Set(
        pairs
          .flat()
          .filter(
            (side) => side.property === field.property && side.value === value && field.scripts.includes(side.script)
          )
          .map((entry) => entry.currency)
      )
      return priceText(
        api.i18n,
        value,
        single("priceCurrency") ?? (currencies.size === 1 ? [...currencies][0] : undefined)
      )
    }
    return value
  }
  if (result && pair !== undefined && pairs[pair]) {
    return (
      <SourceReview
        api={api}
        t={t}
        report={result}
        pair={pairs[pair]}
        when={when}
        zone={zone}
        onGoogle={onGoogle}
        onBack={() => setPair(undefined)}
        onCheck={inspect}
      />
    )
  }
  function choose(index: number) {
    setPair(index)
    requestAnimationFrame(() => document.getElementById("sd-evidence-title")?.focus())
  }
  return (
    <div className="sg-stack">
      <section className="sd-card sd-coverage">
        <h2>{t("heading")}</h2>
        <form
          className="sd-coverage-form"
          onSubmit={(e) => {
            e.preventDefault()
            if (!busy) {
              inspect()
            }
          }}
        >
          <s-text-field
            ref={pathField}
            label={t("path")}
            value={path}
            onInput={(e) => setPath(e.currentTarget.value)}
          />
          <s-button type="submit" variant="primary" loading={busy} disabled={busy}>
            {t(failure ? "retry" : "check")}
          </s-button>
        </form>
        {failure ? <s-banner tone="critical">{t(failure)}</s-banner> : null}
        <small aria-live="polite">
          {result
            ? (when ? t("checked", { date: when }) + " " : "") + t(result.rendered ? "rendered" : htmlStatus)
            : t("help")}
        </small>
      </section>
      {result ? (
        <>
          <section className="sd-card sg-stack">
            <div className="sg-row">
              <div className="sg-identity">
                {variant?.image ? <s-thumbnail src={variant.image} alt="" /> : null}
                <div>
                  <h2>{variant?.title ?? result.path}</h2>
                  {variant ? <small>{[variant.option, variant.sku].filter(Boolean).join(" / ")}</small> : null}
                </div>
              </div>
            </div>
            {result.incomplete ? <s-banner tone="warning">{t("incomplete")}</s-banner> : null}
            {pairs.length ? (
              <s-banner tone="warning">
                <div className="sg-stack">
                  {pairs.map(([a, b], i) => (
                    <div key={i} className="sg-row">
                      <div>
                        <strong>{a.property === "price" ? t("two-prices") : a.property}</strong>
                        <div>
                          {api.i18n.formatList([a, b].map((row) => priceText(api.i18n, row.value, row.currency)))}
                          {a.variant && a.variant !== variant?.id ? " (" + t("variant", { id: a.variant }) + ")" : ""}
                          {variant &&
                          a.property === "price" &&
                          a.variant === variant.id &&
                          variant.currency === a.currency ? (
                            <div>
                              {t("localPrice", {
                                price: priceText(api.i18n, variant.price, variant.currency),
                                country: api.i18n.formatCountry(variant.country)
                              })}
                            </div>
                          ) : null}
                        </div>
                      </div>
                      <button type="button" className="sg-link" onClick={() => choose(i)}>
                        {t(a.property === "price" ? "reviewPrices" : "reviewSources")}
                      </button>
                    </div>
                  ))}
                  {result.moreComparisons ? <small>{t("moreComparisons")}</small> : null}
                </div>
              </s-banner>
            ) : null}
            {result.notices
              .filter((n) => !pairs.length || !["two-prices", "conflicting-properties"].includes(n.rule))
              .map((n, i) => (
                <s-banner key={i} tone={n.rule === "matching-properties" ? "info" : "warning"} heading={t(n.rule)}>
                  {n.fields.join(", ")} {t(n.rule === "matching-properties" ? "repeatHelp" : "action")}
                </s-banner>
              ))}
            <div className="sg-tools">
              <s-text-field
                label={t("filter")}
                labelAccessibilityVisibility="exclusive"
                placeholder={t("filter")}
                value={filter}
                onInput={(e) => {
                  setFilter(e.currentTarget.value)
                  setStart(0)
                }}
              />
              <s-select
                label={t("source")}
                labelAccessibilityVisibility="exclusive"
                value={source}
                onChange={(e) => {
                  setSource(e.currentTarget.value)
                  setStart(0)
                }}
              >
                {["", "external", "merchant", "both", "noneFound", "unknown"].map((k) => (
                  <s-option key={k} value={k}>
                    {t(k || "sources")}
                  </s-option>
                ))}
              </s-select>
              <s-select
                label={t("status")}
                labelAccessibilityVisibility="exclusive"
                value={status}
                onChange={(e) => {
                  setStatus(e.currentTarget.value)
                  setStart(0)
                }}
              >
                {["", "provided", "filled", "missing", "unverified"].map((k) => (
                  <s-option key={k} value={k}>
                    {t(k || "statuses")}
                  </s-option>
                ))}
              </s-select>
            </div>
            {rows.length ? (
              <>
                <table className="sg-table">
                  <thead>
                    <tr>
                      {["property", "value", "source", "status"].map((k) => (
                        <th key={k} scope="col">
                          {t(k)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.slice(start, start + size).map(({ entity, field, owner, name }, i) => {
                      return (
                        <tr key={start + i}>
                          <th scope="row">
                            {name}
                            <small>
                              {entity.types.join(", ") || t("other")} / {field.property}
                            </small>
                          </th>
                          <td data-label={t("value")}>
                            <div>
                              {api.i18n.formatList(
                                field.values.slice(0, 3).map((value) => displayValue(field, entity.fields, value))
                              ) || t(field.status === "missing" ? "noValue" : "withheld")}

                              {field.values.length > 3 ||
                              entity.id ||
                              field.status !== "provided" ||
                              field.overlap ||
                              field.scripts.length > 1 ? (
                                <details>
                                  <summary>{t(actions[field.status])}</summary>
                                  {entity.id ? <small>{entity.id}</small> : null}
                                  {field.values.slice(3).map((v) => (
                                    <div key={v}>{v}</div>
                                  ))}
                                  <small>{t(fieldHint(field))}</small>
                                  {field.scripts.map((n) => (
                                    <small key={n}>
                                      {t(result.sources?.[n - 1]?.stage ?? "unknown")} ({n})
                                    </small>
                                  ))}
                                </details>
                              ) : null}
                            </div>
                          </td>
                          <td data-label={t("source")}>{t(owner)}</td>
                          <td data-label={t("status")}>
                            <s-badge tone={tones[field.status]}>{t(field.status)}</s-badge>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
                <div className="sg-row">
                  <small aria-live="polite">
                    {t("range", { start: start + 1, end: Math.min(rows.length, start + size), total: rows.length })}
                  </small>
                  {rows.length > size ? (
                    <div className="sg-actions">
                      <s-button disabled={!start} onClick={() => setStart(start - size)}>
                        {t("previous")}
                      </s-button>
                      <s-button disabled={start + size >= rows.length} onClick={() => setStart(start + size)}>
                        {t("next")}
                      </s-button>
                    </div>
                  ) : null}
                </div>
              </>
            ) : (
              <s-text>{t(result.entities.length ? "none" : "empty")}</s-text>
            )}
          </section>
          <section className="sd-card sg-stack">
            <h2>{t("read")}</h2>
            <s-text>{t("explain")}</s-text>
            <div className="sg-actions">
              {result.google?.merchant && onGoogle && result.path.includes("/products/") ? (
                <s-button
                  variant="tertiary"
                  onClick={() => onGoogle({ page: "merchant", scope: { path: result.path, variant: variant?.id } })}
                >
                  {t("compareMerchant")}
                </s-button>
              ) : null}
              {result.google?.search && onGoogle ? (
                <s-button variant="tertiary" onClick={() => onGoogle({ page: "search", scope: { path: result.path } })}>
                  {t("searchPages")}
                </s-button>
              ) : null}
              <s-button variant="tertiary" aria-expanded={code} onClick={() => setCode(!code)}>
                {t(code ? "hideCode" : "viewCode")}
              </s-button>
            </div>
            {code ? (
              <div className="sg-inset">
                <small>{t("safeExcerpt")}</small>
                <pre>
                  {JSON.stringify(
                    result.entities.map((entity) => ({
                      "@type": entity.types,
                      ...Object.fromEntries(
                        entity.fields.filter((f) => f.values.length).map((f) => [f.property, f.values])
                      )
                    })),
                    null,
                    2
                  )}
                </pre>
              </div>
            ) : null}
            {result.feed ? <ProductFeedPanel feed={result.feed} t={t} /> : null}
          </section>
        </>
      ) : null}
    </div>
  )
}
