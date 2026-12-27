import type { ComponentChildren } from "preact"
import { useState } from "preact/hooks"
import {
  expand,
  differences,
  ruleResults,
  purchaseTags,
  tagsForShipping,
  dayAt,
  formatMoney,
  ready,
  reasons,
  refundPlan,
  retryMergeEmail,
  shippingRefund,
  type Purchase,
  type Shipment,
  type Workspace
} from "../../../shared/orderMerge"
import { Card, CheckLine, OrderLinks, OrderText, Check, Original, Pair, sum, download } from "./ui"
const stages = {
  reserving: "Reserving",
  packing: "Packing",
  dispatching: "Checking dispatch",
  shipped: "Completed",
  undoing: "Undoing",
  undone: "Undone",
  repair: "Needs attention"
}
export function shipmentStatus(job: Shipment) {
  if (job.stage === "dispatching" && job.label && job.orders.every((row) => row.sent)) {
    if (job.label.status === "approval") {
      return "Awaiting approval"
    }
    if (job.label.status === "review" || job.alert) {
      return "Needs attention"
    }
    return job.label.quote ? "Checking refund" : "Awaiting label cost"
  }
  return job.stage === "shipped" && job.alert ? "Needs attention" : stages[job.stage]
}
export function ShipmentView({
  data,
  orders,
  job,
  manual = false,
  reminder,
  previous,
  timing,
  membershipChanged,
  back,
  run,
  busy
}: {
  data: Workspace
  orders: Purchase[]
  manual?: boolean
  reminder?: ComponentChildren
  previous?: Purchase[]
  timing?: string
  membershipChanged?: boolean
  job?: Shipment
  back: () => void
  run: (action: Record<string, unknown>) => void
  busy: boolean
}) {
  const [confirm, set] = useState(false),
    [approved, approve] = useState(false),
    [undo, cancel] = useState(false),
    [returns, find] = useState(false)
  const [allEvents, showEvents] = useState(false)
  const [approveCost, setApproveCost] = useState(false)
  const [manualCost, setManualCost] = useState(false)
  const [takeOver, setTakeOver] = useState(false)
  const [checkedRefund, setCheckedRefund] = useState(false)
  const [pickList, setPickList] = useState(false)
  const [internal, showInternal] = useState(false)
  const [send, notify] = useState(data.settings.send)
  const first = orders[0]
  if (!first) {
    return <s-banner tone="critical">Refresh to check these orders.</s-banner>
  }
  const s = job?.settings ?? data.settings
  const issues = job ? [] : reasons(orders, s, data.now, data.zone, data.shipments)
  const rules = job ? [] : ruleResults(orders, s, data.now, data.zone)
  const mismatches = job
    ? []
    : orders
        .slice(1)
        .map((order) => ({ order, fields: differences(order, first, true) }))
        .filter((item) => item.fields.length)
  const plan = job ? job.orders.map(shippingRefund) : refundPlan(orders, s)
  const review = job?.orders.find((row) => row.id === job.refundReview && !row.refundManaged)
  const manualRefunds = job?.orders.filter((row) => row.refundManaged) ?? []
  const canPack = job?.stage === "packing" && !job.alert
  const refund = plan.reduce((a, b) => a + b, 0)
  const money = (value: number) => formatMoney(value, first.currency)
  const label = job?.label
  const byCost = s.refund === "label"
  const shippingPaid = (label?.charges ?? orders.map((o) => o.shipping)).reduce((a, b) => a + b, 0)
  let costStatus = job?.orders.every((r) => r.sent) ? "Checking Shopify" : "After fulfillment"
  if (label?.status === "review") {
    costStatus = "Needs review"
  }
  if (label?.status === "manual") {
    costStatus = "Handled in Shopify"
  }
  const recheckLabel = byCost ? "Recheck label cost" : "Recheck tracking and refunds"
  let confirmText = "I confirmed no picking or label purchase has started."
  if (byCost && s.autoCap > 0) {
    confirmText = "I checked packing and labels and approve a refund up to " + money(s.autoCap) + " after fulfillment."
  } else if (refund) {
    confirmText = "I checked packing and labels and approve a " + money(refund) + " refund after dispatch."
  }
  const costSummary = byCost && (
    <>
      <Pair label="Shipping paid">{money(shippingPaid)}</Pair>
      {label?.quote && label.status !== "review" ? (
        <Pair label={label.quote.source === "timeline" ? "Label cost from timeline" : "Label cost from report"}>
          {money(label.quote.cost)}
        </Pair>
      ) : (
        <Pair label="Shopify Shipping label cost">{costStatus}</Pair>
      )}
      {s.handlingFee > 0 && <Pair label="Handling fee">{money(s.handlingFee)}</Pair>}
      {label?.status === "manual" && <p>Handle the shipping refund in Shopify.</p>}
      {label?.status !== "manual" && label?.status !== "review" && label?.quote && (
        <Pair label="Calculated refund">{money(Math.max(0, shippingPaid - label.quote.cost - s.handlingFee))}</Pair>
      )}
      {label?.retryAt && !job?.alert ? (
        <p className="muted">
          Tracking is synced. We’ll check Shopify automatically for up to 24 hours. No refund has been sent.
        </p>
      ) : null}
      {label?.status !== "manual" && !label?.quote && !label?.retryAt && (
        <>
          <p className="muted">
            Refund the difference after fulfillment. If the cost exceeds the shipping paid, the customer won’t be
            charged more.
          </p>
          <p className="muted">
            {s.autoCap
              ? "Refunds up to " + money(s.autoCap) + " are automatic. Larger amounts need approval."
              : "Every refund needs approval."}
          </p>
        </>
      )}
    </>
  )
  const change = (action: string) => run({ action, id: job?.id, version: job?.version, confirm: true })
  const create = () =>
    run({
      action: "create",
      manual,
      reviewedAt: data.now,
      ids: orders.map((o) => o.id),
      updated: orders.map((o) => o.updated),
      refund,
      send,
      confirm: true
    })
  const unshipped = job?.orders.filter((row) => !row.sent) ?? []
  const origin = (rule: string) => {
    if (rule === "all") {
      return orders
    }
    if (rule === "none") {
      return []
    }
    return rule === "oldest" ? orders.slice(0, 1) : orders.slice(-1)
  }
  const title = confirm ? "Confirm shipment" : "Review merge"
  const refundLabel = (i: number) => {
    if (job?.orders[i]?.refundManaged) {
      return "Handled in Shopify on "
    }
    if (review && job?.orders[i]?.id === review.id) {
      return "Check refund on "
    }
    if (job?.orders[i]?.refundId) {
      return "Submitted on "
    }
    if (job?.orders[i]?.refundBlocked) {
      return "Check refund on "
    }
    if (byCost) {
      return "Refund on "
    }
    return plan[i] ? "Refund after dispatch on " : "Keep shipping on "
  }
  const resolve = (value: string) =>
    expand(
      value,
      orders.map((o) => o.name),
      dayAt(job?.created ?? data.now, data.zone)
    )
  const retrying = unshipped.some((row) => row.pendingTracking)
  const completed = job?.stage === "shipped"
  const trackingReview = completed && !!job.alert
  const warningTitle = job?.stage === "packing" ? "Packing paused" : "Shipment needs attention"
  const singleParcel =
    orders.length === 2
      ? "One tracking number covers both original orders."
      : "One tracking number covers all " + orders.length + " original orders."
  const trackingNumbers = [...new Set(job?.orders.flatMap((r) => (r.sent ? [r.sent] : [])) ?? [])]
  const parcelCount = trackingNumbers.length === 1 ? "1 parcel" : trackingNumbers.length + " parcels"
  const visibleEvents = job?.events.slice().reverse() ?? []
  const refunded = orders.reduce((total, o) => total + o.refunded, 0)
  const net = orders.reduce((total, o) => total + o.paid, 0)
  const pricing = job?.stage === "dispatching" && label && !unshipped.length
  const packing = job?.stage === "packing" || job?.stage === "dispatching"
  return (
    <>
      <div className="between no-print">
        <div className="row">
          <s-button variant="tertiary" icon="arrow-left" accessibilityLabel="Back" onClick={back} />
          <h2 className="view-title">{job ? job.id.slice(0, 11).toUpperCase() : title}</h2>
          {job && !completed && <s-badge>{shipmentStatus(job)}</s-badge>}
        </div>
        {job && (
          <div className="row">
            <s-button
              icon="download"
              variant="tertiary"
              accessibilityLabel="Export recovery details"
              interestFor="export-details"
              onClick={() =>
                download(job.id + "-recovery", [
                  [
                    "Group",
                    "Shipping order",
                    "Shipping order ID",
                    "Order",
                    "ID",
                    "Hold",
                    "Tracking",
                    "Refund ID",
                    "Refund handling"
                  ],
                  ...job.orders.map((row) => [
                    job.id,
                    job.shippingOrder?.name ?? "",
                    job.shippingOrder?.id ?? "",
                    row.name,
                    row.id,
                    row.hold ?? "",
                    row.sent ?? row.pendingTracking ?? "",
                    row.refundId ?? "",
                    row.refundManaged ? "Shopify only" : (row.refund && "Order Merge") || "None"
                  ])
                ])
              }
            />
            <s-tooltip id="export-details">Export recovery details</s-tooltip>
            <s-button
              icon="menu-horizontal"
              accessibilityLabel="More shipment actions"
              variant="tertiary"
              commandFor="shipment-more"
            />
            <s-menu id="shipment-more" accessibilityLabel="Shipment actions">
              <s-button
                onClick={() =>
                  download(job.id + "-events", [
                    ["Date", "Event"],
                    ...visibleEvents.map((e) => [new Date(e.at).toISOString(), e.action])
                  ])
                }
              >
                Export events
              </s-button>
              {canPack && (
                <s-button
                  onClick={() =>
                    download(job.id, [
                      ["Order", "Item", "SKU", "Quantity", "Options"],
                      ...orders.flatMap((o) =>
                        o.items.map((it) => [o.name, it.title, it.sku, String(it.quantity), it.details])
                      )
                    ])
                  }
                >
                  Download pick list
                </s-button>
              )}
            </s-menu>
          </div>
        )}
        {!job && (
          <div className="row">
            <s-button variant="tertiary" onClick={back}>
              Cancel
            </s-button>
            <s-button
              variant="primary"
              disabled={
                busy ||
                membershipChanged ||
                !!issues.length ||
                !!data.missing.length ||
                !ready(s) ||
                (!manual && data.partial) ||
                !approved
              }
              onClick={() => {
                if (confirm) {
                  create()
                } else {
                  set(true)
                }
              }}
            >
              {confirm ? "Create merged order" : "Continue"}
            </s-button>
          </div>
        )}
      </div>
      {previous && (
        <s-banner tone="warning" heading="Review the latest order details">
          {orders.map((order) => {
            const old = previous.find((o) => o.id === order.id)
            const fields = old ? differences(order, old) : []
            if (old && !fields.length && old.updated === order.updated) {
              return null
            }
            return (
              <p key={order.id}>
                <Original order={order} /> {old && !fields.length && "Shopify updated this order."}
                {old && !!fields.length && "Changed fields include " + fields.join(", ") + "."}
                {!old && "Joined this group."}
              </p>
            )
          })}
          <p>Check the items, shipping charges and eligibility again before confirming.</p>
        </s-banner>
      )}
      {job?.alert && (
        <s-banner
          tone="warning"
          heading={review || label?.status === "approval" ? "Review shipping refund" : warningTitle}
        >
          <OrderText orders={orders} text={job.alert} />
        </s-banner>
      )}
      {!undo && !returns && !job?.alert && reminder}
      {issues.length > 0 && (
        <s-banner tone="critical" heading="These orders can’t merge">
          {issues.map((m) => (
            <p key={m}>
              <OrderText orders={orders} text={m} />
            </p>
          ))}
        </s-banner>
      )}
      {!job && !confirm && (!!rules.length || !!mismatches.length || timing) && (
        <Card heading="Eligibility and timing">
          {mismatches.map(({ order, fields }) => (
            <div key={order.id}>
              <Original order={order} /> differs from <Original order={first} /> in {fields.join(", ")}.
            </div>
          ))}
          {rules.map((group, i) => (
            <div className="stack" key={i}>
              <div className="between">
                <strong>
                  Rule group {i + 1} ({group.match === "all" ? "match all" : "match any"})
                </strong>
                <s-badge tone={group.passed ? "success" : "warning"}>{group.passed ? "Passed" : "Failed"}</s-badge>
              </div>
              {group.conditions.map(({ clause, matches, passed }, index) => {
                const failed = matches.filter((m) => !m.passed).map((m) => m.order)
                const accepted = matches.filter((m) => m.passed).map((m) => m.order)
                return (
                  <div className="rule-check" key={index}>
                    <div className="between">
                      <span>
                        {clause.scope === "any" ? "Any order" : "Every order"} with{" "}
                        {clause.field === "customerTag" && "customer tag"}
                        {clause.field === "sku" && "SKU"}
                        {!["sku", "customerTag"].includes(clause.field) && clause.field} {clause.operator}{" "}
                        {clause.value}
                        {clause.field === "age" ? " min" : ""}
                      </span>
                      <s-badge tone={passed ? "success" : "warning"}>{passed ? "Matched" : "Unmatched"}</s-badge>
                    </div>
                    {!!accepted.length && (
                      <p>
                        Matched <OrderLinks orders={accepted} />
                      </p>
                    )}
                    {!!failed.length && (
                      <p>
                        Didn’t match <OrderLinks orders={failed} />
                      </p>
                    )}
                  </div>
                )
              })}
            </div>
          ))}
          {timing && <Pair label="Automation">{issues.length ? "Excluded from automatic merging" : timing}</Pair>}
        </Card>
      )}
      {job && !pricing && (job.alert || ["repair", "reserving", "undoing", "dispatching"].includes(job.stage)) && (
        <Card heading="Shipment recovery">
          {job.creatingOrder && (
            <p>
              Shopify may already have a shipping order. Check for that order before packing. Retrying looks up the
              existing order.
            </p>
          )}
          {job.stage === "undoing" && (
            <p>Wait for Shopify to confirm cancellation. Keep the originals on hold until then.</p>
          )}
          {retrying && (
            <p>
              Check tracking in Shopify before retrying. A fulfillment may have succeeded even if the request timed out.
            </p>
          )}
          {job.orders.map((row) => (
            <div className="between" key={row.id}>
              <Original order={row} />
              <span>
                {row.sent && "Tracking synced (" + row.sent + ")"}
                {!row.sent && row.pendingTracking && "Tracking unconfirmed (" + row.pendingTracking + ")"}
                {!row.sent &&
                  !row.pendingTracking &&
                  (row.hold ? "Hold recorded, awaiting tracking" : "Check hold in Shopify")}
              </span>
            </div>
          ))}
          {job.shippingOrder && (
            <Pair label="Shipping order">
              <Original order={job.shippingOrder} />
            </Pair>
          )}
          <p className="muted">
            Confirm the current status in Shopify before releasing holds or sending a replacement.
          </p>
        </Card>
      )}
      {!job && !ready(s) && (
        <s-banner tone="warning">Complete the warehouse and reporting checks in Settings before you merge.</s-banner>
      )}
      {confirm && (
        <s-banner tone="warning" heading="Create one shipping order?">
          Order Merge will hold the originals and create a Shopify test order with the combined prices, discounts, tax
          and shipping. Payments and inventory stay on the originals.
        </s-banner>
      )}
      {canPack && (
        <div className="print-only packing-document">
          <h1>{pickList ? "Pick list" : "Packing slip"}</h1>
          {pickList && <p>{job.id}</p>}
          <p>{first.recipient}</p>
          <p>{first.address}</p>
          {orders.map((o) => (
            <div key={o.id}>
              <h2>{o.name}</h2>
              {o.items.map((it) => (
                <div className="line" key={it.id}>
                  <strong>
                    {it.quantity} × {it.title}
                  </strong>
                  <p>{[it.sku, it.details].filter(Boolean).join(", ")}</p>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
      <div className="split no-print">
        <div className="stack">
          <Card>
            <div className="stack">
              <div className="between">
                <h2>{first.recipient || "Missing recipient"}</h2>
                <div className="row">
                  {completed ? (
                    <s-badge tone={trackingReview ? "warning" : "success"}>
                      {trackingReview ? "Needs attention" : "Completed"}
                    </s-badge>
                  ) : (
                    <s-badge>{first.service || "No service"}</s-badge>
                  )}
                  {first.account && (
                    <s-link href={"shopify:admin/customers/" + first.account.split("/").at(-1)} target="_blank">
                      View customer
                    </s-link>
                  )}
                </div>
              </div>
              <p className="muted">{first.address}</p>
              {!completed && (job || !!issues.length) && <Pair label="Location">{first.locationName}</Pair>}
              <table className="table purchases no-print">
                <thead>
                  <tr>
                    <th>Order</th>
                    <th>Item</th>
                    <th>Qty</th>
                    <th>Items</th>
                    <th>Shipping</th>
                    <th>Paid</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map((o, i) => (
                    <tr key={o.id}>
                      <td>
                        <Original order={o} />
                        {o.address !== first.address && <p>{o.address}</p>}
                        {!completed && job?.orders[i]?.sent && <p>Tracking {job.orders[i]?.sent}</p>}
                      </td>
                      <td>
                        {o.items.map((it) => (
                          <div key={it.id}>
                            <strong>{it.title}</strong>
                            <div className="muted">{[it.sku, it.details].filter(Boolean).join(", ")}</div>
                          </div>
                        ))}
                      </td>
                      <td data-caption="Units">{o.items.reduce((a, b) => a + b.quantity, 0)}</td>
                      <td data-caption="Items">{money(o.subtotal)}</td>
                      <td data-caption="Shipping">{money(o.shipping)}</td>
                      <td data-caption="Paid">{money(completed ? o.paid + o.refunded : o.paid)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {trackingReview && (
                <p>Shopify can keep the original orders marked as fulfilled after you void a label.</p>
              )}
              {completed && !trackingReview && (
                <CheckLine
                  title="All orders fulfilled"
                  detail={trackingNumbers.length === 1 ? singleParcel : "Tracking is recorded on each original order."}
                />
              )}
              {!completed && (
                <div className="total no-print">
                  <Pair label={job ? "Net payments" : "Already paid"}>{sum(orders, "paid")}</Pair>
                </div>
              )}
            </div>
          </Card>
          {canPack && (
            <Card heading="Combined pick list">
              <div className="stack">
                {orders.flatMap((o) =>
                  o.items.map((it) => (
                    <div className="between line" key={it.id}>
                      <div>
                        <strong>
                          {it.quantity} × {it.title}
                        </strong>
                        <p>{it.details}</p>
                        <span className="muted">{it.sku}</span>
                      </div>
                      <Original order={o} />
                    </div>
                  ))
                )}
                <Pair label="Item weight">
                  {orders.some((o) => o.items.some((i) => !i.grams))
                    ? "Check item weights"
                    : orders.flatMap((o) => o.items).reduce((n, i) => n + i.grams * i.quantity, 0) + " g"}
                </Pair>
                <div className="between">
                  <div className="row">
                    <s-button
                      icon="print"
                      onClick={() => {
                        setPickList(false)
                        requestAnimationFrame(() => window.print())
                      }}
                    >
                      Print packing slip
                    </s-button>
                    <s-button
                      variant="tertiary"
                      onClick={() => {
                        setPickList(true)
                        requestAnimationFrame(() => window.print())
                      }}
                    >
                      Print pick list
                    </s-button>
                  </div>
                  {job.shippingOrder && (
                    <div>
                      Print in Shopify on <Original order={job.shippingOrder} />
                    </div>
                  )}
                </div>
              </div>
            </Card>
          )}
          {!completed && (
            <div className="no-print">
              <Card heading="Shipping refund">
                <div className="stack">
                  {costSummary}
                  {(!byCost || (label?.quote && label.status !== "review")) &&
                    orders.map((o, i) => (
                      <Pair
                        key={o.id}
                        label={
                          <>
                            {refundLabel(i)}
                            <Original order={o} />
                          </>
                        }
                      >
                        {job?.orders[i]?.refundManaged ? "Manual" : money(plan[i] || (byCost ? 0 : o.shipping))}
                      </Pair>
                    ))}
                  {job &&
                    label &&
                    (label.status === "approval" || label.status === "review") &&
                    job.alert &&
                    (data.owner ? (
                      <div className="stack">
                        {manualCost ? (
                          <p>
                            You’ll handle any shipping refund in Shopify. Order Merge won’t send money or a receipt.
                          </p>
                        ) : (
                          label.status === "approval" && (
                            <Check
                              checked={approveCost}
                              change={setApproveCost}
                              label={"I approve a " + money(refund) + " shipping refund to the original payments."}
                            />
                          )
                        )}
                        <div className="row">
                          {manualCost ? (
                            <>
                              <s-button disabled={busy} onClick={() => change("handOffLabel")}>
                                Confirm handoff
                              </s-button>
                              <s-button disabled={busy} variant="tertiary" onClick={() => setManualCost(false)}>
                                Cancel
                              </s-button>
                            </>
                          ) : (
                            <>
                              {label.status === "approval" && (
                                <s-button
                                  variant="primary"
                                  disabled={busy || !approveCost}
                                  onClick={() =>
                                    run({
                                      action: "approveLabel",
                                      id: job.id,
                                      version: job.version,
                                      refund,
                                      confirm: true
                                    })
                                  }
                                >
                                  Refund {money(refund)}
                                </s-button>
                              )}
                              <s-button disabled={busy} variant="tertiary" onClick={() => setManualCost(true)}>
                                Handle in Shopify
                              </s-button>
                            </>
                          )}
                        </div>
                      </div>
                    ) : (
                      <p>The store owner can approve the refund or handle it in Shopify.</p>
                    ))}
                  {!job && !byCost && (
                    <div className="total">
                      <Pair label="Net after refund">{money(orders.reduce((n, o) => n + o.paid, 0) - refund)}</Pair>
                    </div>
                  )}
                  {!job && <Check checked={approved} change={approve} label={confirmText} />}
                  {!manualCost && (refund > 0 || byCost) && s.sendRefund && (
                    <p className="muted">We’ll email a receipt after Shopify confirms the refund.</p>
                  )}
                </div>
              </Card>
            </div>
          )}
          {!job && (
            <Card>
              <div className="feature">
                <span className="tile">
                  <s-icon type="email" />
                </span>
                <div className="fill">
                  <strong>Email the customer when the merged order is ready</strong>
                  <p className="muted">
                    {s.send
                      ? "Link each original order to its status page."
                      : "Enable customer email in Settings to send a confirmation."}
                  </p>
                </div>
                <s-switch
                  label="Email the customer"
                  labelAccessibilityVisibility="exclusive"
                  checked={send}
                  disabled={!s.send}
                  onChange={(e) => notify(e.currentTarget.checked)}
                />
              </div>
            </Card>
          )}
          {job && (
            <div className="no-print stack">
              <Card>
                <div className="between">
                  <h2>Activity</h2>
                  {visibleEvents.length > 5 && (
                    <s-link onClick={() => showEvents(!allEvents)}>{allEvents ? "Latest events" : "All events"}</s-link>
                  )}
                </div>
                <div className="stack">
                  {visibleEvents.slice(0, allEvents ? undefined : 5).map((event, i) => (
                    <div className="event" key={i}>
                      <time
                        className="muted"
                        title={new Date(event.at).toLocaleString(undefined, { timeZone: data.zone })}
                      >
                        {new Date(event.at).toLocaleTimeString(undefined, {
                          timeZone: data.zone,
                          hour: "numeric",
                          minute: "2-digit"
                        })}
                      </time>
                      <s-icon type="clock" color="subdued" />
                      <span>
                        <OrderText orders={orders} text={event.action} />
                      </span>
                    </div>
                  ))}
                </div>
              </Card>
              {completed && !trackingReview && (
                <Card>
                  <div className="feature">
                    <span className="tile">
                      <s-icon type="check-circle" tone="success" />
                    </span>
                    <div className="fill">
                      <strong>Shipment complete</strong>
                      <p className="muted">Tracking is recorded on the original orders.</p>
                    </div>
                    <s-button onClick={back}>Done</s-button>
                  </div>
                </Card>
              )}
            </div>
          )}
        </div>
        <div className="stack no-print">
          {!job ? (
            <>
              <Card heading="Eligibility">
                <div className="stack">
                  {issues.length ? (
                    "Resolve every exclusion before continuing."
                  ) : (
                    <>
                      <CheckLine
                        title="Same customer and recipient"
                        detail={[first.recipient, first.destination].filter(Boolean).join(", ")}
                      />
                      <CheckLine
                        title="All orders paid and unfulfilled"
                        detail="No edits, refunds or prior fulfillment"
                      />
                      <CheckLine
                        title={"One parcel from " + first.locationName}
                        detail={first.service + " shipping on all orders"}
                      />
                    </>
                  )}
                </div>
              </Card>
              <Card heading="What changes">
                <div className="stack">
                  <Pair label="Shopify purchases">{orders.length}</Pair>
                  <Pair label="New shipping orders">1</Pair>
                  <Pair label="New payments">0</Pair>
                  <Pair label="New stock claims">0</Pair>
                  <s-divider />
                  <CheckLine
                    title="One pick list"
                    detail="Ship the merged order in Shopify. Tracking syncs to the originals."
                  />
                  <CheckLine
                    title="Returns and refunds"
                    detail="Use the paid orders, even if Shopify also shows the items on the merged order."
                  />
                </div>
              </Card>
            </>
          ) : (
            <>
              {completed ? (
                <>
                  <Card heading="Shipment">
                    <div className="feature">
                      <span className="tile">
                        <s-icon type="delivery" />
                      </span>
                      <div className="fill">
                        <strong>{first.service || "Shipping"}</strong>
                        <p className="muted">{[first.locationName, first.destination].filter(Boolean).join(" to ")}</p>
                      </div>
                      <s-badge tone={job.alert ? "warning" : "success"}>
                        {job.alert ? "Check tracking" : "Shipped"}
                      </s-badge>
                    </div>
                    <s-divider />
                    <div>
                      <strong>{trackingReview ? "Previously synced tracking" : parcelCount}</strong>
                      {trackingNumbers.map((n) => (
                        <p key={n} className="muted">
                          Tracking {n}
                        </p>
                      ))}
                    </div>
                    {job.shippingOrder && (
                      <Pair label="Merged order">
                        <Original order={job.shippingOrder} />
                      </Pair>
                    )}
                    {job.shippingOrder && (
                      <s-button disabled={busy} onClick={() => change("dispatch")}>
                        Check tracking in Shopify
                      </s-button>
                    )}
                    {job.delivery !== "off" && <Pair label="Customer email">{job.delivery}</Pair>}
                    {job.refundDelivery && (
                      <Pair label="Refund receipt">
                        {job.refundDelivery === "sent" ? "Submitted" : "Check email history"}
                      </Pair>
                    )}
                  </Card>
                  <Card heading="Payments and refunds">
                    {costSummary}
                    <Pair label="Original payments">{money(net + refunded)}</Pair>
                    <Pair label="Shipping refunded">{money(0 - refund)}</Pair>
                    {refunded > refund && <Pair label="Other refunds">{money(refund - refunded)}</Pair>}
                    {refund > 0 && (
                      <p className="muted">
                        Refunded on <OrderLinks orders={job.orders.filter((o) => shippingRefund(o) > 0)} />
                      </p>
                    )}
                    {!!manualRefunds.length && (
                      <p className="muted">
                        Check manual refunds on <OrderLinks orders={manualRefunds} />. Only confirmed Order Merge
                        refunds count toward shipping refunds.
                      </p>
                    )}
                    <s-divider />
                    <div className="total">
                      <Pair label="Net payments">{money(net)}</Pair>
                    </div>
                  </Card>
                </>
              ) : (
                <Card heading={retrying ? "Repair tracking" : "Shipment actions"}>
                  <div className="stack">
                    {job.shippingOrder && packing && (
                      <>
                        <div className="feature">
                          <span className="tile">
                            <s-icon type="package" />
                          </span>
                          <div className="fill">
                            <strong>
                              Merged order <Original order={job.shippingOrder} />
                            </strong>
                            <p className="muted">
                              Shipping only. Ignore any balance due. Use the originals for refunds and returns.
                            </p>
                          </div>
                        </div>
                        {unshipped.length > 0 && !job.alert && (
                          <>
                            <p>
                              Buy one label and fulfill the merged order in Shopify. Order Merge checks for tracking
                              every minute.
                            </p>
                            <div className="row">
                              <s-button
                                variant="primary"
                                href={"shopify:admin/orders/" + job.shippingOrder.id.split("/").at(-1)}
                                target="_blank"
                              >
                                Open merged order
                              </s-button>
                              <s-button variant="tertiary" disabled={busy} onClick={() => change("dispatch")}>
                                {retrying ? "Retry sync" : "Check fulfillment"}
                              </s-button>
                            </div>
                          </>
                        )}
                        {unshipped.length > 0 && job.alert && (
                          <s-button disabled={busy} onClick={() => change("dispatch")}>
                            {retrying ? "Retry sync" : "Recheck shipment"}
                          </s-button>
                        )}
                      </>
                    )}
                    {job.stage === "undoing" && (
                      <p>Waiting for Shopify to cancel the merged order before releasing the originals.</p>
                    )}
                    {packing && !unshipped.length && (
                      <>
                        {review && (
                          <div className="feature">
                            <span className="tile">
                              <s-icon type="return" />
                            </span>
                            <div className="fill">
                              <strong>
                                {money(review.refund)} on <Original order={review} />
                              </strong>
                              <p className="muted">
                                Check the payment timeline before issuing a refund. A pending payment can still settle.
                              </p>
                            </div>
                          </div>
                        )}
                        {review && takeOver && data.owner ? (
                          <>
                            <p>
                              Order Merge will stop trying this refund. This won’t move money or mark the refund as
                              paid. You’ll handle any outstanding amount in Shopify.
                            </p>
                            <Check
                              checked={checkedRefund}
                              change={setCheckedRefund}
                              label={
                                "I checked the payment timeline for " + review.name + " and will handle the refund."
                              }
                            />
                            <div className="row">
                              <s-button
                                variant="primary"
                                disabled={busy || !checkedRefund}
                                onClick={() =>
                                  run({
                                    action: "manageRefund",
                                    order: review.id,
                                    id: job.id,
                                    version: job.version,
                                    confirm: true
                                  })
                                }
                              >
                                Confirm handoff
                              </s-button>
                              <s-button
                                variant="tertiary"
                                onClick={() => {
                                  setTakeOver(false)
                                  setCheckedRefund(false)
                                }}
                              >
                                Cancel
                              </s-button>
                            </div>
                          </>
                        ) : (
                          <div className="row">
                            <s-button disabled={busy} onClick={() => change("settle")}>
                              {review ? "Recheck refund" : recheckLabel}
                            </s-button>
                            {review && data.owner && (
                              <s-button variant="tertiary" onClick={() => setTakeOver(true)}>
                                Handle in Shopify
                              </s-button>
                            )}
                          </div>
                        )}
                        {review && !data.owner && <p className="muted">Only the store owner can take over a refund.</p>}
                      </>
                    )}
                    {["repair", "reserving"].includes(job.stage) && (
                      <s-button disabled={busy || (job.busyUntil ?? 0) > data.now} onClick={() => change("retry")}>
                        Check holds and merged order
                      </s-button>
                    )}
                    {job.delivery !== "off" && <Pair label="Combined shipment email">{job.delivery}</Pair>}
                    {retryMergeEmail(job, data.now) && (
                      <s-button onClick={() => change("resend")}>Retry email</s-button>
                    )}
                    {job.delivery === "failed" && canPack && !retryMergeEmail(job, data.now) && (
                      <p className="muted">
                        The retry window has closed. Check delivery before contacting the customer.
                      </p>
                    )}
                    {job.stage !== "undone" && job.stage !== "dispatching" && !job.orders.some((r) => r.sent) && (
                      <>
                        {undo ? (
                          <>
                            <Check label="Packing has stopped and any label is void." checked={confirm} change={set} />
                            <s-button tone="critical" disabled={!confirm} onClick={() => change("undo")}>
                              Cancel merged order and release holds
                            </s-button>
                          </>
                        ) : (
                          <s-button variant="tertiary" onClick={() => cancel(true)}>
                            Undo merge
                          </s-button>
                        )}
                      </>
                    )}
                    {job.stage === "undone" && (
                      <p>
                        Open the original order above to cancel or ship it separately. Check any existing notes, tags
                        and notifications.
                      </p>
                    )}
                    {job.stage === "packing" && (
                      <p className="muted">
                        To cancel an order, stop packing, void any label and undo the merge first.
                      </p>
                    )}
                  </div>
                </Card>
              )}
              {job.orders.some((o) => o.sent) && (
                <>
                  <Card heading="Order actions">
                    <button
                      type="button"
                      className="setting"
                      aria-label="Find a return"
                      aria-expanded={returns}
                      onClick={() => find(!returns)}
                    >
                      <span className="tile">
                        <s-icon type="return" />
                      </span>
                      <span>
                        <strong>Find a return</strong>
                        <span className="muted">Return items on the original orders</span>
                      </span>
                      <s-icon type={returns ? "chevron-up" : "chevron-right"} />
                    </button>
                    {returns && (
                      <>
                        <p>
                          Match the item to the customer’s receipt. Refund and restock on the paid order only. Shopify
                          limits exchanges for some sales channels.
                        </p>
                        {!data.canReadReturns && (
                          <p className="muted">
                            Check quantities in Shopify or allow return lookup in Settings under Access and shutdown.
                          </p>
                        )}
                        {orders
                          .filter((o) => job.orders.some((row) => row.sent && row.id === o.id))
                          .map((o) => (
                            <div className="line" key={o.id}>
                              <div className="between">
                                <Original order={o} />
                                <span className="muted">{dayAt(o.created, data.zone)}</span>
                              </div>
                              {o.items.map((it) => (
                                <div className="stack-tight" key={it.id}>
                                  <strong>{it.title}</strong>
                                  <p className="muted">{[it.details, it.sku].filter(Boolean).join(" / ")}</p>
                                  <p>
                                    {it.returnable === undefined
                                      ? "Check remaining quantity in Shopify"
                                      : String(it.returnable) + " of " + it.quantity + " returnable"}
                                  </p>
                                  {it.variant &&
                                    orders.some(
                                      (other) =>
                                        other.id !== o.id && other.items.some((item) => item.variant === it.variant)
                                    ) && (
                                      <p className="muted">
                                        Also purchased on{" "}
                                        <OrderLinks
                                          orders={orders.filter(
                                            (other) =>
                                              other.id !== o.id &&
                                              other.items.some((item) => item.variant === it.variant)
                                          )}
                                        />
                                        . Use the receipt number to choose.
                                      </p>
                                    )}
                                </div>
                              ))}
                            </div>
                          ))}
                      </>
                    )}
                    <s-divider />
                    <div className="feature">
                      <span className="tile">
                        <s-icon type="order" />
                      </span>
                      <div>
                        <strong>Open in Shopify</strong>
                        <div>
                          <OrderLinks orders={orders} />
                        </div>
                      </div>
                    </div>
                  </Card>
                </>
              )}
            </>
          )}
          <s-section>
            <s-clickable
              inlineSize="100%"
              accessibilityLabel={internal ? "Hide internal details" : "Show internal details"}
              aria-expanded={internal}
              onClick={() => showInternal(!internal)}
            >
              <div className="between">
                <strong>Internal details</strong>
                <s-icon type={internal ? "chevron-up" : "chevron-down"} />
              </div>
            </s-clickable>
            {internal && (
              <div className="stack internal">
                <OrderLinks orders={orders} />
                <p>
                  Tags on original orders
                  <br />
                  {purchaseTags(s).join(", ")}
                </p>
                <p>
                  Tags on the merged order
                  <br />
                  {(job?.mergedTags ?? tagsForShipping(s, orders)).join(", ")}
                </p>
                {s.note && (
                  <p>
                    Append note
                    <br />
                    <OrderText orders={orders} text={resolve(s.note)} />
                  </p>
                )}
                {origin(s.copyNotes).map((o) => (
                  <p key={o.id}>
                    <OrderText orders={orders} text={o.note} />
                  </p>
                ))}
              </div>
            )}
          </s-section>
        </div>
      </div>
    </>
  )
}
