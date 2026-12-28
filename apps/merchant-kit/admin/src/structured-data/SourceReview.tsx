import { useEffect, useRef, useState } from "preact/hooks"
import type { CoverageReport, CoverageValue } from "../../../shared/structuredDataCoverage"
import type { Translate } from "../../../shared/translate"
import type { AdminApi } from "../adminApi"
import { dateText, priceText, type View } from "./googleUi"

type SourceReviewProps = {
  api: AdminApi
  t: Translate
  report: CoverageReport
  pair: [CoverageValue, CoverageValue]
  when: string
  zone?: string
  onGoogle?: (view: View) => void
  onBack: () => void
  onCheck: () => void
}
function excerptLines(entry: CoverageValue, verifiedSku?: string) {
  const snippet = entry.excerpt
  const key = entry.property.split(".").at(-1) ?? entry.property
  const fields = {
    ...(snippet?.type ? { "@type": snippet.type } : {}),
    ...(snippet?.sku && snippet.sku === verifiedSku ? { sku: snippet.sku } : {}),
    ...(snippet?.currency ? { priceCurrency: snippet.currency } : {}),
    [key]: snippet?.value ?? entry.value
  }
  return JSON.stringify(fields, null, 2).split("\n")
}

export function SourceReview({
  api,
  t,
  report,
  pair,
  when,
  zone = "UTC",
  onGoogle,
  onBack,
  onCheck
}: SourceReviewProps) {
  const [open, setOpen] = useState<number>()
  const dialog = useRef<HTMLElementTagNameMap["s-modal"]>(null)
  useEffect(() => {
    if (open !== undefined) {
      dialog.current?.showOverlay()
    }
  }, [open])
  const { i18n } = api
  const price = pair[0].property === "price"
  const variant = pair[0].variant && report.variant?.id === pair[0].variant ? report.variant : undefined
  const rows = pair.map((entry) => {
    const source = report.sources?.[entry.script - 1]
    const value = priceText(i18n, entry.value, entry.currency)
    const location = t(source?.stage ?? "unknown")
    const owner = t(source?.owner ?? "unknown")
    let note = "codeUnknown"
    if (source?.owner === "merchant") {
      note = "codeKit"
    } else if (source?.stage === "original" || source?.stage === "added") {
      if (source.stage === "added") {
        note = price ? "codePriceAdded" : "codeAdded"
      } else {
        note = price ? "codePriceOriginal" : "codeOriginal"
      }
    }
    return { entry, value, location, owner, note: t(note) }
  })
  const selected = open === undefined ? undefined : rows[open]
  const lines = selected ? excerptLines(selected.entry, variant?.sku) : []
  const field = selected?.entry.property
  const path = selected?.entry.excerpt?.type === "Offer" ? "offers." + field : field
  const listing = price && variant && report.google?.listing?.variant === variant.id ? report.google.listing : undefined
  const crawl = report.google?.crawl
  const variantLabel = pair[0].variant ? t("variant", { id: pair[0].variant }) : ""
  const product = variant
    ? [variant.title, variant.option, variant.sku, variant.country].filter(Boolean).join(" / ")
    : report.path
  const evidence = [
    product,
    report.path,
    when,
    pair[0].variant ? t("variant", { id: pair[0].variant }) : "",
    ...rows.map(({ entry, value, location, owner }) =>
      [entry.property, value, entry.currency, location, owner].filter(Boolean).join(" / ")
    )
  ]
    .filter(Boolean)
    .join("\n")
  const [copyFailed, setCopyFailed] = useState(false)
  const block = selected ? t(report.rendered ? "renderedBlock" : "block", { number: selected.entry.script }) : ""
  const reportText = selected ? [evidence, block, ...lines].join("\n") : evidence
  async function copy() {
    try {
      await navigator.clipboard.writeText(reportText)
      setCopyFailed(false)
      api.toast.show(t("copied"))
    } catch {
      setCopyFailed(true)
    }
  }
  const scope = { path: report.path, variant: pair[0].variant }
  return (
    <>
      <div>
        <s-button variant="tertiary" icon="arrow-left" onClick={onBack}>
          {t("heading")}
        </s-button>
      </div>
      <div className="sd-columns">
        <div className="sd-column">
          <section className="sd-card sg-stack">
            <div className="sg-identity">
              {variant?.image ? <s-thumbnail src={variant.image} alt="" /> : null}
              <div>
                <h2 id="sd-evidence-title" tabIndex={-1}>
                  {variant?.title ?? report.path}
                </h2>
                <small>{variant ? [variant.option, variant.sku].filter(Boolean).join(" / ") : variantLabel}</small>
              </div>
            </div>
            <s-divider />
            <div className="sg-row">
              <strong>{price ? t("two-prices") : pair[0].property}</strong>
              <s-badge tone="warning">{t("needsReview")}</s-badge>
            </div>
            <div>
              {t(price ? "conflictPrices" : "conflictHelp")}
              {when ? <small>{t("checked", { date: when })}</small> : null}
            </div>
            <div>
              {price && variant ? (
                <div className="sg-row sg-inset">
                  <div>
                    <strong>{t("shopifyPrice")}</strong>
                    <small>
                      {i18n.formatCountry(variant.country)}, {variant.currency}
                    </small>
                  </div>
                  <strong>{priceText(i18n, variant.price, variant.currency)}</strong>
                </div>
              ) : null}
              {rows.map(({ entry, value, location, owner }, index) => {
                const comparable = price && variant && variant.currency === entry.currency
                const same = variant && Number(entry.value) === Number(variant.price)
                return (
                  <div key={index} className="sg-line">
                    <div className="sg-row">
                      <div>
                        <strong>{location}</strong>
                        <small>{owner}</small>
                      </div>
                      <div className="sg-actions">
                        <strong>{value}</strong>
                        {comparable ? (
                          <s-badge tone={same ? "success" : "warning"}>{t(same ? "same" : "different")}</s-badge>
                        ) : null}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="sg-link"
                      aria-haspopup="dialog"
                      onClick={() => {
                        setCopyFailed(false)
                        setOpen(index)
                      }}
                    >
                      {t("codeFor", { value })}
                    </button>
                  </div>
                )
              })}
            </div>
            <small>{t("publisher")}</small>
          </section>
          <section className="sd-card sg-stack">
            <h2>{t("nextSteps")}</h2>
            <ol className="sg-steps">
              {[price ? "checkPrice" : "checkValues", "keep", "recheckHelp"].map((key) => (
                <li key={key}>{t(key)}</li>
              ))}
            </ol>
            <div className="sg-actions">
              <s-button variant="primary" onClick={onCheck}>
                {t("recheck")}
              </s-button>
              {report.feed ? (
                <s-button href={report.feed.url + (scope.variant ? "?variant=" + scope.variant : "")} target="_blank">
                  {t("visit")}
                </s-button>
              ) : null}
            </div>
          </section>
        </div>
        <aside className="sd-column">
          {report.google?.merchant && onGoogle && scope.variant ? (
            <section className="sd-card sg-stack">
              <h2>{t("merchantHeading")}</h2>
              {listing ? (
                <div>
                  <s-text>
                    {t("listingPrice", {
                      date: dateText(i18n, listing.at, zone),
                      price: priceText(i18n, listing.price, listing.currency)
                    })}
                  </s-text>
                  {listing.issue ? <small>{listing.issue}</small> : null}
                </div>
              ) : (
                <s-text>{t("merchantHelp")}</s-text>
              )}
              <div>
                <s-button variant="tertiary" onClick={() => onGoogle({ page: "merchant", scope })}>
                  {t("compareMerchant")}
                </s-button>
              </div>
            </section>
          ) : null}
          {report.google?.search && onGoogle ? (
            <section className="sd-card sg-stack">
              <h2>{t("searchHeading")}</h2>
              {crawl ? (
                <div>
                  <s-text>{crawl.issue}</s-text>
                  <small>{t("googleCrawl", { date: dateText(i18n, crawl.at, zone) })}</small>
                </div>
              ) : (
                <s-text>{t("searchHelp")}</s-text>
              )}
              <div>
                <s-button variant="tertiary" onClick={() => onGoogle({ page: "search", scope })}>
                  {t("searchPages")}
                </s-button>
              </div>
            </section>
          ) : null}
          <section className="sd-card sg-stack">
            <h2>{t("helpTitle")}</h2>
            <s-text>{t("copyHelp")}</s-text>
            <div>
              <s-button icon="clipboard" onClick={() => void copy()}>
                {t("copy")}
              </s-button>
            </div>
            {copyFailed && !selected ? (
              <>
                <s-text>{t("copyFailed")}</s-text>
                <pre>{reportText}</pre>
              </>
            ) : null}
            {variant?.product ? (
              <s-link href={"shopify://admin/products/" + variant.product}>{t("edit")}</s-link>
            ) : null}
          </section>
        </aside>
      </div>
      {selected ? (
        <s-modal
          ref={dialog}
          id="sd-source-code"
          heading={t("codeFor", { value: selected.value })}
          onAfterHide={() => {
            setOpen(undefined)
            setCopyFailed(false)
          }}
        >
          <div className="sg-stack sg-snippet">
            <div>
              <strong>{selected.location}</strong>
              <small>{selected.owner}</small>
            </div>
            <div>{selected.note}</div>
            {when || variant ? (
              <small>
                {when ? t("checked", { date: when }) + " " : null}
                {variant && selected.entry.currency
                  ? t("codeMarket", { market: i18n.formatCountry(variant.country), currency: selected.entry.currency })
                  : null}
              </small>
            ) : null}
            <dl>
              <dt>{t("codeProduct")}</dt>
              <dd>{variant?.title ?? report.path}</dd>
              {variant?.option || variantLabel ? (
                <>
                  <dt>{t("codeVariant")}</dt>
                  <dd>{variant?.option || variantLabel}</dd>
                </>
              ) : null}
              <dt>{t("property")}</dt>
              <dd>{path}</dd>
            </dl>
            <s-divider />
            <strong>{t("codeDetails")}</strong>
            <small>{block}</small>
            <pre className="sg-json">
              <code>
                {lines.map((line, i) => (
                  <span className={i === lines.length - 2 ? "sg-highlight" : undefined} key={i}>
                    <span aria-hidden="true">{i + 1}</span>
                    {line}
                    {"\n"}
                  </span>
                ))}
              </code>
            </pre>
            <small>{t("safeExcerpt")}</small>
            {copyFailed ? (
              <>
                <s-text>{t("copyFailed")}</s-text>
                <pre>{reportText}</pre>
              </>
            ) : null}
            <div className="sg-row">
              <s-button icon="clipboard" onClick={() => void copy()}>
                {t("copy")}
              </s-button>
              <s-button variant="primary" commandFor="sd-source-code" command="--hide">
                {t("codeClose")}
              </s-button>
            </div>
          </div>
        </s-modal>
      ) : null}
    </>
  )
}
