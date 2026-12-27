import { useEffect, useState } from "preact/hooks"
import { SegmentedTabs } from "../emails/SegmentedTabs"
import { dateKey, total } from "./attribution"
import {
  Badge,
  Card,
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
import { issue, label, pendingGroup, subtitle, updated, type Entry, type List, day } from "./model"
import { action, deleteRequest } from "./restockApi"
import { CheckList } from "./Settings"

function useStatuses() {
  const { t, desk } = useDesk()
  const unconfirmed = new Set(
    desk.activity.rounds.filter((round) => round.status === "uncertain").flatMap(pendingGroup)
  )
  const needsConfirmation = (r: Entry) => r.status === "sending" && unconfirmed.has(r.id)
  const status = (l: List) => {
    if (!l.item.published) {
      return t("restock.unavailable")
    }
    if (!desk.settings.enabled) {
      return t("restock.paused")
    }
    if (l.next.round?.status === "uncertain") {
      return t("restock.deliveryStatusUnknown")
    }
    if (l.next.limit) {
      return desk.settings.review ? t("restock.readyForReview") : t("restock.automatic")
    }
    if (l.next.blocked) {
      return t("restock.onHold")
    }
    if (l.next.stock === null) {
      return t("restock.untracked")
    }
    if (l.next.stock) {
      return t("restock.belowMinimum")
    }
    return t("restock.soldOut")
  }
  const state = (r: Entry) => {
    if (needsConfirmation(r)) {
      return t("restock.deliveryStatusUnknown")
    }
    if (r.evidence?.bounced) {
      return t("restock.bounced")
    }
    if (r.evidence?.delivered) {
      return t("restock.delivered")
    }
    if (r.status === "sent") {
      return t("restock.accepted")
    }
    if (r.status === "failed") {
      return t("restock.failed")
    }
    if (r.status === "held") {
      return t("restock.onHold")
    }
    if (r.failure) {
      return t("restock.retrying")
    }
    if (r.status === "sending") {
      return t("restock.sending")
    }
    return t("restock.waiting")
  }
  const tone = (r: Entry) => {
    if (r.evidence?.bounced || r.status === "failed") {
      return "red"
    }
    if (r.evidence?.delivered) {
      return "green"
    }
    if (r.status === "sent") {
      return "blue"
    }
    if (r.failure || r.status === "held" || needsConfirmation(r)) {
      return "amber"
    }
    return ""
  }
  const detail = (r: Entry, l: List) => {
    if (needsConfirmation(r)) {
      return t("restock.reviewAttempts")
    }
    if (r.evidence?.bounced) {
      return r.evidence.reason || t("restock.receivingServerRefusedTheEmail")
    }
    if (r.evidence?.delivered) {
      return t("restock.acceptedByMailServer")
    }
    if (r.status === "sent") {
      return t("restock.submittedForDelivery")
    }
    if (r.status === "held") {
      return t("restock.reviewImport")
    }
    if (r.failure) {
      if (r.status === "waiting") {
        return t("restock.recheckStockBeforeRetrying")
      }
      return t("restock.emailRejected")
    }
    if (l.next.limit && desk.settings.review) {
      return t("restock.awaitingApproval")
    }
    if (l.item.stock === null) {
      return t("restock.untracked")
    }
    return t("restock.StockOfMinimumUnitsInStock", { stock: l.item.stock, count: l.minimum })
  }
  return { status, state, tone, detail, needsConfirmation }
}

function activityIcon(r: Entry) {
  if (r.evidence?.bounced) {
    return "issue"
  }
  if (r.evidence?.delivered) {
    return "success"
  }
  return r.status === "failed" || r.failure ? "issue" : "sent"
}

export function Overview() {
  const { t, desk, sales, money, go, mobile, time, region, date } = useDesk()
  const active = desk.lists.filter((l) => l.waiting)
  const waiting = desk.activity.totals?.requests ?? active.reduce((sum, l) => sum + l.waiting, 0)
  const problems = desk.entries.filter(issue)
  const focus = active.find(
    (l) => (desk.settings.review && l.next.limit > 0) || (!l.next.blocked && l.next.stock === null)
  )
  const { state } = useStatuses()
  const delivered = desk.activity.evidence.filter(
    (e) =>
      e.delivered &&
      !e.bounced &&
      dateKey(Date.parse(e.delivered), desk.shop.ianaTimezone) >= dateKey(desk.now - day * 29, desk.shop.ianaTimezone)
  ).length
  const period = t("restock.last30Days"),
    amount = (() => {
      if (sales) {
        return money(total(sales).net)
      }
      if (sales === null) {
        return "—"
      }
      return "…"
    })(),
    units = sales ? total(sales).units : amount
  const showSales = () => go({ view: "Sales" })
  const review = () => go({ view: "Requests", issue: true })
  const metrics = (
    <Stats
      rows={
        mobile
          ? [
              [t("restock.netSales"), amount],
              [t("restock.unitsSold"), units],
              [t("restock.delivered"), desk.activity.tracking && !desk.activity.incompleteEvidence ? delivered : "—"]
            ]
          : [
              [
                t("restock.waitingNow"),
                waiting,
                t("restock.acrossCountVariants", { count: desk.activity.totals?.variants ?? active.length })
              ],
              [
                t("restock.delivered"),
                desk.activity.tracking && !desk.activity.incompleteEvidence ? delivered : "—",
                period
              ],
              [t("restock.unitsSoldAfterAlerts"), units, period],
              [
                t("restock.netSalesAfterAlerts"),
                <s-clickable
                  key="action116"
                  accessibilityLabel={`${t("restock.viewSales")} ${amount}`}
                  onClick={showSales}
                >
                  <span className="salesAmount">{amount}</span>
                </s-clickable>,
                period
              ],
              [
                t("restock.unresolvedIssues"),
                problems.length,
                <s-link key="action120" onClick={review}>
                  {t("restock.reviewRequests")}
                </s-link>
              ]
            ]
      }
    />
  )
  const recent = desk.entries
    .filter((r) => r.sentAt || r.failure)
    .sort((a, b) => updated(b).localeCompare(updated(a)))
    .slice(0, 3)
  const card = focus && (
    <Card className="row between callout">
      <div className="row top">
        <img
          className="thumb"
          width="56"
          height="56"
          src={focus.item.imageUrl ?? undefined}
          hidden={!focus.item.imageUrl}
          alt=""
        />
        <div>
          <h3>{label(focus.item)}</h3>
          <p style={{ marginTop: 6 }}>
            {focus.next.stock === null
              ? t("restock.inventoryIsnTTrackedSetARecipientLimitToReviewThisRound")
              : t("restock.StockUnitsAvailableInMarketReviewTheFirstCountOfWaiting", {
                  stock: t("restock.unitCount", { count: focus.next.stock }),
                  market: region(focus.next.code),
                  count: focus.next.limit,
                  waiting: focus.next.waiting
                })}{" "}
            {focus.markets
              .filter((m) => m !== focus.next && m.waiting)
              .map((m) => t("restock.CountWaitingInMarket", { count: m.waiting, market: region(m.code) }))
              .join(" ")}
          </p>
        </div>
      </div>
      <s-button
        variant="primary"
        inlineSize={mobile ? "fill" : "fit-content"}
        onClick={() => go({ view: "review", id: focus.item.id })}
      >
        {t("restock.reviewRound")}
      </s-button>
    </Card>
  )
  const top = (
    <Card
      flush
      title={mobile ? t("restock.CountWaiting", { count: waiting }) : t("restock.mostRequested")}
      action={
        <s-link onClick={() => go({ view: "Waitlists" })}>
          {mobile
            ? t("restock.allCountVariants", { count: desk.activity.totals?.variants ?? active.length })
            : t("restock.viewAllWaitlists")}
        </s-link>
      }
    >
      <table className="numbers most">
        {!mobile && (
          <Head
            sorted={1}
            labels={[t("restock.variant"), t("restock.waiting"), t("restock.online"), t("restock.oldestRequest")]}
          />
        )}
        <tbody>
          {active.slice(0, mobile ? 3 : 5).map((l) => {
            const open = () => go({ view: "variant" as const, id: l.item.id })
            return (
              <Row key={l.item.id} open={open}>
                <td>
                  <s-clickable onClick={open}>
                    <Product
                      item={l.item}
                      size={38}
                      detail={(() => {
                        if (mobile) {
                          return subtitle(l.item)
                        }
                        if (l.item.variantTitle === "Default Title") {
                          return ""
                        }
                        return l.item.variantTitle
                      })()}
                    />
                  </s-clickable>
                </td>
                <td>
                  <strong>{l.waiting}</strong>
                </td>
                {mobile ? (
                  <td>
                    <Icon name="next" />
                  </td>
                ) : (
                  <>
                    <td>{l.item.stock ?? "—"}</td>
                    <td>{date(l.since)}</td>
                  </>
                )}
              </Row>
            )
          })}
        </tbody>
      </table>
      {!active.length && <p className="body">{t("restock.noCustomersAreWaiting")}</p>}
    </Card>
  )

  const checks = (
    <Card
      title={t("restock.storeChecks")}
      action={<s-link onClick={() => go({ view: "checks" })}>{t("restock.viewChecks")}</s-link>}
    >
      <CheckList />
      <hr />
      <small>{t("restock.lastCheckedAtTime", { time: time(desk.now) })}</small>
    </Card>
  )
  const activity = (
    <Card
      title={t("restock.recentActivity")}
      action={<s-link onClick={() => go({ view: "Requests" })}>{t("restock.viewRequests")}</s-link>}
    >
      <div className="checks activityList">
        {recent.map((r) => (
          <div key={r.id} className="row top">
            <Icon name={activityIcon(r)} />
            <div>
              <strong>{state(r)}</strong>
              <small>
                {desk.lists.find((l) => l.item.id === r.variantId)?.item.productTitle}{" "}
                <time dateTime={updated(r)}>{time(updated(r))}</time>
              </small>
            </div>
          </div>
        ))}
        {!recent.length && <p>{t("restock.noAlertsYet")}</p>}
      </div>
    </Card>
  )
  return (
    <>
      {!mobile && <Card className="body">{metrics}</Card>}
      {card}
      {sales === null && (
        <Notice title={t("restock.salesDataUnavailable")}>
          {desk.activity.tracking
            ? t("restock.checkYourOrderPermissionsAndRefresh")
            : t("restock.connectDeliveryEventsToMeasureSalesAfterAlerts")}
        </Notice>
      )}
      {mobile ? (
        <>
          <Card title={period} action={<s-link onClick={showSales}>{t("restock.viewSales")}</s-link>}>
            {metrics}
          </Card>
          <Card>
            <div className="row between">
              <Icon name={problems.length ? "issue" : "success"} />
              <strong className="grow">{t("restock.CountUnresolvedIssues", { count: problems.length })}</strong>
              <s-button variant="secondary" onClick={review}>
                {t("restock.review")}
              </s-button>
            </div>
            <hr />
            <CheckList />
          </Card>
          {top}
        </>
      ) : (
        <div className="split">
          {top}
          <div className="col">
            {checks}
            {activity}
          </div>
        </div>
      )}
    </>
  )
}

export function Waitlists() {
  const { t, go, desk, date, region, mobile, route } = useDesk()
  const { status } = useStatuses()
  const [q, search] = useState(route.search ?? ""),
    [filter, select] = useState(""),
    [market, choose] = useState(route.market ?? ""),
    [sort, order] = useState(route.sort ?? ""),
    [filters, toggle] = useState(false)
  const server = !!desk.activity.totals
  useEffect(() => {
    if (!server || ((route.search ?? "") === q && (route.market ?? "") === market && (route.sort ?? "") === sort)) {
      return
    }
    const timer = setTimeout(() => go({ ...route, page: 0, search: q, market, sort }, true), 250)
    return () => clearTimeout(timer)
  }, [q, market, sort, server, route, go])
  const page = route.page ?? 0
  const total = desk.activity.totals?.variants ?? 0
  const held = desk.entries.filter((r) => r.status === "held")
  const imports =
    desk.activity.totals?.held ??
    [...new Set(held.map((r) => r.source))].map((source) => ({
      source,
      count: held.filter((r) => r.source === source).length
    }))
  const active = desk.lists.filter((l) => l.waiting)
  const markets = desk.activity.totals?.countries ?? [
    ...new Set(active.flatMap((l) => l.markets.map((m) => m.code)).filter(Boolean))
  ]
  const lists = active
    .filter(
      (l) =>
        (!filter || status(l) === filter) &&
        (server ||
          ((!market || l.markets.some((m) => m.code === market && m.waiting)) &&
            (label(l.item) + " " + l.item.sku).toLowerCase().includes(q.toLowerCase())))
    )
    .sort((a, b) => {
      if (sort === "old") {
        return a.since.localeCompare(b.since)
      }
      if (sort === "recent") {
        return b.recent - a.recent
      }
      return b.waiting - a.waiting
    })
  const menu = (
    <>
      <Select
        icon="filter"
        aria-label={t("restock.status")}
        value={filter}
        onChange={(e) => select(e.currentTarget.value)}
      >
        <option value="">{t("restock.status")}</option>
        {[...new Set(active.map(status))].map((s) => (
          <option key={s}>{s}</option>
        ))}
      </Select>
      {!!markets.length && (
        <Select
          icon="market"
          aria-label={t("restock.market")}
          value={market}
          onChange={(e) => choose(e.currentTarget.value)}
        >
          <option value="">{t("restock.market")}</option>
          {markets.map((m) => (
            <option key={m} value={m}>
              {region(m)}
            </option>
          ))}
        </Select>
      )}
      <Select icon="sort" aria-label={t("restock.sort")} value={sort} onChange={(e) => order(e.currentTarget.value)}>
        <option value="">{t("restock.sort")}</option>
        <option value="old">{t("restock.oldestRequest")}</option>
        <option value="recent">{t("restock.mostNewRequests")}</option>
      </Select>
    </>
  )
  const tools = (
    <div className="tools bare">
      <Search
        placeholder={mobile ? t("restock.searchProductsOrSkus") : t("restock.searchByProductVariantOrSku")}
        value={q}
        onInput={search}
      />
      {mobile ? (
        <s-button
          icon="filter"
          variant="secondary"
          accessibilityLabel={t("restock.filters")}
          onClick={() => toggle(true)}
        />
      ) : (
        menu
      )}
    </div>
  )
  return (
    <>
      {imports.map(({ source, count }) => (
        <Card key={source} className="row between">
          <span className="heldIcon">
            <Icon name="held" />
          </span>
          <div className="grow">
            <h2>{t("restock.CountImportedRequestsAreOnHold", { count })}</h2>
            <p>
              {source?.split("/").at(-1)}. {t("restock.noEmailsHaveBeenSent")}
            </p>
          </div>
          <s-button variant="secondary" onClick={() => go({ view: "activate", id: source ?? "" })}>
            {t("restock.reviewImport")}
          </s-button>
        </Card>
      ))}
      {filters && (
        <Modal
          title={t("restock.filters")}
          close={() => toggle(false)}
          actions={
            <s-button variant="primary" onClick={() => toggle(false)}>
              {t("restock.done")}
            </s-button>
          }
        >
          {menu}
        </Modal>
      )}
      {mobile && tools}
      <Card
        flush
        className="waiting"
        title={mobile ? t("restock.CountVariants", { count: lists.length }) : undefined}
        action={<s-link onClick={() => go({ view: "Settings" })}>{t("restock.editSendingRules")}</s-link>}
      >
        {!mobile && tools}
        <table className="numbers">
          <Head
            sorted={sort === "old" ? undefined : 1}
            labels={
              mobile
                ? []
                : [
                    t("restock.variant"),
                    t("restock.waiting"),
                    t("restock.new30Days"),
                    t("restock.online"),
                    t("restock.oldestRequest"),
                    t("restock.status"),
                    ""
                  ]
            }
          />
          <tbody>
            {lists.map((l) => {
              const open = () => go({ view: "variant" as const, id: l.item.id })
              const badge = (
                <Badge
                  tone={(() => {
                    if (l.next.limit) {
                      return "blue"
                    }
                    if (l.item.stock) {
                      return "amber"
                    }
                    return ""
                  })()}
                >
                  {status(l)}
                </Badge>
              )
              return (
                <Row key={l.item.id} open={open}>
                  <td>
                    <s-clickable aria-label={label(l.item)} accessibilityLabel={label(l.item)} onClick={open}>
                      <Product item={l.item}>
                        {mobile && (
                          <div className="mini">
                            <span>
                              {t("restock.CountWaitingStockOnline", {
                                count: l.waiting,
                                stock: l.item.stock ?? "—"
                              })}
                            </span>
                            {badge}
                          </div>
                        )}
                      </Product>
                    </s-clickable>
                  </td>
                  {!mobile && (
                    <>
                      <td>
                        <strong>{l.waiting}</strong>
                      </td>
                      <td>{l.recent}</td>
                      <td>{l.item.stock ?? "—"}</td>
                      <td>{date(l.since)}</td>
                      <td>{badge}</td>
                    </>
                  )}
                  <td>
                    {!mobile && desk.settings.review && l.next.limit ? (
                      <s-button variant="secondary" onClick={() => go({ view: "review", id: l.item.id })}>
                        {t("restock.review")}
                      </s-button>
                    ) : (
                      <Icon name="next" />
                    )}
                  </td>
                </Row>
              )
            })}
            {!mobile && (
              <tr>
                <td>
                  <strong>{t("restock.CountVariants", { count: lists.length })}</strong>
                </td>
                {[
                  lists.reduce((n, l) => n + l.waiting, 0),
                  lists.reduce((n, l) => n + l.recent, 0),
                  lists.reduce((n, l) => n + (l.item.stock ?? 0), 0)
                ].map((n, i) => (
                  <td key={i}>
                    <strong>{n}</strong>
                  </td>
                ))}
                <td colSpan={3} aria-hidden="true">
                  {" "}
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {!lists.length && <p className="body">{t("restock.noResults")}</p>}
        {(page > 0 || total > 20) && (
          <div className="row between pager">
            <span aria-live="polite">
              {t("restock.FirstLastOfTotal", { first: page * 20 + 1, last: Math.min((page + 1) * 20, total), total })}
            </span>
            <div className="row">
              <s-button
                icon="chevron-left"
                variant="secondary"
                accessibilityLabel={t("restock.previousPage")}
                disabled={!page}
                onClick={() => go({ ...route, page: page - 1 }, true)}
              />
              <s-button
                icon="chevron-right"
                variant="secondary"
                accessibilityLabel={t("restock.nextPage")}
                disabled={(page + 1) * 20 >= total}
                onClick={() => go({ ...route, page: page + 1 }, true)}
              />
            </div>
          </div>
        )}
      </Card>
      {!mobile && (
        <div className="row between">
          <div className="row top note">
            <Icon name="info" />
            <p>{t("restock.yourMinimumIsMinimumUnitsPerMarket", { count: desk.settings.minimumStock })}</p>
          </div>
          <s-link onClick={() => go({ view: "Settings" })}>{t("restock.editSendingRules")}</s-link>
        </div>
      )}
    </>
  )
}

export function Requests() {
  const { t, go, route, desk, mobile, date, region } = useDesk()
  const { state, tone, detail } = useStatuses()
  const [q, search] = useState(""),
    [filter, select] = useState(route.issue ? 4 : 0),
    [old, order] = useState(false),
    [market, choose] = useState("")
  const labels = [
    t("restock.all"),
    t("restock.waiting"),
    t("restock.inProgress"),
    t("restock.delivered"),
    t("restock.issuesCount", { count: desk.entries.filter(issue).length })
  ]
  const markets = [...new Set(desk.entries.map((r) => r.country).filter(Boolean))]
  const items = new Map(desk.lists.map((l) => [l.item.id, l]))
  const entries = desk.entries
    .flatMap((r) => {
      const l = items.get(r.variantId)
      if (
        !l ||
        (market && r.country !== market) ||
        !(r.email + " " + label(l.item) + " " + l.item.sku).toLowerCase().includes(q.toLowerCase())
      ) {
        return []
      }
      const stages = [
        true,
        r.status === "waiting",
        r.status === "sending" ||
          (!!r.failure && r.status === "waiting") ||
          (r.status === "sent" && !r.evidence?.delivered && !r.evidence?.bounced),
        !!r.evidence?.delivered && !r.evidence.bounced,
        issue(r)
      ]
      return stages[filter] ? [{ r, l }] : []
    })
    .sort((a, b) => (old ? 1 : -1) * updated(a.r).localeCompare(updated(b.r)))
  const tools = (
    <>
      <div className="tools bare">
        <Search placeholder={t("restock.searchByEmailProductOrSku")} value={q} onInput={search} />
        {!mobile && (
          <>
            <Select
              icon="filter"
              value={market}
              aria-label={t("restock.filterByMarket")}
              onChange={(e) => choose(e.currentTarget.value)}
            >
              <option value="">{t("restock.filters")}</option>
              {markets.map((code) => (
                <option value={code} key={code}>
                  {region(code)}
                </option>
              ))}
            </Select>
            <s-button icon="sort" variant="secondary" onClick={() => order(!old)}>
              {t("restock.sort")}
            </s-button>
          </>
        )}
      </div>
      <div className="row between" style={{ padding: mobile ? "0" : "0 12px 10px" }}>
        {mobile ? (
          <>
            <Select
              aria-label={t("restock.status")}
              value={filter}
              onChange={(e) => select(Number(e.currentTarget.value))}
            >
              {labels.map((s, i) => (
                <option value={i} key={i}>
                  {i ? s : t("restock.allStatuses")}
                </option>
              ))}
            </Select>
            <s-button icon="sort" variant="secondary" onClick={() => order(!old)}>
              {old ? t("restock.oldestFirst") : t("restock.newestUpdate")}
            </s-button>
          </>
        ) : (
          <>
            <SegmentedTabs<number>
              label={t("restock.status")}
              tabs={labels.map((label, id) => ({ id, label }))}
              selected={filter}
              onSelect={select}
            />
            <small>{old ? t("restock.oldestFirst") : t("restock.newestUpdateFirst")}</small>
          </>
        )}
      </div>
    </>
  )
  return (
    <>
      {mobile && tools}
      <Card flush className="tableMobile">
        {!mobile && tools}
        <Paged
          key={JSON.stringify([filter, market, q, old])}
          rows={entries}
          size={mobile ? 5 : 7}
          head={
            <Head
              labels={[
                t("restock.email"),
                t("restock.variant"),
                t("restock.requested"),
                t("restock.status"),
                t("restock.latestUpdate"),
                ""
              ]}
            />
          }
          render={({ r, l }) => {
            const open = () => go({ view: "detail" as const, id: String(r.id) })
            const badge = <Badge tone={tone(r)}>{state(r)}</Badge>
            return (
              <Row key={r.id} open={open}>
                {mobile ? (
                  <td>
                    <s-clickable aria-label={r.email} onClick={open}>
                      <div className="requestLine">
                        <strong>{r.email}</strong>
                        {label(l.item)}
                        <div>
                          {badge} {detail(r, l)}
                        </div>
                        <small>{date(updated(r), true)}</small>
                      </div>
                    </s-clickable>
                  </td>
                ) : (
                  <>
                    <td>
                      <s-link onClick={open}>{r.email}</s-link>
                    </td>
                    <td>
                      <Product
                        item={l.item}
                        size={34}
                        detail={l.item.variantTitle === "Default Title" ? "" : l.item.variantTitle}
                      />
                    </td>
                    <td>{date(r.requestedAt)}</td>
                    <td>{badge}</td>
                    <td>
                      {detail(r, l)}
                      <div>
                        <small>{date(updated(r), true)}</small>
                      </div>
                    </td>
                  </>
                )}
                <td>
                  <Icon name="next" />
                </td>
              </Row>
            )
          }}
        />
      </Card>
    </>
  )
}

export function Details() {
  const { t, api, desk, route, go, back, run, pending, refresh, date, region, mobile } = useDesk()
  const [remove, toggle] = useState(false)
  const { state, tone, needsConfirmation } = useStatuses()
  const r = desk.entries.find((row) => row.id === Number(route.id))
  const list = desk.lists.find((l) => l.item.id === r?.variantId)
  if (!r || !list) {
    return <Heading title={t("restock.requestNoLongerAvailable")} />
  }
  const failed = !!r.evidence?.bounced || r.status === "failed"
  const mark = failed && issue(r) && (
    <s-button
      variant="primary"
      inlineSize={mobile ? "fill" : "fit-content"}
      loading={pending === "mark"}
      onClick={() =>
        run("mark", async () => {
          await action(api, "review", { id: r.id })
          await refresh()
        })
      }
    >
      {t("restock.markAsReviewed")}
    </s-button>
  )
  const events: [string, string, string, import("./Icon").IconName?][] = [
    [t("restock.customerJoined"), label(list.item), date(r.requestedAt, true)]
  ]
  if (r.attemptedAt) {
    events.unshift([t("restock.submissionAttempted"), region(r.country), date(r.attemptedAt, true)])
  }
  if (r.sentAt) {
    events.unshift([
      t("restock.emailAccepted"),
      t("restock.theEmailServiceAcceptedTheAlertForDelivery"),
      date(r.sentAt, true),
      "sent"
    ])
  }
  if (r.evidence?.delivered) {
    events.unshift([
      t("restock.alertDelivered"),
      t("restock.theReceivingServerAcceptedTheEmail"),
      date(r.evidence.delivered, true),
      "success"
    ])
  }
  if (failed || r.failure) {
    events.unshift([
      failed ? t("restock.deliveryFailed") : t("restock.emailServiceUnavailable"),
      r.evidence?.reason || r.failure || t("restock.emailRejected"),
      date(updated(r), true),
      failed ? "error" : "timer"
    ])
  }
  return (
    <>
      <Heading title={t("restock.requestDetails")}>
        {!mobile && (
          <>
            <s-button variant="secondary" disabled={pending === "mark"} onClick={() => toggle(true)}>
              {t("restock.deleteRequest")}
            </s-button>
            {mark}
          </>
        )}
      </Heading>
      <div className="split">
        <div className="col">
          <Card className="stack">
            <div className="row wrap">
              <h3>{r.email}</h3>
              <Badge tone={tone(r)}>{state(r)}</Badge>
            </div>
            <Product item={list.item} size={44} />
            {(() => {
              if (needsConfirmation(r)) {
                const market = list.markets.find(
                  (m) => m.round?.status === "uncertain" && m.round.approved.includes(r.id)
                )
                return (
                  <Notice tone="amber" title={t("restock.deliveryStatusUnknown")}>
                    {t("restock.checkTheEmailServiceBeforeTakingAnyFurtherAction")}{" "}
                    {market && (
                      <s-link onClick={() => go({ view: "round", id: r.variantId, market: market.code })}>
                        {t("restock.roundDetails")}
                      </s-link>
                    )}
                  </Notice>
                )
              }
              if (failed) {
                return (
                  <Notice tone="critical" title={r.evidence?.reason || t("restock.thisEmailCouldnTBeDelivered")}>
                    {t("restock.askTheCustomerToSignUpWithAValidAddressMarkingThisIssue")}
                  </Notice>
                )
              }
              if (r.failure) {
                return (
                  <Notice tone="retry" title={t("restock.theEmailServiceDidnTAcceptThisAlert")}>
                    {t("restock.stockWillBeCheckedAgainBeforeAnotherAttemptTheCustomerK")}
                  </Notice>
                )
              }
              return null
            })()}
            {mobile && mark}
          </Card>
          <Card title={t("restock.requestHistory")}>
            <Timeline events={events} />
          </Card>
        </div>
        <div className="col">
          <Card title={t("restock.signup")}>
            <div className="pairs">
              <div>
                {t("restock.market")}
                <strong>{region(r.country)}</strong>
              </div>
              <div>
                {t("restock.source")}
                <strong>{r.source ? t("restock.import") : t("restock.productPage")}</strong>
              </div>
              <div>
                {t("restock.requested")}
                <strong>{date(r.requestedAt, true)}</strong>
              </div>
            </div>
          </Card>
          <Card
            title={t("restock.currentWaitlist")}
            action={
              <s-link onClick={() => go({ view: "variant", id: r.variantId })}>{t("restock.viewWaitlist")}</s-link>
            }
          >
            <div className="pairs">
              <div>
                {t("restock.onlineStock")}
                <strong>{list.item.stock ?? "—"}</strong>
              </div>
              <div>
                {t("restock.stillWaiting")}
                <strong>{list.rows.length}</strong>
              </div>
            </div>
          </Card>
          <Card
            title={t("restock.otherIssues")}
            action={<s-link onClick={() => go({ view: "Requests", issue: true })}>{t("restock.allIssues")}</s-link>}
          >
            <div className="checks">
              {desk.entries
                .filter((x) => x !== r && issue(x))
                .slice(0, 3)
                .map((x) => (
                  <s-clickable key={x.id} onClick={() => go({ view: "detail", id: String(x.id) })}>
                    <div className="row between">
                      <div>
                        {x.email}
                        <p>{state(x)}</p>
                      </div>
                      <Icon name="next" />
                    </div>
                  </s-clickable>
                ))}
            </div>
          </Card>
          {mobile && (
            <s-button variant="secondary" disabled={pending === "mark"} onClick={() => toggle(true)}>
              {t("restock.deleteRequest")}
            </s-button>
          )}
        </div>
      </div>
      {remove && (
        <Modal
          title={t("restock.deleteRequestConfirm")}
          close={() => toggle(false)}
          actions={
            <>
              <s-button variant="secondary" disabled={pending === "delete"} onClick={() => toggle(false)}>
                {t("restock.cancel")}
              </s-button>
              <s-button
                variant="primary"
                tone="critical"
                loading={pending === "delete"}
                onClick={() =>
                  run("delete", async () => {
                    await deleteRequest(api, r.id)
                    back()
                    await refresh()
                  })
                }
              >
                {t("restock.deleteRequest")}
              </s-button>
            </>
          }
        >
          {t("restock.thisRemovesTheRequestAndItsDeliveryHistoryForEmail", { email: r.email })}
        </Modal>
      )}
    </>
  )
}
