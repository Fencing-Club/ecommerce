import { useEffect, useRef, useState } from "preact/hooks"
import type { BundleDiscount } from "../../../shared/adminApi"
import { isAmountPack, type Pack } from "../../../shared/offer"
import { estimatePack, packPrices } from "../../../shared/preview"
import type { AdminApi } from "../adminApi"
import { fetchProductCollections, fetchVariant, searchProducts, type CheckedProduct } from "./homeApi"
import { offersForProduct } from "./offerIndex"
import { type BundleTheme, bundleEditorUrl } from "./themeBundles"

type ProductCheckProps = {
  api: AdminApi
  productCombinations?: Map<string, boolean>
  discounts: BundleDiscount[]
  theme?: BundleTheme
  onEdit: (discount: BundleDiscount) => void
  date: (iso: string) => string
  describePacks: (packs: readonly Pack[]) => string
}

function Photo({ product }: { product: CheckedProduct }) {
  const [failed, setFailed] = useState(false)
  if (failed || !product.imageUrl) {
    return (
      <span className="bundle-photo" aria-hidden="true">
        <s-icon type="image" tone="neutral" />
      </span>
    )
  }
  return (
    <img
      className="bundle-photo"
      src={product.imageUrl}
      alt=""
      width="48"
      height="48"
      onError={() => setFailed(true)}
    />
  )
}

type Match = { product: CheckedProduct; collections: Set<string> }
type Choice = { product: CheckedProduct } | { variantId: string } | "picker"

export function ProductCheck({
  api,
  productCombinations,
  discounts,
  theme,
  onEdit,
  date,
  describePacks
}: ProductCheckProps) {
  const { translate: t, formatCurrency, formatList } = api.i18n
  const [text, setText] = useState("")
  const [results, setResults] = useState<CheckedProduct[]>()
  const [match, setMatch] = useState<Match>()
  const [failed, setFailed] = useState<Choice | "search">()
  const [busy, setBusy] = useState(false)
  const [quantity, setQuantity] = useState("1")
  const field = useRef<HTMLElementTagNameMap["s-search-field"]>(null)
  const picker = useRef<HTMLElementTagNameMap["s-button"]>(null)
  const change = useRef<HTMLElementTagNameMap["s-button"]>(null)
  const amount = useRef<HTMLElementTagNameMap["s-number-field"]>(null)
  const retry = useRef<HTMLElementTagNameMap["s-button"]>(null)
  const cancelledRef = useRef(false)
  const requestRef = useRef(0)
  useEffect(() => {
    if (match) {
      ;(amount.current ?? change.current)?.focus()
    } else {
      field.current?.focus()
    }
  }, [match])
  useEffect(() => {
    if (busy) {
      return
    }
    if (failed && failed !== "search") {
      retry.current?.focus()
    } else if (cancelledRef.current) {
      cancelledRef.current = false
      picker.current?.focus()
    }
  }, [busy, failed])
  useEffect(() => {
    if (match || busy || failed || results || !text.trim()) {
      return
    }
    let current = true
    const timer = setTimeout(
      () =>
        void searchProducts(api.query, text.trim())
          .then((products) => {
            if (current) {
              setResults(products)
            }
          })
          .catch(() => {
            if (current) {
              setFailed("search")
            }
          }),
      250
    )
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [api, text, match, busy, failed, results])
  async function choose(choice: Choice) {
    if (busy) {
      return
    }
    setBusy(true)
    setFailed(undefined)
    const token = ++requestRef.current
    let selection = choice
    try {
      if (selection === "picker") {
        const variant = await api.pickVariant()
        if (!variant) {
          cancelledRef.current = true
          return
        }
        selection = { variantId: variant.id }
      }
      const product = "product" in selection ? selection.product : await fetchVariant(api.query, selection.variantId)
      const collections = await fetchProductCollections(api.query, product.id)
      if (requestRef.current !== token) {
        return
      }
      const first = offersForProduct(discounts, product.id, collections).find(
        (live) => live.discount.status === "ACTIVE"
      )
      setQuantity(String(first?.offer.defaultQuantity ?? first?.offer.packs[0]?.quantity ?? 1))
      setMatch({ product, collections })
    } catch {
      if (requestRef.current === token) {
        setFailed(selection)
      }
    } finally {
      if (requestRef.current === token) {
        setBusy(false)
      }
    }
  }
  function searchStatus() {
    if (busy) {
      return t("check.loading")
    }
    if (text.trim() && !failed && !results) {
      return t("bundles.searching")
    }
    return results?.length === 0 ? t("check.noResults") : null
  }
  const status = searchStatus()
  const matches = match ? offersForProduct(discounts, match.product.id, match.collections) : []
  const [live, ...others] = matches.filter((item) => item.discount.status === "ACTIVE")
  const scheduled = matches.filter((item) => item.discount.status === "SCHEDULED")
  const product = match?.product
  const template = product?.template ?? "product"
  const placement = theme?.placements.get(template) ?? "unknown"
  const count = Number(quantity)
  const packs = live?.offer.packs ?? []
  const estimate = product ? estimatePack(packs, product.price.amount, count, product.price.currencyCode) : undefined
  const money = (value: number) => formatCurrency(value, { currency: product?.price.currencyCode ?? "" })
  const combined = live
    ? [
        ...(productCombinations?.get(live.discount.id) ? [t("bundles.product")] : []),
        ...(live.discount.combinesWithOrderDiscounts ? [t("bundles.order")] : []),
        ...(live.discount.combinesWithShipping ? [t("bundles.shipping")] : [])
      ]
    : []
  const types = combined.length ? t("bundles.combined", { types: formatList(combined) }) : t("bundles.noTypes")
  return (
    <>
      {failed && (
        <s-banner tone="critical">
          {t("bundles.queryError")}
          <s-button
            ref={retry}
            icon="refresh"
            slot="secondary-actions"
            onClick={() => {
              if (failed === "search") {
                setFailed(undefined)
                field.current?.focus()
              } else {
                void choose(failed)
              }
            }}
          >
            {t("tryAgain")}
          </s-button>
        </s-banner>
      )}
      {!product ? (
        <section className="bundle-card">
          <p>{t("bundles.checkIntro")}</p>
          <div className="bundle-tools">
            <div className="bundle-search">
              <s-search-field
                ref={field}
                label={t("check.search")}
                labelAccessibilityVisibility="exclusive"
                placeholder={t("check.search")}
                value={text}
                disabled={busy}
                onInput={(event) => {
                  setText(event.currentTarget.value)
                  setFailed(undefined)
                  setResults(undefined)
                }}
              />
            </div>
            <s-button ref={picker} variant="secondary" onClick={() => void choose("picker")} disabled={busy}>
              {t("bundles.choose")}
            </s-button>
          </div>
          <output className={status ? undefined : "bundle-sr"}>
            {status ?? (results?.length ? t("appliesTo.products", { count: results.length }) : null)}
          </output>
          {results?.map((item) => (
            <s-clickable
              borderRadius="base"
              key={item.id}
              disabled={busy}
              onClick={() => void choose({ product: item })}
            >
              <span className="bundle-result">
                <Photo product={item} />
                <strong>{item.title}</strong>
                <span>
                  {t("bundles.lowest", {
                    price: formatCurrency(item.price.amount, { currency: item.price.currencyCode })
                  })}
                </span>
              </span>
            </s-clickable>
          ))}
        </section>
      ) : (
        <div className="bundle-columns">
          <section className="bundle-card">
            <div className="bundle-tools">
              <Photo key={product.id} product={product} />
              <div className="bundle-grow">
                <h2>{product.title}</h2>
                <p className="bundle-sub">
                  {product.variant ?? t("bundles.lowestLabel")} / {money(product.price.amount)}
                </p>
                {product.url ? (
                  <s-link href={product.url} target="_blank">
                    <span className="bundle-storefront">
                      {t("bundles.viewProduct")} <s-icon type="external" tone="neutral" />
                    </span>
                  </s-link>
                ) : (
                  <p className="bundle-sub">{t("bundles.notShown")}</p>
                )}
              </div>
              <s-button
                ref={change}
                variant="secondary"
                onClick={() => {
                  setMatch(undefined)
                  setFailed(undefined)
                }}
              >
                {t("bundles.change")}
              </s-button>
            </div>
            <hr />
            {live ? (
              <>
                <s-box maxInlineSize="160px">
                  <s-number-field
                    ref={amount}
                    label={t("bundles.quantity")}
                    inputMode="numeric"
                    value={quantity}
                    min={1}
                    max={999999}
                    step={1}
                    error={estimate ? undefined : t("bundles.qtyError")}
                    details={
                      product.stock !== undefined && count <= product.stock
                        ? t("bundles.stock", { count: product.stock })
                        : undefined
                    }
                    onInput={(event) => setQuantity(event.currentTarget.value)}
                  />
                </s-box>
                {estimate && product.stock !== undefined && count > product.stock && (
                  <s-banner tone="warning">
                    {product.stock ? t("bundles.limited", { count: product.stock }) : t("bundles.soldOut")}
                  </s-banner>
                )}
                <div aria-live="polite" aria-atomic="true">
                  {estimate && (
                    <div className="bundle-total">
                      <div className="bundle-tools">
                        <h2 className="bundle-grow">{t("bundles.estimate")}</h2>
                        <strong>{money(estimate.total)}</strong>
                      </div>
                      <p>{t("bundles.summary", { count, amount: money(estimate.saving) })}</p>
                      <b>{estimate.reached ? describePacks([estimate.reached]) : t("bundles.regular")}</b>
                      {estimate.next && (product.stock === undefined || estimate.next.quantity <= product.stock) && (
                        <p>
                          {isAmountPack(estimate.next)
                            ? t("bundles.nextAmount", {
                                count: estimate.next.quantity - count,
                                amount: money(estimate.next.amount)
                              })
                            : t("bundles.nextPercent", {
                                count: estimate.next.quantity - count,
                                percent: estimate.next.percent
                              })}
                        </p>
                      )}
                    </div>
                  )}
                </div>
                <h2>{t("bundles.prices")}</h2>
                <table className="bundle-prices">
                  <thead>
                    <tr>
                      {["pack", "each", "total", "saving"].map((key) => (
                        <th key={key} scope="col">
                          {t("prices." + key)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      {
                        pack: { quantity: 1, label: live.offer.singleLabel },
                        each: product.price.amount,
                        total: product.price.amount,
                        saving: 0
                      },
                      ...packPrices(packs, product.price.amount, product.price.currencyCode)
                    ].map(({ pack, each, total, saving }) => (
                      <tr key={pack.quantity}>
                        <th scope="row">
                          {t("prices.packName", { quantity: pack.quantity })}
                          {live.offer.defaultQuantity === pack.quantity && <small>{t("prices.preselected")}</small>}
                          {pack.label ? (
                            <small>{pack.label}</small>
                          ) : (
                            live.offer.popularQuantity === pack.quantity && <small>{t("prices.popular")}</small>
                          )}
                        </th>
                        <td>{money(each)}</td>
                        <td>{money(total)}</td>
                        <td className={each === 0 ? "bundle-critical" : ""}>{saving ? money(saving) : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            ) : (
              <output>{t("check.none", { product: product.title })}</output>
            )}
            {scheduled.map(({ discount }) => (
              <p key={discount.id}>{t("check.scheduled", { offer: discount.title, start: date(discount.startsAt) })}</p>
            ))}
            {others.length > 0 && (
              <s-banner tone="warning">
                {t("check.others", {
                  count: others.length,
                  offers: formatList(others.map((item) => item.discount.title))
                })}
              </s-banner>
            )}
            <p className="bundle-sub">{t("bundles.themeInfo")}</p>
          </section>
          <aside>
            {live && (
              <section className="bundle-card">
                <s-badge icon="check-circle" tone="success">
                  {t("status.active")}
                </s-badge>
                <h2>{live.discount.title}</h2>
                <p>
                  {t("counting." + live.offer.count)}. {t("bundles.gift")}
                </p>
                <hr />
                <p>{!productCombinations?.has(live.discount.id) ? t("bundles.unknownCombination") : types}</p>
                {packs.some(isAmountPack) && <p>{t("bundles.foreign")}</p>}
                <s-button variant="secondary" onClick={() => onEdit(live.discount)}>
                  {t("bundles.edit")}
                </s-button>
              </section>
            )}
            {theme && placement !== "app" && placement !== "native" && (
              <s-banner tone="warning" heading={t("bundles.theme")}>
                {t("bundles.placement." + placement, { theme: theme.name, template })}
                <s-button slot="secondary-actions" href={bundleEditorUrl(theme, template, api.appId, product.url)}>
                  {t("bundles.themeLink")}
                </s-button>
              </s-banner>
            )}
          </aside>
        </div>
      )}
    </>
  )
}
