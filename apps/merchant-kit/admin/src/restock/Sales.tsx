import { useState } from "preact/hooks"
import { numericId } from "../../../shared/adminApi"
import { SectionSwitcher } from "../SectionSwitcher"
import { dateKey, total, type Sale } from "./attribution"
import {
  Badge,
  Card,
  csv,
  Head,
  Heading,
  Modal,
  Notice,
  Paged,
  Product,
  Row,
  Search,
  Select,
  Stats,
  Timeline,
  useDesk
} from "./components"
import { Icon } from "./Icon"
import { day, label } from "./model"

export function SalesActions() {
  const { t, days, setDays, sales, route, desk, mobile } = useDesk()
  const rows = route.view === "sold" ? sales?.filter((s) => s.entry.variantId === route.id) : sales
  return (
    <>
      <Select
        icon="date"
        aria-label={t("restock.dateRange")}
        value={days}
        onChange={(e) => setDays(Number(e.currentTarget.value))}
      >
        {[7, 14, 30].map((d) => (
          <option key={d} value={d}>
            {t("restock.lastDaysDays", { days: d })}
          </option>
        ))}
      </Select>
      <s-button
        icon="download"
        variant="secondary"
        accessibilityLabel={t("restock.export")}
        disabled={!rows}
        onClick={() =>
          csv([
            ["order", "order_date", "variant_id", "delivered", "units", "refunds", "net_sales", "currency"],
            ...(rows ?? []).map((s) => [
              s.name,
              s.date,
              numericId(s.entry.variantId),
              s.delivered,
              s.units,
              s.refund,
              s.net,
              desk.shop.currencyCode
            ])
          ])
        }
      >
        {!mobile && t("restock.export")}
      </s-button>
    </>
  )
}
function Chart({ rows }: { rows: Sale[] }) {
  const { desk, money, t, date, days } = useDesk()
  const width = Math.ceil(days / 10)
  const start = desk.now - (days - 1) * day
  const dates = Array.from({ length: days }, (_, i) => dateKey(start + i * day, desk.shop.ianaTimezone))
  const bars = Array.from({ length: Math.ceil(days / width) }, (_, i) => {
    const period = dates.slice(i * width, i * width + width)
    return {
      date: date(start + i * width * day),
      net: total(rows.filter((s) => period.includes(dateKey(Date.parse(s.date), desk.shop.ianaTimezone)))).net
    }
  })
  const step = Math.max(1, Math.ceil(Math.max(...bars.map((b) => b.net)) / 4 / 10) * 10)
  return (
    <>
      <hr />
      <div className="row between">
        <h2>{t("restock.netSalesByOrderDate")}</h2>
        <small>{desk.shop.currencyCode}</small>
      </div>
      <div className="chart">
        <div className="scale">
          {[4, 3, 2, 1, 0].map((n) => (
            <small key={n}>{money(n * step)}</small>
          ))}
        </div>
        <div className="plot">
          {bars.map((b) => (
            <div
              key={b.date}
              aria-label={b.date + " " + money(b.net)}
              title={b.date + " " + money(b.net)}
              className="column"
              style={{ height: (b.net / (step * 4)) * 100 + "%" }}
            >
              <small>{b.date}</small>
            </div>
          ))}
        </div>
      </div>
      <p>{width === 1 ? t("restock.eachBarCoversOneDay") : t("restock.eachBarCoversDaysDays", { days: width })}</p>
      <br />
      <div className="row top note">
        <Icon name="info" />
        <p>
          {date(start)}–{date(desk.now)}. {t("restock.paidOrdersForTheSameVariantWithin7DaysOfTheAlertEmailRe")}
        </p>
      </div>
    </>
  )
}
function SalesExplanation() {
  const { t } = useDesk()
  const [rules, toggle] = useState(false)
  const explanation = [
    [t("restock.whichPurchasesCount"), t("restock.weMatchTheOrderEmailAndExactVariantToTheMostRecentAlert")],
    [t("restock.howAreRefundsHandled"), t("restock.unitsSoldExcludeRefundedUnitsNetSalesUseTheDiscountedPr")],
    [t("restock.whichDatesAreIncluded"), t("restock.theDateRangeAppliesToPaidOrdersInTheStoreSTimeZoneRefun")],
    [t("restock.didTheAlertCauseTheSale"), t("restock.aMatchShowsAPurchaseAfterAnAlertItDoesnTEstablishThatTh")]
  ]
  return (
    <>
      <s-link onClick={() => toggle(true)}>{t("restock.howSalesAreCounted")}</s-link>
      {rules && (
        <Modal
          title={t("restock.howSalesAreCounted")}
          close={() => toggle(false)}
          actions={
            <s-button variant="primary" onClick={() => toggle(false)}>
              {t("restock.done")}
            </s-button>
          }
        >
          {explanation.map(([question, answer]) => (
            <div key={question}>
              <h2>{question}</h2>
              <p>{answer}</p>
            </div>
          ))}
        </Modal>
      )}
    </>
  )
}

export function Sales() {
  const { sales, desk, go, route, date, mobile, t, money, list, pending, refresh, run } = useDesk()
  const [q, search] = useState(""),
    [orders, switchTab] = useState(route.view === "sold")
  const [show, showSearch] = useState(!mobile)
  const all = sales?.filter((s) => !list || list.item.id === s.entry.variantId) ?? []
  const summary = total(all)
  const heading = (
    <>
      {list && (
        <Heading title={t("restock.salesAfterAlerts")}>
          <SalesActions />
        </Heading>
      )}
      {mobile && !list && (
        <div className="row between">
          <h2>{t("restock.salesAfterAlerts")}</h2>
          <SalesActions />
        </div>
      )}
    </>
  )
  if (!sales) {
    return (
      <>
        {heading}
        {sales === null ? (
          <Notice tone="amber" title={t("restock.salesDataUnavailable")}>
            {desk.activity.incompleteEvidence
              ? t("restock.incompleteEvidence")
              : t(
                  desk.activity.tracking
                    ? "restock.checkOrderAccessAndRefreshIncompleteOrdersAreExcludedFr"
                    : "restock.connectDeliveryEventsToMeasureSalesAfterAlerts"
                )}{" "}
            <s-button variant="secondary" loading={pending === "refresh"} onClick={() => run("refresh", refresh)}>
              {t("restock.refresh")}
            </s-button>
          </Notice>
        ) : (
          <p aria-live="polite">{t("restock.loadingSales")}</p>
        )}
      </>
    )
  }
  const match = q.toLowerCase().trim()
  const groups = desk.lists
    .map((l) => ({ item: l.item, ...total(all.filter((s) => s.entry.variantId === l.item.id)) }))
    .filter((g) => g.orders && (label(g.item) + " " + g.item.sku).toLowerCase().includes(match))
    .sort((a, b) => b.net - a.net)
  const header = [
    t("restock.orders"),
    t("restock.unitsSold"),
    t("restock.beforeRefunds"),
    t("restock.refunds"),
    t("restock.netSales")
  ]
  return (
    <>
      {heading}
      <Card
        className="body"
        title={!mobile && !list ? t("restock.salesAfterAlerts") : undefined}
        action={<SalesExplanation />}
      >
        {list && (
          <>
            <div className="row between">
              <Product item={list.item} size={64} />
              <s-button variant="secondary" onClick={() => go({ view: "variant", id: list.item.id })}>
                {t("restock.viewWaitlist")}
              </s-button>
            </div>
            <hr />
          </>
        )}
        <Stats
          rows={[
            [
              mobile ? t("restock.netSales") : t("restock.netSalesCurrency", { currency: desk.shop.currencyCode }),
              money(summary.net)
            ],
            [t("restock.unitsSold"), summary.units],
            [t("restock.orders"), summary.orders],
            ...(list ? [[t("restock.refunds"), money(summary.refund)] as [string, string]] : [])
          ]}
        />
        {!list && <Chart rows={all} />}
        {mobile && (
          <div style={{ marginTop: 12 }}>
            <SalesExplanation />
          </div>
        )}
      </Card>
      <Card flush className="tableMobile salesTable">
        <div className="tools between wrap">
          {list ? (
            <h2>{t("restock.matchedOrders")}</h2>
          ) : (
            <div className="grow">
              <SectionSwitcher
                label={t("restock.salesAfterAlerts")}
                options={[
                  { id: "variants", label: t("restock.variants") },
                  { id: "orders", label: t("restock.orders") }
                ]}
                selected={orders ? "orders" : "variants"}
                selectedLabel={(section) => t("restock.selected", { section })}
                onSelect={(id) => {
                  if (orders !== (id === "orders")) {
                    switchTab(id === "orders")
                    search("")
                  }
                }}
              />
            </div>
          )}
          {show ? (
            <div style={{ width: mobile ? "100%" : 280 }}>
              <Search
                value={q}
                onInput={search}
                placeholder={orders ? t("restock.searchByOrderNumber") : t("restock.searchByProductOrSku")}
              />
            </div>
          ) : (
            <s-button
              icon="search"
              accessibilityLabel={t("restock.search")}
              variant="tertiary"
              onClick={() => showSearch(true)}
            />
          )}
        </div>
        {orders ? (
          <Paged
            key={match}
            rows={all.filter((s) => s.name.toLowerCase().includes(match))}
            size={list ? 7 : 5}
            head={
              <Head
                sorted={1}
                labels={[
                  t("restock.order"),
                  t("restock.orderDate"),
                  ...(list ? [] : [t("restock.variant")]),
                  t("restock.alertDelivered"),
                  t("restock.unitsSold"),
                  ...(list ? [t("restock.beforeRefunds")] : []),
                  t("restock.refunds"),
                  t("restock.netSales"),
                  ""
                ]}
              />
            }
            render={(s) => {
              const open = () => go({ view: "order" as const, id: s.id + "|" + s.entry.id })
              const item = desk.lists.find((l) => l.item.id === s.entry.variantId)?.item
              return (
                <Row key={s.id + s.entry.id} open={open}>
                  <td>
                    <s-link onClick={open}>{s.name}</s-link>
                    {mobile && (
                      <p>
                        {!list && item && <span className="orderProduct">{label(item)}</span>}
                        {date(s.date)}
                      </p>
                    )}
                  </td>
                  {!mobile && (
                    <>
                      <td>{date(s.date)}</td>
                      {!list && <td>{item && <Product item={item} size={34} />}</td>}
                      <td>{date(s.delivered)}</td>
                      <td>{s.units}</td>
                      {list && <td>{money(s.net + s.refund)}</td>}
                      <td>{money(-s.refund || 0)}</td>
                    </>
                  )}
                  <td>
                    <strong>{money(s.net)}</strong>
                  </td>
                  <td>
                    <Icon name="next" />
                  </td>
                </Row>
              )
            }}
          />
        ) : (
          <table className="numbers">
            <Head sorted={5} labels={[t("restock.variant"), ...header, ""]} />
            <tbody>
              {groups.map((g) => {
                const open = () => go({ view: "sold" as const, id: g.item.id })
                return (
                  <Row key={g.item.id} open={open}>
                    <td>
                      <s-clickable aria-label={label(g.item)} accessibilityLabel={label(g.item)} onClick={open}>
                        <Product item={g.item} size={34}>
                          {mobile && (
                            <small>
                              {t("restock.UnitsUnitsSoldInOrdersOrders", {
                                units: t("restock.unitCount", { count: g.units }),
                                orders: t("restock.orderCount", { count: g.orders })
                              })}
                            </small>
                          )}
                        </Product>
                      </s-clickable>
                    </td>
                    {!mobile && (
                      <>
                        <td>{g.orders}</td>
                        <td>{g.units}</td>
                        <td>{money(g.net + g.refund)}</td>
                        <td>{money(-g.refund || 0)}</td>
                      </>
                    )}
                    <td>
                      <strong>{money(g.net)}</strong>
                    </td>
                    <td>
                      <Icon name="next" />
                    </td>
                  </Row>
                )
              })}
              {!groups.length && (
                <tr>
                  <td colSpan={7}>{t("restock.noMatchingSalesInThisPeriod")}</td>
                </tr>
              )}
              {!mobile && !q && (
                <tr>
                  <th>{t("restock.total")}</th>
                  <th>{summary.orders}</th>
                  <th>{summary.units}</th>
                  <th>{money(summary.net + summary.refund)}</th>
                  <th>{money(-summary.refund || 0)}</th>
                  <th>{money(summary.net)}</th>
                  <th aria-hidden="true"> </th>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </Card>
      {list && !mobile && (
        <div className="row between wrap">
          <div className="row top">
            <Icon name="info" />
            <p>{t("restock.shippingTaxesAndUnrelatedItemsAreExcluded")}</p>
          </div>
          <SalesExplanation />
        </div>
      )}
    </>
  )
}
export function Order() {
  const { sales, route, t, desk, go, date, region, money } = useDesk()
  const s = sales?.find((row) => row.id + "|" + row.entry.id === route.id)
  const list = desk.lists.find((l) => l.item.id === s?.entry.variantId)
  if (!s || !list) {
    return <Heading title={t("restock.orderUnavailable")} />
  }
  const hours = Math.floor((Date.parse(s.date) - Date.parse(s.delivered)) / 3600000)
  const events: [string, string, string, import("./Icon").IconName?][] = [
    [t("restock.orderPaid"), t("restock.theEmailAddressAndVariantMatchedTheAlert"), date(s.date, true), "paid"],
    [t("restock.alertDelivered"), t("restock.theReceivingServerAcceptedTheEmail"), date(s.delivered, true), "success"],
    [t("restock.customerJoined"), label(list.item), date(s.entry.requestedAt, true)]
  ]
  if (s.refundedAt) {
    events.unshift([t("restock.refundIssued"), money(s.refund), date(s.refundedAt, true)])
  }
  return (
    <>
      <Heading title={t("restock.orderName", { name: s.name })}>
        <s-button icon="external" variant="secondary" href={"shopify://admin/orders/" + numericId(s.id)}>
          {t("restock.openInShopify")}
        </s-button>
      </Heading>
      <div className="split">
        <div className="col">
          <Card>
            <div className="row between">
              <Product item={list.item} size={48} />
              {s.refund > 0 && (
                <Badge tone="amber">{s.units ? t("restock.partiallyRefunded") : t("restock.refunded")}</Badge>
              )}
            </div>
            <hr />
            <div className="pairs">
              <div>
                {t("restock.beforeRefunds")}
                <strong>{money(s.net + s.refund)}</strong>
              </div>
              <div>
                {t("restock.refunds")}
                <strong>{money(-s.refund || 0)}</strong>
              </div>
            </div>
            <hr />
            <div className="row between">
              {t("restock.unitsSold")} {s.units}
              <strong>
                {t("restock.netSales")} {money(s.net)}
              </strong>
            </div>
            <hr />
            <p>{t("restock.shippingTaxesAndUnrelatedItemsAreExcluded")}</p>
          </Card>
          <Card title={t("restock.howThisOrderMatched")}>
            <Timeline events={events} />
          </Card>
        </div>
        <div className="col">
          <Card
            title={t("restock.matchedAlert")}
            action={
              <s-link onClick={() => go({ view: "detail", id: String(s.entry.id) })}>{t("restock.viewRequest")}</s-link>
            }
          >
            <div className="pairs">
              <div>
                <strong>{s.entry.email}</strong>
              </div>
              <div>
                {t("restock.timeToOrder")}
                <strong>{t("restock.HoursHours", { count: hours })}</strong>
              </div>
              <div>
                {t("restock.market")}
                <strong>{region(s.entry.country)}</strong>
              </div>
            </div>
          </Card>
          <Card title={t("restock.attribution")} action={<SalesExplanation />}>
            <p>{t("restock.weMatchTheOrderEmailAndExactVariantToTheMostRecentAlert")}</p>
            <hr />
            <p>{t("restock.aMatchShowsAPurchaseAfterAnAlertItCanTProveTheAlertCaus")}</p>
          </Card>
        </div>
      </div>
    </>
  )
}
