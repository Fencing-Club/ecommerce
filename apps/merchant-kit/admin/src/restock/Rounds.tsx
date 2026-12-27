import { useState } from "preact/hooks"
import { numericId } from "../../../shared/adminApi"
import { marketStock } from "../../../shared/restockSettings"
import { EmailFrame } from "../emails/EmailPreview"
import { SegmentedTabs } from "../emails/SegmentedTabs"
import { total } from "./attribution"
import {
  adminProduct,
  Badge,
  Card,
  exportQueue,
  Heading,
  Head,
  Modal,
  Notice,
  Paged,
  Product,
  RuleSummary,
  Search,
  Stats,
  Timeline,
  useAlertPreview,
  useDesk
} from "./components"
import { label, roundProgress, subtitle, type List, type Market } from "./model"
import { action, fetchItems, type SendResult } from "./restockApi"

function Progress({ list, market, count }: { list: List; market: Market; count: number }) {
  const { t, region } = useDesk()
  const width = (n: number) => (100 * n) / Math.max(1, list.rows.length) + "%"
  return (
    <>
      <div className="bar" aria-hidden="true">
        <span style={{ width: width(count) }} />
        <span style={{ width: width(market.rows.length - count) }} />
      </div>
      <div className="row legend wrap">
        <span>{t("restock.CountThisRound", { count })}</span>
        {[market, ...list.markets.filter((m) => m !== market && m.rows.length)].map((m) => (
          <span key={m.code}>
            {t("restock.CountWaitingInMarketLabel", {
              count: m.rows.length - (market === m ? count : 0),
              market: region(m.code)
            })}
          </span>
        ))}
      </div>
    </>
  )
}
function useRound() {
  const state = useDesk()
  const { list, route } = state
  if (!list) {
    throw new Error("Missing variant")
  }
  const market = list.markets.find((m) => m.code === route.market) ?? list.next
  return { ...state, list, market, item: list.item, round: market.round }
}
export function Variant() {
  const { desk, list, market, round, t, item, region, date, time, go, route, mobile } = useRound()
  const [q, search] = useState("")
  const rendered = useAlertPreview(item.id)
  const ready =
    (desk.settings.review && market.limit > 0) || (market.stock === null && !market.blocked && market.rows.length > 0)
  const statusLabel = (() => {
    if (!desk.settings.enabled || round?.status === "paused") {
      return t("restock.paused")
    }
    if (round?.status === "uncertain") {
      return t("restock.deliveryStatusUnknown")
    }
    if (round && round.status !== "done") {
      return t("restock.sending")
    }
    return market.limit ? t("restock.automatic") : t("restock.waiting")
  })()
  const sent = route.sent && round
  const inProgress = round && round.status !== "done"
  const submitted = sent
    ? desk.entries.filter((r) => sent.approved.includes(r.id) && r.sentAt && r.sentAt >= sent.started)
    : []
  const preview = () => go({ view: "preview", id: item.id })
  const rows = list.rows.filter((r) => r.email.includes(q.toLowerCase()))
  const options = (
    <>
      <s-button icon="download" variant="secondary" onClick={() => exportQueue(list.rows)}>
        {t("restock.export")}
      </s-button>
      <s-button variant="secondary" onClick={() => go({ view: "Settings" })}>
        {t("restock.editSendingRules")}
      </s-button>
      <s-button href={adminProduct(item)}>{t("restock.viewInventory")}</s-button>
    </>
  )
  return (
    <>
      <Heading title={label(item)}>
        {item.url && !mobile && (
          <s-button icon="external" target="_blank" href={item.url + "?variant=" + numericId(item.id)}>
            {t("restock.viewProduct")}
          </s-button>
        )}
        <s-button
          commandFor="variant-actions"
          icon={mobile ? "menu-horizontal" : undefined}
          accessibilityLabel={t("restock.moreActions")}
        >
          {!mobile && t("restock.moreActions")}
        </s-button>
        <s-menu id="variant-actions" accessibilityLabel={t("restock.moreActions")}>
          {options}
        </s-menu>
      </Heading>
      {!sent && (
        <Card className="variantSummary">
          <div className="row identity">
            {item.imageUrl && <img className="thumb" src={item.imageUrl} width="68" height="68" alt="" />}
            <div className="skuStatus">
              {item.sku && <strong>{item.sku}</strong>}
              <div>
                <Badge tone={ready ? "blue" : ""}>{ready ? t("restock.readyForReview") : statusLabel}</Badge>
              </div>
            </div>
          </div>
          <div>
            <Stats
              rows={[
                [t("restock.waiting"), list.rows.length],
                [t("restock.onlineStock"), item.stock ?? "—"],
                [t("restock.new30Days"), list.recent],
                [t("restock.oldestRequest"), list.rows.length ? date(list.rows[0].requestedAt) : "—"]
              ]}
            />
          </div>
        </Card>
      )}
      <div className="split">
        <div className="col">
          {sent ? (
            <>
              <Notice tone="green" title={t("restock.CountAlertsSubmittedForDelivery", { count: sent.submitted })}>
                {t("restock.CountCustomersAreStillWaiting", { count: list.rows.length })}{" "}
                {market.due > desk.now && t("restock.nextStockCheckAfterDate", { date: date(market.due, true) })}
              </Notice>
              <Card
                title={t("restock.roundSentAtTime", { time: time(sent.started) })}
                action={<s-link onClick={() => go({ view: "Requests" })}>{t("restock.viewRequests")}</s-link>}
              >
                <div className="pairs">
                  {submitted.slice(0, 5).map((r) => (
                    <div key={r.id}>
                      {r.email}
                      <Badge
                        tone={(() => {
                          if (r.evidence?.bounced) {
                            return "red"
                          }
                          if (r.evidence?.delivered) {
                            return "green"
                          }
                          return "blue"
                        })()}
                      >
                        {(() => {
                          if (r.evidence?.bounced) {
                            return t("restock.bounced")
                          }
                          if (r.evidence?.delivered) {
                            return t("restock.delivered")
                          }
                          return t("restock.accepted")
                        })()}
                      </Badge>
                    </div>
                  ))}
                </div>
                <hr />
                <p>{t("restock.acceptedMeansTheEmailServiceHasTheMessageDeliveredMeans")}</p>
              </Card>
            </>
          ) : (
            <Card className="stack">
              <div className="row between wrap">
                <div className="grow">
                  <h3>{round ? t("restock.nextRound") : t("restock.firstRound")}</h3>
                  <p>
                    {(() => {
                      if (market.due > desk.now) {
                        return t("restock.nextStockCheckAfterDate", { date: date(market.due, true) })
                      }
                      if (!desk.settings.review && market.limit) {
                        return t("restock.autoWait")
                      }
                      if (ready && market.stock === null) {
                        return t("restock.inventoryIsnTTrackedSetARecipientLimitToReviewThisRound")
                      }
                      if (ready) {
                        return t("restock.CountRequestsQualifyInMarketReviewRecipientsBeforeSendi", {
                          count: market.limit,
                          market: region(market.code)
                        })
                      }
                      return t("restock.noRequestsQualifyUnderYourCurrentSendingRules")
                    })()}
                  </p>
                </div>
                {ready && (
                  <s-button variant="primary" onClick={() => go({ view: "review", id: item.id, market: market.code })}>
                    {t("restock.reviewRound")}
                  </s-button>
                )}
                {inProgress && (
                  <s-button variant="secondary" onClick={() => go({ view: "round", id: item.id, market: market.code })}>
                    {t("restock.roundDetails")}
                  </s-button>
                )}
              </div>
              <Progress list={list} market={market} count={market.limit} />
            </Card>
          )}
          <Card
            flush
            title={t(sent ? "restock.CountStillInLine" : "restock.waitlistCount", { count: list.rows.length })}
            action={
              <div className="row">
                <Search value={q} onInput={search} placeholder={t("restock.searchByEmail")} />
                {!mobile && (
                  <s-button icon="download" variant="secondary" onClick={() => exportQueue(rows)}>
                    {t("restock.export")}
                  </s-button>
                )}
              </div>
            }
          >
            <Paged
              key={q}
              rows={rows}
              size={6}
              head={
                <Head
                  labels={
                    mobile
                      ? [t("restock.customer"), t("restock.nextStep")]
                      : [
                          t("restock.position"),
                          t("restock.customer"),
                          t("restock.market"),
                          t("restock.requested"),
                          t("restock.nextStep")
                        ]
                  }
                />
              }
              render={(r) => {
                const m = list.markets.find((x) => x.rows.includes(r)) ?? market
                return (
                  <tr key={r.id}>
                    {!mobile && <td>{list.rows.indexOf(r) + 1}</td>}
                    <td>
                      <s-link onClick={() => go({ view: "detail", id: String(r.id) })}>{r.email}</s-link>
                      {mobile && <p>{region(m.code)}</p>}
                    </td>
                    {!mobile && (
                      <>
                        <td>{region(m.code)}</td>
                        <td>{date(r.requestedAt)}</td>
                      </>
                    )}
                    <td>
                      {(() => {
                        if (m.rows.slice(0, m.limit).includes(r)) {
                          return <Badge tone="blue">{t("restock.thisRound")}</Badge>
                        }
                        if (m.due > desk.now) {
                          return date(m.due, true)
                        }
                        if (m.limit) {
                          return t("restock.laterRound")
                        }
                        return t("restock.waitForStock")
                      })()}
                    </td>
                  </tr>
                )
              }}
            />
          </Card>
        </div>
        <div className="col">
          <Card
            title={t("restock.stockByMarket")}
            action={<s-link href={adminProduct(item)}>{t("restock.viewInventory")}</s-link>}
          >
            <div className="pairs">
              {list.markets.map((m) => (
                <div key={m.code}>
                  <div>
                    {m !== market && m.rows.length ? (
                      <s-link onClick={() => go({ view: "variant", id: item.id, market: m.code }, true)}>
                        {region(m.code)}
                      </s-link>
                    ) : (
                      region(m.code)
                    )}
                    <p>{m.location}</p>
                  </div>
                  <div>
                    <strong>
                      {t("restock.CountOnline", { count: m.blocked && !m.location && m.code ? "—" : (m.stock ?? "—") })}
                    </strong>
                    <p>{t("restock.CountWaiting", { count: m.rows.length })}</p>
                  </div>
                </div>
              ))}
            </div>
          </Card>
          <RuleSummary list={list} />
          <Card title={t("restock.restockEmail")} action={<s-link onClick={preview}>{t("restock.preview")}</s-link>}>
            {desk.activity.sender}
            <hr />
            <strong>{rendered?.subject ?? label(item)}</strong>
          </Card>
        </div>
      </div>
    </>
  )
}

export function Review() {
  const { t, api, list, item, market, route, go, back, desk, busy, pending, run, refresh, date, region, mobile } =
    useRound()
  const [q, search] = useState("")
  const [count, set] = useState(route.count ?? market.limit)
  const [custom, change] = useState(!!route.override || market.stock === null)
  const [value, edit] = useState(String(count || ""))
  const [editing, toggle] = useState(market.stock === null && !count)
  const [problem, fail] = useState(route.problem)
  const [changedStock, stock] = useState<number | null>()
  const large = list.rows.length > 50 || market.stock === null
  const valid =
    Number.isInteger(Number(value)) && Number(value) > 0 && Number(value) <= Math.min(1000, market.rows.length)
  const untracked = market.stock === null
  const title = (() => {
    if (problem) {
      if (problem === "unknown") {
        return t("restock.couldnTCheckStock")
      }
      return t("restock.stockChangedDuringReview")
    }
    if (editing && !untracked) {
      return t("restock.changeRecipientCount")
    }
    if (large || market.round) {
      return t("restock.reviewRound")
    }
    return t("restock.reviewFirstRound")
  })()
  const changeCount = () => {
    edit(String(count))
    change(true)
    toggle(true)
  }
  const close = () => {
    if (route.previous) {
      back()
    } else {
      go({ view: "variant", id: item.id }, true)
    }
  }
  const cancel = () => {
    if (editing && count) {
      change(count !== market.limit)
      toggle(false)
    } else {
      close()
    }
  }
  const rows = market.rows.slice(0, count)
  const visible = rows.filter((r) => r.email.includes(q.toLowerCase()))
  const preview = () => go({ view: "preview", id: item.id, previous: { ...route, count, override: custom } })
  const send = () =>
    run("send", async () => {
      const result = await action<SendResult>(api, "send", {
        variantId: item.id,
        market: market.code,
        stock: market.stock,
        recipients: rows.map((r) => r.id),
        override: custom
      })
      if (result.held === "uncertain") {
        await refresh()
        go({ view: "round", id: item.id, market: market.code }, true)
        return
      }
      if (result.held) {
        fail(result.held === "unknown" ? "unknown" : "changed")
        if (result.held === "changed") {
          const latest = await fetchItems(api, [item.id], desk.shop.locations === "enabled")
          const v = latest.get(item.id)
          if (v) {
            stock(marketStock(v.stock, v.levels, market.locationId))
          }
        }
        return
      }
      await refresh()
      go(
        { view: large || result.failed ? "round" : "variant", id: item.id, market: market.code, sent: !result.failed },
        true
      )
    })
  const next = () => {
    set(custom ? Number(value) : market.limit)
    toggle(false)
  }
  const recheck = () =>
    run("recheck", async () => {
      await refresh()
      go({ view: "variant", id: item.id, market: market.code }, true)
    })
  const previewButton = (
    <s-button icon="email" variant="secondary" onClick={preview}>
      {t("restock.previewEmail")}
    </s-button>
  )
  const actionWidth = mobile ? "fill" : "fit-content"
  const cancelButton = (
    <s-button inlineSize={actionWidth} variant="secondary" disabled={busy} onClick={cancel}>
      {problem ? t("restock.backToWaitlist") : t("restock.cancel")}
    </s-button>
  )
  const recheckButton = (
    <s-button
      inlineSize={actionWidth}
      icon="refresh"
      variant="primary"
      loading={pending === "recheck"}
      onClick={recheck}
    >
      {t("restock.recheckStock")}
    </s-button>
  )
  const actions = (
    <>
      {cancelButton}
      {(() => {
        if (problem) {
          return recheckButton
        }
        if (editing) {
          return (
            <s-button inlineSize={actionWidth} variant="primary" disabled={!valid || market.blocked} onClick={next}>
              {t("restock.reviewCountRecipients", { count: Number(value) || 0 })}
            </s-button>
          )
        }
        return (
          <s-button
            inlineSize={actionWidth}
            variant="primary"
            loading={pending === "send"}
            disabled={
              !count ||
              count > Math.min(1000, market.rows.length) ||
              market.blocked ||
              (market.stock !== null && market.stock < list.minimum)
            }
            onClick={send}
          >
            {t("restock.sendCountEmails", { count })}
          </s-button>
        )
      })()}
    </>
  )
  const product = (
    <div className="row between">
      <Product
        item={item}
        size={50}
        detail={[
          item.variantTitle === "Default Title" ? "" : item.variantTitle,
          region(market.code),
          large && !mobile ? item.sku : ""
        ]
          .filter(Boolean)
          .join("   /   ")}
      />
      {!mobile && !problem && !editing && previewButton}
    </div>
  )
  const limit = (
    <div className="stack">
      {!untracked && (
        <>
          <label className="choice">
            <input
              type="radio"
              name="recipientMode"
              checked={!custom}
              onChange={() => {
                change(false)
                edit(String(market.limit))
              }}
            />
            {t("restock.useSendingRulesCountCustomers", { count: market.limit })}
          </label>
          <label className="choice">
            <input type="radio" name="recipientMode" checked={custom} onChange={() => change(true)} />
            {t("restock.chooseHowManyToEmailThisRound")}
          </label>
        </>
      )}
      <s-box inlineSize="190px" maxInlineSize="100%">
        <s-number-field
          label={t("restock.recipientLimit")}
          suffix={t("restock.peopleUnit")}
          inputMode="numeric"
          step={1}
          min={1}
          max={Math.min(1000, market.rows.length)}
          value={value}
          onInput={(e) => {
            edit(e.currentTarget.value)
            change(true)
          }}
        />
      </s-box>
      <p>
        {t("restock.enterANumberFrom1ToMaxWeLlStartWithTheOldestRequests", { max: Math.min(1000, market.rows.length) })}
      </p>
      {valid && market.stock !== null && Number(value) > market.limit && (
        <Notice
          tone="amber"
          title={t("restock.CountCustomersWouldCompeteForUnitsUnits", {
            count: Number(value),
            units: t("restock.unitCount", { count: market.stock })
          })}
        >
          {t("restock.thatSExtraMoreEmailsThanYourRulesRecommend", { count: Number(value) - market.limit })}
        </Notice>
      )}
      <p>{t("restock.thisChangeAppliesToThisRoundOnly")}</p>
    </div>
  )
  const changeNotice = (
    <>
      <Notice tone={problem === "unknown" ? "critical" : "amber"} title={t("restock.noEmailsWereSent")}>
        {(() => {
          if (problem === "unknown") {
            return t("restock.shopifyDidnTReturnTheCurrentStockCheckAgainBeforeSendin")
          }
          if (changedStock !== undefined && changedStock !== market.stock) {
            return t("restock.stockChangedFromBeforeToAfterTheMinimumIsMinUnits", {
              before: market.stock ?? "—",
              after: changedStock ?? "—",
              count: list.minimum
            })
          }
          return t("restock.stockRecipientsOrSendingRulesChangedReviewTheLatestWait")
        })()}
      </Notice>
      <p>{t("restock.allCustomersKeptTheirPlacesOnTheWaitlist")}</p>
    </>
  )
  const summary = (
    <>
      {product}
      <hr />
      <Stats
        rows={
          large && !mobile
            ? [
                [t("restock.onlineStock"), market.stock ?? "—"],
                [t("restock.waiting"), list.rows.length],
                [t("restock.emailNow"), count],
                [t("restock.stayInLine"), list.rows.length - count]
              ]
            : [
                [t("restock.onlineStock"), market.stock ?? "—"],
                [t("restock.thisRound"), count],
                [t("restock.stillWaiting"), list.rows.length - count]
              ]
        }
      />
      <Progress list={list} market={market} count={count} />
      <p>
        {t("restock.weLlEmailTheFirstCountCustomersInMarketStockIsnTReserve", { count, market: region(market.code) })}
      </p>
    </>
  )
  const note = (
    <Notice title={t("restock.stockIsCheckedAgainBeforeSending")}>
      {t("restock.ifStockChangesReviewTheUpdatedCount")}{" "}
      {desk.settings.review &&
        t("restock.theNextRoundNeedsApprovalAfterHoursHours", { count: desk.settings.hoursBetweenRounds })}
    </Notice>
  )
  const recipients = (
    <>
      <div className="row between">
        <h2>{t("restock.recipients")}</h2>
        <s-link onClick={changeCount}>{mobile ? t("restock.setLimit") : t("restock.changeRecipientCount")}</s-link>
      </div>
      <div className="pairs">
        {rows.map((r) => (
          <div key={r.id}>
            {r.email}
            <strong>{date(r.requestedAt)}</strong>
          </div>
        ))}
      </div>
    </>
  )
  if (!mobile && (problem || (editing && !untracked) || (!large && count <= 5))) {
    return (
      <>
        <Variant />
        <Modal title={title} close={cancel} actions={actions}>
          {(() => {
            if (problem) {
              return (
                <>
                  {product}
                  <hr />
                  {changeNotice}
                </>
              )
            }
            if (editing) {
              return (
                <>
                  {product}
                  <hr />
                  {limit}
                </>
              )
            }
            return (
              <>
                {summary}
                <hr />
                {recipients}
                {note}
              </>
            )
          })()}
        </Modal>
      </>
    )
  }
  const warning = market.stock !== null && count > market.stock && (
    <Notice tone="amber" title={t("restock.moreAlertsThanUnits")}>
      {t("restock.youReEmailingCountPeopleAboutStockUnitsStockIsnTReserve", {
        count,
        stock: t("restock.unitCount", { count: market.stock })
      })}
    </Notice>
  )
  const groups = Math.ceil(count / 50)
  return (
    <>
      <Heading title={title}>
        {mobile && !problem && !editing && previewButton}
        {!mobile && !editing && actions}
      </Heading>
      {(() => {
        if (problem) {
          return (
            <Card className="stack">
              {product}
              {changeNotice}
              {mobile && recheckButton}
              {mobile && cancelButton}
            </Card>
          )
        }
        if (editing) {
          return (
            <div className="split">
              <div className="col">
                <Card className="stack">
                  {product}
                  <hr />
                  <Stats
                    rows={[
                      [t("restock.waiting"), list.rows.length],
                      [region(market.code), market.rows.length],
                      [t("restock.otherMarkets"), list.rows.length - market.rows.length]
                    ]}
                  />
                  {untracked && (
                    <Notice tone="amber" title={t("restock.shopifyIsnTTrackingInventory")}>
                      {t("restock.automaticAlertsArePausedForThisVariantChooseALimitBefor")}
                    </Notice>
                  )}
                </Card>
                <Card title={t("restock.setALimitForThisRound")} className="stack">
                  {limit}
                  {!mobile && <div className="row end">{actions}</div>}
                </Card>
              </div>
              <div className="col">
                <Card title={t("restock.trackStockInShopify")} className="stack">
                  <s-button variant="secondary" icon="external" inlineSize="fill" href={adminProduct(item)}>
                    {t("restock.openInventory")}
                  </s-button>
                  <s-button
                    inlineSize="fill"
                    icon="refresh"
                    variant="secondary"
                    loading={pending === "recheck"}
                    onClick={recheck}
                  >
                    {t("restock.recheckStock")}
                  </s-button>
                </Card>
                <RuleSummary list={list} />
              </div>
            </div>
          )
        }
        return (
          <div className="split">
            <div className="col">
              <Card className="stack">
                {summary}
                {mobile && count > 5 && (
                  <div className="row between">
                    <strong>{t("restock.waitlistCount", { count: list.rows.length })}</strong>
                    <s-link onClick={changeCount}>{t("restock.setLimit")}</s-link>
                  </div>
                )}
              </Card>
              {mobile && warning}
              {count <= 5 ? (
                <>
                  <Card className="stack">{recipients}</Card>
                  {note}
                </>
              ) : (
                <Card flush>
                  <div className="tools wrap">
                    <h2 className="grow">{t("restock.recipientsCount", { count })}</h2>
                    <Search value={q} onInput={search} placeholder={t("restock.searchByEmail")} />
                    <s-button icon="download" variant="secondary" onClick={() => exportQueue(visible)}>
                      {t("restock.export")}
                    </s-button>
                  </div>
                  <Paged
                    key={q}
                    rows={visible}
                    size={mobile ? 3 : 5}
                    head={
                      mobile ? null : (
                        <Head
                          labels={[
                            t("restock.line"),
                            t("restock.customer"),
                            t("restock.requested"),
                            t("restock.market")
                          ]}
                        />
                      )
                    }
                    render={(r) => (
                      <tr key={r.id}>
                        {!mobile && <td>{rows.indexOf(r) + 1}</td>}
                        <td>{r.email}</td>
                        <td>{date(r.requestedAt)}</td>
                        {!mobile && <td>{region(market.code)}</td>}
                      </tr>
                    )}
                  />
                </Card>
              )}
            </div>
            {(!mobile || large) && (
              <div className="col">
                {!mobile && (
                  <>
                    <Card
                      title={t("restock.roundSize")}
                      action={custom && count > 5 && <s-link onClick={changeCount}>{t("restock.edit")}</s-link>}
                    >
                      <div className="stack">
                        <label className="choice" aria-label={t("restock.useSendingRules")}>
                          <input
                            type="radio"
                            name="roundMode"

                            checked={!custom}
                            disabled={untracked}
                            onChange={() => {
                              change(false)
                              set(market.limit)
                            }}
                          />
                          <div>
                            <strong>{t("restock.useSendingRules")}</strong>
                            <p>
                              {desk.settings.alertsPerUnit === null
                                ? t("restock.everyoneWaiting")
                                : t("restock.roundPace", { count: desk.settings.alertsPerUnit })}
                            </p>
                          </div>
                        </label>
                        <label className="choice" aria-label={t("restock.setARecipientLimit")}>
                          <input
                            type="radio"

                            name="roundMode"
                            checked={custom}
                            onChange={changeCount}
                          />
                          <div>
                            <strong>{t("restock.setARecipientLimit")}</strong>
                            <p>{t("restock.thisChangeAppliesToThisRoundOnly")}</p>
                          </div>
                        </label>
                        <hr />
                        <div className="pairs">
                          <div>
                            {t("restock.eligibleMarket")}
                            <strong>{region(market.code)}</strong>
                          </div>
                          <div>
                            {market.location ?? t("restock.onlineStock")}
                            <strong>
                              {market.stock === null ? "—" : t("restock.unitCount", { count: market.stock })}
                            </strong>
                          </div>
                          <div>
                            {t("restock.waitlist")}
                            <strong>{market.rows.length}</strong>
                          </div>
                        </div>
                      </div>
                    </Card>
                    {warning}
                  </>
                )}
                <Card title={t("restock.afterYouApprove")}>
                  <Timeline
                    events={[
                      [
                        t("restock.recheckStock"),
                        t("restock.ifStockChangesBeforeTheFirstGroupReviewTheNewCount"),
                        t("restock.now"),
                        "stock"
                      ],
                      [
                        groups === 1
                          ? t("restock.sendCountEmails", { count })
                          : t("restock.sendGroupsGroupsOfUpTo50", { groups }),
                        groups === 1
                          ? t("restock.singleBatchHelp")
                          : t("restock.pauseIfTheNewLimitFallsBelowCountIncludingEmailsAlready", { count }),
                        t("restock.today"),
                        "sent"
                      ],
                      [
                        t("restock.reviewTheNextRound"),
                        t("restock.recalculateFromRemainingStock"),
                        t("restock.inHoursHours", { count: desk.settings.hoursBetweenRounds }),
                        "wait"
                      ]
                    ]}
                  />
                </Card>
              </div>
            )}
          </div>
        )
      })()}
      {mobile && !problem && <div className="actions">{actions}</div>}
    </>
  )
}

export function Round() {
  const [resolving, resolve] = useState(false)
  const {
    desk,
    t,
    market,
    list,
    item,
    round,
    run,
    api,
    refresh,
    date,
    time,
    region,
    busy,
    pending,
    go,
    mobile,
    sales,
    money
  } = useRound()
  if (!round) {
    return <Heading title={t("restock.roundNoLongerAvailable")} />
  }
  const approved = round.approved.length
  const {
    submitted,
    remaining,
    delivered,
    accepted,
    bounced,
    pending: unconfirmed
  } = roundProgress(round, desk.entries)
  const paused = round.status === "paused" || round.status === "uncertain"
  const uncertain = round.status === "uncertain"
  const unsent = remaining - unconfirmed.length
  const segments = [
    { key: "delivered", count: delivered, label: t("restock.CountDelivered", { count: delivered }) },
    { key: "accepted", count: accepted, label: t("restock.CountAccepted", { count: accepted }) },
    ...(bounced ? [{ key: "bounced", count: bounced, label: t("restock.CountBounced", { count: bounced }) }] : []),
    ...(unconfirmed.length
      ? [
          {
            key: "pending",
            count: unconfirmed.length,
            label: t(uncertain ? "restock.CountUnconfirmed" : "restock.CountSending", { count: unconfirmed.length })
          }
        ]
      : []),
    ...(unsent ? [{ key: "unsent", count: unsent, label: t("restock.CountUnsent", { count: unsent }) }] : [])
  ]
  const matches = total(
    (sales ?? []).filter(
      (s) => s.entry.variantId === item.id && round.approved.includes(s.entry.id) && s.delivered >= round.started
    )
  )
  const wait = () => go({ view: "variant", id: item.id, market: market.code })
  const pause = () =>
    run("pause", async () => {
      await action(api, "pause", { variantId: item.id, market: market.code, run: round.run })
      await refresh()
    })
  const check = () =>
    run("recheck", async () => {
      await refresh()
      wait()
    })
  const events: [string, string, string, import("./Icon").IconName?][] = [
    [t("restock.CountRecipientsApproved", { count: approved }), region(market.code), time(round.started), "success"]
  ]
  round.groups.forEach((g, i) =>
    events.unshift([
      t("restock.groupNSubmitted", { n: i + 1 }),
      t("restock.CountEmailsAcceptedForDelivery", { count: g.count }),
      time(g.at),
      "sent"
    ])
  )
  if (paused) {
    events.unshift([
      t("restock.roundPaused"),
      uncertain ? t("restock.deliveryStatusUnknown") : t("restock.reviewTheRemainingRequests"),
      time(round.updated),
      "timer"
    ])
  }
  const closeAttempts = () =>
    run("resolve", async () => {
      await action(api, "resolve", { confirmed: true, run: round.run, recipients: unconfirmed.map((r) => r.id) })
      resolve(false)
      await refresh()
    })
  const button = (() => {
    if (uncertain) {
      return (
        <s-button
          inlineSize={mobile ? "fill" : "fit-content"}
          variant="primary"
          disabled={busy || !unconfirmed.length}
          onClick={() => resolve(true)}
        >
          {t("restock.reviewAttempts")}
        </s-button>
      )
    }
    if (paused) {
      return (
        <s-button
          inlineSize={mobile ? "fill" : "fit-content"}
          icon="refresh"
          variant="primary"
          loading={pending === "recheck"}
          onClick={check}
        >
          {t("restock.recheckStock")}
        </s-button>
      )
    }
    return (
      round.status !== "done" && (
        <s-button
          icon="pause-circle"
          variant="secondary"
          loading={pending === "pause"}
          disabled={round.status === "sending"}
          onClick={pause}
        >
          {t("restock.pauseRound")}
        </s-button>
      )
    )
  })()
  return (
    <>
      {resolving && uncertain && (
        <Modal
          title={t("restock.reviewAttempts")}
          close={() => resolve(false)}
          actions={
            <>
              <s-button variant="secondary" disabled={busy} onClick={() => resolve(false)}>
                {t("restock.cancel")}
              </s-button>
              <s-button
                variant="primary"
                onClick={closeAttempts}
                loading={pending === "resolve"}
                disabled={!unconfirmed.length}
              >
                {t("restock.closeAttempts")}
              </s-button>
            </>
          }
        >
          <Notice tone="amber" title={t("restock.deliveryStatusUnknown")}>
            {t("restock.closeWithoutRetry")}
          </Notice>
          <div className="stack">
            {unconfirmed.map((r) => (
              <div className="row between" key={r.id}>
                <strong>{r.email}</strong>
                <small>{time(r.attemptedAt ?? round.updated)}</small>
              </div>
            ))}
          </div>
        </Modal>
      )}
      <Heading title={mobile && paused ? t("restock.roundPaused") : t("restock.roundDetails")}>
        {!mobile && (
          <>
            <s-button variant="secondary" onClick={wait}>
              {t("restock.viewWaitlist")}
            </s-button>
            {button}
          </>
        )}
      </Heading>
      <div className="split">
        <div className="col">
          <Card className="stack">
            <div className="row between">
              <Product
                item={item}
                size={48}
                detail={[
                  mobile && item.variantTitle !== "Default Title" ? item.variantTitle : subtitle(item),
                  region(market.code)
                ]
                  .filter(Boolean)
                  .join(" / ")}
              />
              <Badge tone={paused ? "amber" : "blue"}>
                {(() => {
                  if (paused) {
                    return t("restock.paused")
                  }
                  if (round.status === "done") {
                    return t("restock.sent")
                  }
                  return t("restock.sending")
                })()}
              </Badge>
            </div>
            <hr />
            {paused ? (
              <Notice
                tone="amber"
                title={(() => {
                  if (round.status === "uncertain") {
                    return t("restock.deliveryStatusUnknown")
                  }
                  return round.stock === null || round.stock >= list.minimum
                    ? t("restock.roundPaused")
                    : t("restock.sendingStoppedWithStockUnitsLeft", { count: round.stock })
                })()}
              >
                {(() => {
                  if (uncertain) {
                    return t("restock.checkTheEmailServiceBeforeTakingAnyFurtherAction")
                  }
                  if (round.stock === null || round.stock >= list.minimum) {
                    return t("restock.reviewTheRemainingRequests")
                  }
                  return t("restock.theMinimumIsMinUnitsCountRequestsWereHeld", { min: list.minimum, count: remaining })
                })()}
              </Notice>
            ) : (
              round.status !== "done" && (
                <p>{t("restock.pauseIfTheNewLimitFallsBelowCountIncludingEmailsAlready", { count: approved })}</p>
              )
            )}
            <Stats
              rows={[
                [t("restock.approved"), approved],
                [t("restock.submitted"), submitted],
                [paused ? t("restock.held") : t("restock.remaining"), remaining],
                [t("restock.onlineStock"), round.stock ?? "—"]
              ]}
            />
            <div className="bar sent" aria-hidden="true">
              {segments.map(({ key, count }) => (
                <span key={key} data-stage={key} style={{ width: (count / approved) * 100 + "%" }} />
              ))}
            </div>
            <div className="row legend sent wrap">
              {segments.map(({ key, label }) => (
                <span key={key} data-stage={key}>
                  {label}
                </span>
              ))}
            </div>
            {mobile && button}
          </Card>
          <Card
            title={t("restock.roundHistory")}
            action={<s-link onClick={() => go({ view: "Requests" })}>{t("restock.viewRequests")}</s-link>}
          >
            <Timeline events={events} />
          </Card>
        </div>
        <div className="col">
          <Card
            title={t("restock.CountStillInLine", { count: list.rows.length })}
            action={<s-link onClick={wait}>{t("restock.viewWaitlist")}</s-link>}
          >
            <div className="pairs">
              {list.markets.map((m) => (
                <div key={m.code}>
                  {region(m.code)}
                  <strong>{m.rows.length}</strong>
                </div>
              ))}
            </div>
          </Card>
          <Card title={t("restock.nextRound")}>
            <p>
              {(() => {
                if (uncertain) {
                  return t("restock.reviewBeforeNextRound")
                }
                return market.due
                  ? t("restock.nextStockCheckAfterDate", { date: date(market.due, true) })
                  : t("restock.recalculateFromRemainingStock")
              })()}
            </p>
            <hr />
            <s-link onClick={() => go({ view: "Settings" })}>{t("restock.viewSendingRules")}</s-link>
          </Card>
          <Card
            title={t("restock.salesAfterAlerts")}
            action={<s-link onClick={() => go({ view: "Sales" })}>{t("restock.viewSales")}</s-link>}
          >
            <div className="pairs">
              <div>
                {t("restock.unitsSold")}
                <strong>{sales ? matches.units : "—"}</strong>
              </div>
              <div>
                {t("restock.netSales")}
                <strong>{sales ? money(matches.net) : "—"}</strong>
              </div>
            </div>
            <hr />
            <p>{t("restock.ordersCanMatchTheseAlertsFor7DaysInventoryChangesAloneD")}</p>
          </Card>
        </div>
      </div>
    </>
  )
}

export function Preview() {
  const { t, item, back } = useRound()
  const [phone, device] = useState(true),
    [dark, theme] = useState(false)
  const rendered = useAlertPreview(item.id)
  return (
    <>
      <Heading title={t("restock.previewEmail")}>
        <s-button variant="secondary" onClick={back}>
          {t("restock.backToReview")}
        </s-button>
      </Heading>
      {rendered ? (
        <div className="split">
          <div className="preview">
            <div style={{ maxWidth: phone ? 390 : 600, margin: "auto" }}>
              <EmailFrame html={rendered.html} t={t} dark={dark} capHeight={false} />
            </div>
          </div>
          <div className="col">
            <Card title={t("restock.messageDetails")} className="stack">
              <div>
                <strong>{t("restock.from")}</strong>
                <p>{rendered.from}</p>
              </div>
              <div>
                <strong>{t("restock.subject")}</strong>
                <p>{rendered.subject}</p>
              </div>
              <div>
                <strong>{t("restock.inboxPreview")}</strong>
                <p>{rendered.snippet}</p>
              </div>
              <hr />
              <div className="row between">
                {t("restock.selectedVariant")}
                <strong>{item.sku || item.variantTitle}</strong>
              </div>
              {item.url && (
                <s-button
                  variant="secondary"
                  icon="external"
                  inlineSize="fill"
                  target="_blank"
                  href={item.url + "?variant=" + numericId(item.id)}
                >
                  {t("restock.openProductPage")}
                </s-button>
              )}
            </Card>
            <Card title={t("restock.previewSettings")}>
              <SegmentedTabs
                label={t("emails.editor.preview.size")}
                selected={phone ? "phone" : "desktop"}
                onSelect={(id) => device(id === "phone")}
                tabs={[
                  { id: "desktop", label: t("restock.desktop") },
                  { id: "phone", label: t("restock.phone") }
                ]}
              />
              <SegmentedTabs
                label={t("restock.previewAppearance")}
                selected={dark ? "dark" : "light"}
                onSelect={(id) => theme(id === "dark")}
                tabs={[
                  { id: "light", label: t("restock.light") },
                  { id: "dark", label: t("restock.dark") }
                ]}
              />
            </Card>
            <Notice title={t("restock.yourSelectionIsSaved")}>
              {t("restock.returnToReviewToCheckStockAndApproveRecipientsPreviewin")}
            </Notice>
          </div>
        </div>
      ) : (
        <p>
          {rendered === null
            ? t("restock.couldnTPreviewThisVariantReturnToReviewAndRefresh")
            : t("restock.loadingPreview")}
        </p>
      )}
    </>
  )
}
