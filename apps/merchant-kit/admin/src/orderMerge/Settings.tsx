import type { ComponentChildren } from "preact"
import { useEffect, useState } from "preact/hooks"
import {
  alertsEnabled,
  defaults,
  validAlertEmail,
  formatMoney,
  ready,
  fields,
  isRefundPolicy,
  refundPlan,
  metadataOptions,
  validSettings,
  retryMergeEmail,
  type MergeDelivery,
  type Clause,
  type Settings,
  type Workspace
} from "../../../shared/orderMerge"
import type { AdminApi } from "../adminApi"
import { EmailCard } from "../emails/EmailCard"
import { isMoneyCurrency } from "../money"
import { SaveBar } from "../SaveBar"
import { workerJson } from "../workerApi"
import { TagFields, TagInput, TagPreview } from "./TagFields"
import { Card, CheckLine, Choice, Pair, Original, OrderLinks, download } from "./ui"

function warehouseOptions(data: Workspace, settings: Settings) {
  const options = data.locations ?? data.orders.map((o) => ({ id: o.location, name: o.locationName }))
  const labels = Object.fromEntries(options.filter((o) => o.id).map((o) => [o.id, o.name]))
  const locations = Object.keys(labels)
  const location = locations.includes(settings.verificationLocation) ? settings.verificationLocation : ""
  return { locations, location, labels }
}

function RequiredChecks() {
  return (
    <Card heading="Always required">
      {[
        "Same account and recipient",
        "Same address, including unit",
        "Paid and fully unfulfilled",
        "Domestic parcel shipping only",
        "Same service, currency and location",
        "No label, hold or warehouse work"
      ].map((label) => (
        <div className="checkline" key={label}>
          <s-icon type="lock" color="subdued" />
          {label}
        </div>
      ))}
      <s-divider />
      <p className="muted">These checks apply to manual and bulk merges too.</p>
    </Card>
  )
}

export function SetupChecklist({ data, edit }: { data: Workspace; edit: (page: string) => void }) {
  const access = !data.missing.length
  const s = data.settings
  const { location, locations, labels } = warehouseOptions(data, s)
  let locationTitle = "Confirm the fulfillment location"
  let locationDetail = locations.length
    ? "Choose the warehouse to check."
    : "Check that a Shopify location can fulfill online orders."
  if (location) {
    locationTitle = "Location selected"
    locationDetail = labels[location] ?? location
  }
  const steps = [
    {
      title: access ? "Order access granted" : "Connect your orders",
      detail: access ? "Read orders and manage fulfillment holds." : "Allow access to orders, customers and locations.",
      done: access,
      action: "Check access",
      page: "Access"
    },
    {
      title: locationTitle,
      detail: locationDetail,
      done: Boolean(location),
      action: "Choose location",
      page: "Setup"
    },
    {
      title: "Verify the shipping workflow",
      detail: "Check holds, combined labels and other merge apps.",
      done: Boolean(location && s.verificationReference.trim()) && s.warehouse && s.shipping && s.otherApps,
      action: "Check setup",
      page: "Verify"
    },
    {
      title: "Check reporting and returns",
      detail: "Keep sales, refunds and restocks on the original orders.",
      done: s.integrations,
      action: "Review",
      page: "Reporting"
    }
  ]
  return (
    <div className="split">
      <Card>
        <div className="between">
          <h2>Set up Order Merge</h2>
          <s-badge>
            {steps.filter((step) => step.done).length} of {steps.length}
          </s-badge>
        </div>
        <p className="muted">
          {data.owner
            ? "Review matches for free. Orders stay unchanged until you confirm a merge."
            : "The store owner completes setup. You can review matches once order access is granted."}
        </p>
        <ol className="setup-steps">
          {steps.map((step) => (
            <li key={step.page} className="feature">
              <s-icon type={step.done ? "check-circle" : "circle"} tone={step.done ? "success" : "neutral"} />
              <div className="fill">
                <s-text accessibilityVisibility="exclusive">{step.done ? "Complete. " : "To do. "}</s-text>
                <strong>{step.title}</strong>
                <p className="muted">{step.detail}</p>
              </div>
              {!step.done &&
                (step.page === "Access" || (access && (step.page !== "Setup" || locations.length > 0))) && (
                  <s-button onClick={() => edit(step.page)} accessibilityLabel={step.action + " — " + step.title}>
                    {step.action}
                  </s-button>
                )}
            </li>
          ))}
        </ol>
      </Card>
      <RequiredChecks />
    </div>
  )
}
export function Setup({ data, api }: { data: Workspace; api: AdminApi }) {
  const [message, set] = useState("")
  async function access(scopes: string[]) {
    try {
      await api.scopes?.request(scopes)
      set("Refresh after Shopify grants access.")
    } catch {
      set("Ask the store owner to approve access in Shopify.")
    }
  }
  return (
    <Card>
      <div className="between">
        <h2>Shopify access</h2>
        <s-badge tone={data.missing.length ? "warning" : "success"}>
          {data.missing.length ? "Action required" : "Granted"}
        </s-badge>
      </div>
      {data.missing.length > 0 && (
        <div className="feature access-row">
          <span className="tile">
            <s-icon type="lock" />
          </span>
          <div className="fill">
            <strong>Order permissions</strong>
            <p className="muted">Allow access to orders, customers and locations.</p>
            <p className="muted">Missing permissions</p>
            <div className="tag-list">
              {data.missing.map((scope) => (
                <span key={scope} className="tag-label">
                  {scope.replaceAll("_", " ")}
                </span>
              ))}
            </div>
          </div>
          <s-button disabled={!api.scopes} onClick={() => void access(data.missing)}>
            Request access
          </s-button>
        </div>
      )}
      <div className="feature access-row">
        <span className="tile">
          <s-icon type="calendar" />
        </span>
        <div className="fill">
          <strong>Order history</strong>
          <p className="muted">{data.all ? "All available orders" : "Last 60 days. Older orders need approval."}</p>
        </div>
        {!data.all && (
          <s-button disabled={!api.scopes} onClick={() => void access(["read_all_orders"])}>
            Request access
          </s-button>
        )}
      </div>
      <div className="feature access-row">
        <span className="tile">
          <s-icon type="return" />
        </span>
        <div className="fill">
          <strong>Return quantities</strong>
          <p className="muted">
            {data.canReadReturns
              ? "You can see how many items are still returnable on each purchase."
              : "Optional. Show the remaining quantity for each item without leaving Order Merge."}
          </p>
        </div>
        {!data.canReadReturns && (
          <s-button disabled={!api.scopes} onClick={() => void access(["read_returns"])}>
            Allow return lookup
          </s-button>
        )}
      </div>
      {message && <output>{message}</output>}
    </Card>
  )
}
function comparisons(field: string): Clause["operator"][] {
  if (field === "age") {
    return ["at most", "less than"]
  }
  if (field === "date") {
    return ["is", "before", "after"]
  }
  return ["is", "is not", "contains", "excludes"]
}
const newClause: Clause = { field: "tag", operator: "is", value: "", scope: "every" }
const exampleCharges = [
  { id: "first", created: 1, shipping: 800 },
  { id: "second", created: 2, shipping: 500 }
] as const
const exampleLabel = 900
const refundNames = {
  keep: "Keep all shipping charges",
  highest: "Refund duplicate shipping",
  label: "Refund based on actual shipping cost"
}

function refundExample(settings: Settings, currency: string) {
  const money = (cents: number) => formatMoney(cents, currency)
  const total = exampleCharges.reduce((sum, o) => sum + o.shipping, 0)
  const amount = refundPlan(exampleCharges, settings, exampleLabel).reduce((sum, n) => sum + n, 0)
  const byLabel = settings.refund === "label"
  let message: string
  if (settings.refund === "keep") {
    message = "You keep both shipping charges."
  } else if (!amount) {
    message = "No refund is due. The customer won’t pay extra."
  } else if (amount > settings.autoCap) {
    message = byLabel
      ? "The store owner must approve this refund after fulfillment."
      : "Review this merge before refunding shipping."
  } else {
    message = "This refund is within the automatic limit."
  }
  return (
    <Card heading="Example refund">
      <p className="muted">Two orders ship in one parcel.</p>
      <Pair label="First order">{money(exampleCharges[0].shipping)}</Pair>
      <Pair label="Second order">{money(exampleCharges[1].shipping)}</Pair>
      <s-divider />
      <Pair label="Shipping paid">{money(total)}</Pair>
      {settings.refund === "highest" && <Pair label="Highest charge">{money(total - amount)}</Pair>}
      {byLabel && <Pair label="Example label cost">{money(exampleLabel)}</Pair>}
      {byLabel && settings.handlingFee > 0 && <Pair label="Handling fee">{money(settings.handlingFee)}</Pair>}
      <div className="total">
        <Pair label="Customer refund">
          <output aria-label="Example customer refund">{money(amount)}</output>
        </Pair>
      </div>
      <p className="muted">{message}</p>
    </Card>
  )
}
export function SettingsView({
  api,
  data,
  save,
  busy,
  initialPage = "Overview",
  timing
}: {
  api: AdminApi
  data: Workspace
  save: (s: Settings) => void
  busy: boolean
  initialPage?: string
  timing?: { mode: ComponentChildren; preview: () => void; edit: () => void }
}) {
  const [s, set] = useState(data.settings)
  const [restore, confirmReset] = useState(false)
  const [prior, remember] = useState<Settings>()
  const discard = () => {
    remember(undefined)
    confirmReset(false)
    set(data.settings)
  }
  const unresolved = data.shipments.filter((j) => j.stage !== "undone" && (j.stage !== "shipped" || j.alert))
  const [page, select] = useState(initialPage)
  const [attempts, display] = useState<MergeDelivery[]>()
  const [failed, setFailed] = useState(false)
  const [reload, refresh] = useState(0)
  const [showTests, toggleTests] = useState(false)
  const audience = data.owner && showTests ? "Test" : "Customer"
  const kind = page === "Staff alerts" ? "Staff" : audience
  const estimate = s.labelCost ?? data.shippingSample?.average
  const sampleText = data.shippingSample
    ? "Based on shipping charges paid by customers."
    : "Enter a cost to see a monetary estimate."
  const deliveryPage = !timing && (page === "Email" || (page === "Staff alerts" && data.owner))
  useEffect(() => {
    if (!deliveryPage) {
      return
    }
    const controller = new AbortController()
    display(undefined)
    setFailed(false)
    workerJson<MergeDelivery[]>(api, "/api/order-merge?view=delivery&kind=" + kind, { signal: controller.signal })
      .then((rows) => {
        if (!controller.signal.aborted) {
          display(rows)
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setFailed(true)
        }
      })
    return () => controller.abort()
  }, [api, deliveryPage, kind, reload])
  const noSample =
    data.shippingSample === undefined
      ? "Checking recent orders…"
      : "No average available. Enter a label cost to see estimated savings."
  const patch = (v: Partial<Settings>) => set({ ...s, ...v })
  const saveText = "You have unsaved changes."
  const dirty = JSON.stringify(s) !== JSON.stringify(data.settings)
  const senderNeeded =
    data.owner &&
    !data.senderVerified &&
    ((alertsEnabled(s.staff) && JSON.stringify(s.staff) !== JSON.stringify(data.settings.staff)) ||
      (s.sendRefund && !data.settings.sendRefund))
  const valid = validSettings(s) && !senderNeeded
  const alertStatus = alertsEnabled(s.staff) ? "Alerts on" : "Alerts off"
  let saveMessage = saveText
  if (!validAlertEmail(s.staff)) {
    saveMessage = "Check the operations email in Staff alerts."
  } else if (senderNeeded) {
    saveMessage = "Verify your sending domain before saving."
  } else if (!valid) {
    saveMessage = "Complete every rule and check the values before saving."
  }
  const alertRows = [
    ["failures", "Failures and stuck holds", "Send as soon as a problem is detected."],
    ["successes", "Successful merges", "Send one email per merge."],
    ["weekly", "Weekly summary", "Mondays at 9 am in your store’s time zone."]
  ] as const
  const number = (k: "minutes" | "hour" | "day", label: string) => (
    <s-number-field
      label={label}
      min={0}
      step={1}
      value={String(s[k])}
      onChange={(e) => patch({ [k]: Number(e.currentTarget.value) })}
    />
  )
  const money = (k: "autoCap" | "handlingFee" | "labelCost", label: string) => {
    const cents = s[k]
    return (
      <s-money-field
        label={label}
        currencyCode={isMoneyCurrency(data.currency) ? data.currency : "auto"}
        min={0}
        max={k === "labelCost" ? 1000 : undefined}
        disabled={!data.owner}
        value={cents === null ? "" : String(cents / 100)}
        onInput={(e) => {
          const value = e.currentTarget.value
          patch({ [k]: k === "labelCost" && value === "" ? null : Math.round(Number(value) * 100) })
        }}
      />
    )
  }
  const scheduled = s.timing === "daily" || s.timing === "weekly" || s.timing === "monthly"
  const { locations, location, labels } = warehouseOptions(data, s)
  const verify = !timing && page === "Verify"
  const reporting = [
    "integrations",
    "Reporting checked",
    "Exclude shipping orders from sales and process returns on the paid orders."
  ] as const
  const checks = [
    ["warehouse", "Holds respected", "Held orders stay out of the warehouse queue."],
    ["shipping", "Combined label supported", "You can buy and void a label on the merged test order."],
    ["otherApps", "Other merge apps paused", "Only Order Merge merges these orders."],
    reporting
  ] as const
  const checked = checks.filter(([key]) => s[key]).length + Number(!data.missing.length)
  const verification = ([key, title, detail]: (typeof checks)[number]) => (
    <div key={key} className="feature">
      <span className="tile">
        <s-icon type={s[key] ? "check-circle" : "alert-circle"} tone={s[key] ? "success" : "warning"} />
      </span>
      <div className="fill">
        <strong>{title}</strong>
        <p className="muted">{detail}</p>
      </div>
      <s-checkbox
        disabled={!data.owner || !location}
        label={title}
        labelAccessibilityVisibility="exclusive"
        checked={s[key]}
        onChange={(e) => patch({ [key]: e.currentTarget.checked })}
      />
    </div>
  )
  const sourceLabels = { all: "All purchases", oldest: "Oldest purchase", newest: "Newest purchase", none: "None" }
  const supportedRefund = isRefundPolicy(s.refund)
  const overview = page === "Overview" && !timing
  const groups = [
    {
      title: "Orders",
      items: [
        [
          "Matching",
          "search",
          "Matching and search",
          s.age ? "Maximum age of " + s.age + " hours" : "All accessible open orders"
        ],
        ["Rules", "filter", "Order filters", s.rules.length + " rule groups" + (s.exclude ? ", with exclusions" : "")],
        ["Shipping", "package", "Shipping refunds", supportedRefund ? refundNames[s.refund] : "Choose a refund policy"],
        ["Tags and notes", "note", "Tags and notes", "Original and merged orders"]
      ]
    },
    {
      title: "Operations",
      items: [
        ["Email", "email", "Customer emails", s.send ? "Merge confirmation on" : "Merge confirmation off"],
        ["Staff alerts", "notification", "Staff alerts", data.owner ? alertStatus : "Managed by the store owner"],
        [
          "Setup",
          "location",
          "Warehouse and integrations",
          s.warehouse && s.shipping ? "Warehouse and shipping confirmed" : "Check packing and label support"
        ],
        ["Reporting", "chart-vertical", "History and reporting", "Estimated savings, refunds and returns"],
        ["Access", "lock", "Access and shutdown", "Permissions and open holds"]
      ]
    }
  ] as const
  return (
    <div className="stack">
      <SaveBar
        api={api}
        id="order-merge-settings"
        dirty={dirty}
        saving={busy}
        disabled={!valid || !data.owner}
        onSave={() => save(s)}
        onDiscard={discard}
      />
      {!supportedRefund && (
        <s-banner tone="warning">
          Choose a new policy in Shipping refunds and save before merging more orders. Existing shipments keep their
          approved amounts.
        </s-banner>
      )}
      {overview && (
        <>
          <s-banner tone="info" heading="One policy for all merges">
            Manual, bulk and automatic merges use these settings. Existing shipments keep their approved values.
          </s-banner>
          <div className="duo">
            {groups.map((group) => (
              <Card heading={group.title} key={group.title}>
                <div>
                  {group.items.map(([key, icon, title, hint]) => (
                    <button type="button" className="setting" aria-label={title} key={key} onClick={() => select(key)}>
                      <span className="tile">
                        <s-icon type={icon} />
                      </span>
                      <span>
                        <strong>{title}</strong>
                        <span className="muted">{hint}</span>
                      </span>
                      <s-icon type="chevron-right" />
                    </button>
                  ))}
                </div>
              </Card>
            ))}
          </div>
          <div className="between">
            <div className="row">
              <span className="tile">
                <s-icon type="check-circle" />
              </span>
              <div>
                <strong>Order Merge is free</strong>
                <p className="muted">No monthly fee or per-merge charge.</p>
              </div>
            </div>
            {prior ? (
              <s-button
                onClick={() => {
                  set(prior)
                  remember(undefined)
                }}
              >
                Undo reset
              </s-button>
            ) : (
              <s-button disabled={!data.owner || restore} onClick={() => confirmReset(true)}>
                Restore defaults
              </s-button>
            )}
          </div>
          {restore && (
            <s-banner tone="warning" heading="Restore all Order Merge settings?">
              This replaces your draft, clears warehouse verification and turns off staff alerts. Existing shipments
              keep their settings. Review the defaults before saving.
              <s-button slot="secondary-actions" onClick={() => confirmReset(false)}>
                Cancel
              </s-button>
              <s-button
                slot="secondary-actions"
                tone="critical"
                onClick={() => {
                  remember(s)
                  set(defaults)
                  confirmReset(false)
                }}
              >
                Reset draft
              </s-button>
            </s-banner>
          )}
        </>
      )}
      {!overview && !timing && (
        <div className="row">
          <s-button
            icon="arrow-left"
            variant="tertiary"
            accessibilityLabel={verify ? "Back to warehouse" : "Back to settings"}
            onClick={() => select(verify ? "Setup" : "Overview")}
          />
          <h2 className="view-title">
            {verify
              ? "Verify " + (labels[location] || "warehouse")
              : groups.flatMap((g) => [...g.items]).find(([key]) => key === page)?.[2]}
          </h2>
        </div>
      )}
      {!data.owner && <s-banner tone="info">The store owner manages these settings.</s-banner>}
      {!overview && (
        <div className="split">
          <div className="stack">
            {timing && (
              <>
                {timing.mode}
                <Card heading="When orders qualify">
                  <div className="stack">
                    <s-choice-list
                      label="When orders qualify"
                      labelAccessibilityVisibility="exclusive"
                      name="merge-start"
                      values={[scheduled ? "schedule" : s.timing]}
                      onChange={(e) => {
                        const v = e.currentTarget.values[0]
                        patch({ timing: v === "delay" || v === "immediate" ? v : "daily", day: 1 })
                      }}
                    >
                      <s-choice value="immediate">
                        As soon as orders qualify
                        <s-text slot="details">Check payment and routing before merging. No delay.</s-text>
                      </s-choice>
                      <s-choice value="delay">
                        Wait a fixed time
                        <s-text slot="details">
                          Start with the first eligible order. Later orders keep the same deadline.
                        </s-text>
                      </s-choice>
                      <s-choice value="schedule">
                        Use a schedule<s-text slot="details">Run daily, weekly or monthly in store time.</s-text>
                      </s-choice>
                    </s-choice-list>
                    {s.timing === "delay" && (
                      <>
                        {number("minutes", "Minutes from the first eligible order (1–720)")}
                        <p>Orders stay on the fulfillment list while they wait.</p>
                      </>
                    )}
                    {scheduled && (
                      <>
                        {" "}
                        <Choice
                          label="Frequency"
                          items={["daily", "weekly", "monthly"] as const}
                          value={s.timing}
                          change={(v) => patch({ timing: v, day: 1 })}
                          labels={{ daily: "Daily", weekly: "Weekly", monthly: "Monthly" }}
                        />
                        <div className="duo">
                          {number("hour", "Start hour (0–23) in " + data.zone)}
                          {s.timing === "weekly" && number("day", "Weekday (Monday 1 to Sunday 7)")}
                          {s.timing === "monthly" && number("day", "Day of month (1–31)")}
                        </div>
                        <p>Skip dates that don’t occur and run only once during repeated hours.</p>
                      </>
                    )}
                  </div>
                </Card>
                <div className="between">
                  <span className="muted">
                    {dirty
                      ? "Save changes before previewing."
                      : "Test your settings on past orders without changing them."}
                  </span>
                  <s-button
                    variant="primary"
                    disabled={dirty || busy || !data.owner || !!data.missing.length}
                    onClick={timing.preview}
                  >
                    Preview results
                  </s-button>
                </div>
              </>
            )}
            {!timing && page === "Setup" && (
              <>
                <Card>
                  <div className="between">
                    <h2>Fulfillment location</h2>
                    <s-badge tone={location && ready(s) && checked === 5 ? "success" : "warning"}>
                      {location && ready(s) && checked === 5 ? "Checks complete" : "Check setup"}
                    </s-badge>
                  </div>
                  {locations.length ? (
                    <Choice
                      label="Warehouse for verification"
                      items={location ? locations : ["", ...locations]}
                      labels={{ ...labels, "": "Choose a location" }}
                      value={location}
                      change={(v) =>
                        patch({
                          verificationLocation: v,
                          verificationReference: "",
                          otherApps: false,
                          warehouse: false,
                          shipping: false,
                          integrations: false
                        })
                      }
                    />
                  ) : (
                    <p>Check that a Shopify location can fulfill online orders.</p>
                  )}
                  <p className="muted">
                    Only orders assigned to this warehouse can merge. Changing it clears your checks.
                  </p>
                  <s-divider />
                  <div className="feature">
                    <span className="tile">
                      <s-icon type="package" />
                    </span>
                    <div className="fill">
                      <strong>Packing and labels</strong>
                      <p className="muted">{checked} of 5 checks complete</p>
                    </div>
                    <s-button onClick={() => select("Verify")}>Run checks</s-button>
                  </div>
                </Card>
                <Card heading="External fulfillment">
                  <Pair label="Exclude from picking">
                    <span className="tag-label">merged</span>
                  </Pair>
                  <Pair label="Pack and ship">
                    <span className="tag-label">merged-order</span>
                  </Pair>
                  <s-divider />
                  <div className="feature">
                    <span className="tile">
                      <s-icon type="delivery" />
                    </span>
                    <div>
                      <strong>Warehouse and shipping tools</strong>
                      <p className="muted">
                        Pick only the merged test order. Check that your warehouse ignores held purchases and reads the
                        merged order’s items.
                      </p>
                    </div>
                  </div>
                </Card>
              </>
            )}
            {verify && (
              <>
                <Card>
                  <div className="between">
                    <h2>Shipping workflow</h2>
                    <s-badge>{checked} of 5</s-badge>
                  </div>
                  <div className="meter">
                    <div style={{ background: "#008060", width: checked * 20 + "%" }} />
                  </div>
                  {!data.missing.length ? (
                    <CheckLine title="Shopify access granted" detail="Order and fulfillment access is available." />
                  ) : (
                    <Setup data={data} api={api} />
                  )}
                  {checks.map(verification)}
                </Card>
                {(!location || !ready(s) || checked < 5) && (
                  <s-banner tone="warning" heading="Merge creation blocked">
                    Choose a warehouse, complete each check and enter your test reference.
                  </s-banner>
                )}
              </>
            )}
            {!timing && page === "Reporting" && (
              <>
                <Card heading="Reporting and returns">
                  <p>
                    Check that connected apps exclude the merged test order from sales and payments. Refund and restock
                    each item on the original order.
                  </p>
                  {verification(reporting)}
                  <Choice
                    label="Show notes in shipment details from"
                    items={metadataOptions}
                    labels={sourceLabels}
                    value={s.copyNotes}
                    change={(copyNotes) => patch({ copyNotes })}
                  />
                </Card>
                <Card heading="Estimated savings">
                  <p>
                    We multiply parcels avoided by the average shipping charge from up to 200 recent orders. The average
                    updates when orders refresh and never determines refunds.
                  </p>
                  <div className="feature">
                    <span className="tile">
                      <s-icon type="package" />
                    </span>
                    <div className="fill">
                      <strong>
                        {data.shippingSample
                          ? formatMoney(data.shippingSample.average, data.currency) + " per parcel"
                          : "Average shipping charge"}
                      </strong>
                      <p className="muted">
                        {data.shippingSample
                          ? "Based on what customers paid for shipping on " +
                            data.shippingSample.count +
                            " recent unmerged " +
                            (data.shippingSample.count === 1 ? "order." : "orders.")
                          : noSample}
                      </p>
                    </div>
                    {s.labelCost !== null && data.shippingSample && (
                      <s-button disabled={!data.owner} onClick={() => patch({ labelCost: null })}>
                        Use average
                      </s-button>
                    )}
                  </div>
                  {money("labelCost", "Your average label cost (optional)")}
                  <p className="muted">
                    Leave blank to use the rolling average. Enter a fixed cost to override it for savings estimates.
                  </p>
                  <s-divider />
                  <Pair label="Estimate per parcel">
                    {estimate === undefined ? "Parcel count only" : formatMoney(estimate, data.currency)}
                  </Pair>
                  <p className="muted">
                    {s.labelCost !== null ? "Based on your label cost." : sampleText} Use History to filter by date and
                    export results.
                  </p>
                </Card>
              </>
            )}
            {!timing && page === "Access" && (
              <>
                <Setup data={data} api={api} />
                <Card heading="Before disconnecting">
                  <p>Pause automation and finish or undo all open shipments in History before uninstalling.</p>
                  <div className="between">
                    <strong>
                      {unresolved.length === 1 && "1 shipment to check"}
                      {unresolved.length > 1 && unresolved.length + " shipments to check"}
                      {!unresolved.length && "No unresolved shipments"}
                    </strong>
                    {!!unresolved.length && (
                      <s-button
                        variant="tertiary"
                        icon="download"
                        accessibilityLabel="Export orders to check"
                        onClick={() =>
                          download("shipment-recovery", [
                            ["Group", "Shipping order", "Original", "Hold", "Tracking", "Status"],
                            ...unresolved.flatMap((j) =>
                              j.orders.map((o) => [
                                j.id,
                                j.shippingOrder?.name ?? "",
                                o.name,
                                o.hold ?? "",
                                o.sent ?? o.pendingTracking ?? "",
                                (o.sent && "Synced") || (o.pendingTracking && "Unconfirmed") || "Check hold"
                              ])
                            )
                          ])
                        }
                      />
                    )}
                  </div>
                  {unresolved.map((j) => (
                    <div key={j.id} className="stack">
                      <s-divider />
                      <div>{j.shippingOrder ? <Original order={j.shippingOrder} /> : "Shipping order unconfirmed"}</div>
                      {j.orders.some((o) => !o.sent) && (
                        <p>
                          Check holds and tracking on <OrderLinks orders={j.orders.filter((o) => !o.sent)} />.
                        </p>
                      )}
                      {j.orders.some((o) => o.sent) && (
                        <p>
                          Verify synced tracking on <OrderLinks orders={j.orders.filter((o) => o.sent)} />.
                        </p>
                      )}
                    </div>
                  ))}
                  {data.missing.length > 0 && !!unresolved.length && (
                    <p>Restore access and refresh before retrying. These are the last recorded details.</p>
                  )}
                  {data.active > 0 && <p>Automation is still on. Pause it under Automation before disconnecting.</p>}
                </Card>
              </>
            )}
            {!timing && page === "Matching" && (
              <>
                <Card heading="Order age (optional)">
                  <div className="duo">
                    <s-number-field
                      label="Maximum age at merge"
                      min={0}
                      step={1}
                      value={s.age ? String(s.age / (s.ageUnit === "days" ? 24 : 1)) : ""}
                      onChange={(e) => patch({ age: Number(e.currentTarget.value) * (s.ageUnit === "days" ? 24 : 1) })}
                    />
                    <Choice
                      label="Unit"
                      value={s.ageUnit}
                      items={["hours", "days"] as const}
                      labels={{ hours: "Hours", days: "Days" }}
                      change={(ageUnit) =>
                        patch({
                          ageUnit,
                          age: (s.age / (s.ageUnit === "days" ? 24 : 1)) * (ageUnit === "days" ? 24 : 1)
                        })
                      }
                    />
                  </div>
                  <p className="muted">
                    Leave blank to include all accessible open orders. The oldest purchase sets the limit.
                  </p>
                </Card>
                <Card heading="Find related orders by">
                  <s-checkbox
                    label="Customer account and address"
                    details="Required for all merges."
                    disabled
                    checked
                  />
                  <s-checkbox
                    label="Customer name or email"
                    details="Show related purchases during manual review."
                    checked={s.matchPeople}
                    onChange={(e) => patch({ matchPeople: e.currentTarget.checked })}
                  />
                  <s-checkbox
                    label="Tag prefix"
                    details="Find orders that share a tag starting with this prefix."
                    checked={s.matchTags}
                    onChange={(e) => patch({ matchTags: e.currentTarget.checked })}
                  />
                  <s-text-field
                    label="Prefix"
                    placeholder="team-"
                    disabled={!s.matchTags}
                    value={s.prefix}
                    onInput={(e) => patch({ prefix: e.currentTarget.value })}
                  />
                  <s-divider />
                  <Choice
                    label="Address comparison in search"
                    items={["exact", "standard"] as const}
                    value={s.addressComparison}
                    labels={{ exact: "Exact", standard: "Standard" }}
                    change={(addressComparison) => patch({ addressComparison })}
                  />
                  <p className="muted">
                    Standard recognizes common street abbreviations. Both options preserve unit numbers.
                  </p>
                </Card>
              </>
            )}
            {!timing && page === "Rules" && (
              <Card heading="Order filters">
                <div className="stack">
                  <TagInput
                    label="Excluded order tags"
                    filter
                    value={s.exclude}
                    hint="Press Enter or comma after each tag. An excluded tag blocks the merge."
                    change={(exclude) => patch({ exclude })}
                  />
                  <p>Every rule group must pass.</p>
                  {s.rules.map((group, i) => {
                    const replace = (g: typeof group) => patch({ rules: s.rules.map((r, j) => (i === j ? g : r)) })
                    return (
                      <Card key={i} heading={"Group " + (i + 1)}>
                        <div className="stack">
                          <Choice
                            label="Conditions to meet"
                            labels={{ all: "All conditions", any: "At least one condition" }}
                            items={["all", "any"]}
                            value={group.match}
                            change={(match) => replace({ ...group, match })}
                          />
                          {group.conditions.map((condition, j) => {
                            const edit = (v: Partial<Clause>) =>
                              replace({
                                ...group,
                                conditions: group.conditions.map((c, k) => (j === k ? { ...c, ...v } : c))
                              })
                            return (
                              <div className="stack line" key={j}>
                                <div className="condition-fields">
                                  <Choice
                                    label="Field"
                                    items={fields}
                                    labels={{
                                      customerTag: "Customer tag",
                                      sku: "SKU",
                                      date: "Date placed",
                                      age: "Age in minutes",
                                      tag: "Order tag",
                                      product: "Product ID",
                                      country: "Country code",
                                      location: "Location",
                                      service: "Shipping method"
                                    }}
                                    value={condition.field}
                                    change={(field) =>
                                      edit({ field, value: "", operator: field === "age" ? "at most" : "is" })
                                    }
                                  />
                                  <Choice
                                    label="Comparison"
                                    items={comparisons(condition.field)}
                                    value={condition.operator}
                                    change={(operator) => edit({ operator })}
                                  />
                                  <s-text-field
                                    label={condition.field === "date" ? "Date (YYYY-MM-DD)" : "Value"}
                                    value={condition.value}
                                    onInput={(e) => edit({ value: e.currentTarget.value })}
                                  />
                                  <Choice
                                    label="Applies to"
                                    items={["every", "any"]}
                                    value={condition.scope}
                                    change={(scope) => edit({ scope })}
                                    labels={{ every: "Every order", any: "At least one order" }}
                                  />
                                  <s-button
                                    accessibilityLabel={"Remove condition " + (j + 1) + " from group " + (i + 1)}
                                    variant="tertiary"
                                    icon="delete"
                                    onClick={() =>
                                      replace({ ...group, conditions: group.conditions.filter((_, k) => j !== k) })
                                    }
                                  />
                                </div>
                                {condition.field === "product" && api.pickOrderProducts && (
                                  <s-button
                                    onClick={async () => {
                                      const products = await api.pickOrderProducts?.(
                                        condition.value
                                          .split(",")
                                          .map((x) => x.trim())
                                          .filter((x) => /^gid:\/\/shopify\/Product\/\d+$/.test(x))
                                      )
                                      if (products) {
                                        edit({ value: products.join(", ") })
                                      }
                                    }}
                                  >
                                    Select products
                                  </s-button>
                                )}
                              </div>
                            )
                          })}
                          <div className="between">
                            <s-button
                              onClick={() => replace({ ...group, conditions: [...group.conditions, newClause] })}
                            >
                              Add condition
                            </s-button>
                            <s-button
                              variant="tertiary"
                              tone="critical"
                              onClick={() => patch({ rules: s.rules.filter((_, k) => i !== k) })}
                            >
                              Delete group
                            </s-button>
                          </div>
                        </div>
                      </Card>
                    )
                  })}
                  <s-button onClick={() => patch({ rules: [...s.rules, { match: "all", conditions: [newClause] }] })}>
                    Add rule group
                  </s-button>
                </div>
              </Card>
            )}
            {!timing && page === "Shipping" && (
              <Card heading="Refund policy">
                <s-choice-list
                  label="Refund policy"
                  name="shipping-refund"
                  labelAccessibilityVisibility="exclusive"
                  values={supportedRefund ? [s.refund] : []}
                  disabled={!data.owner}
                  onChange={(e) => {
                    const refund = e.currentTarget.values[0]
                    if (isRefundPolicy(refund)) {
                      patch({ refund })
                    }
                  }}
                >
                  <s-choice value="keep">
                    {refundNames.keep}
                    <s-text slot="details">Combine the orders without issuing a shipping refund.</s-text>
                  </s-choice>
                  <s-choice value="highest">
                    {refundNames.highest}
                    <s-text slot="details">
                      Keep the highest shipping charge and refund the others after fulfillment.
                    </s-text>
                  </s-choice>
                  <s-choice value="label">
                    {refundNames.label}
                    <s-text slot="details">
                      After fulfillment, refund the shipping paid minus Shopify Shipping label costs and one optional
                      handling fee.
                    </s-text>
                  </s-choice>
                </s-choice-list>
                {supportedRefund && s.refund !== "keep" && (
                  <>
                    <s-divider />
                    {s.refund === "label" && money("handlingFee", "Handling fee per shipment")}
                    {money("autoCap", "Automatic refund limit per shipment")}
                    <p className="muted">
                      {s.refund === "label"
                        ? "Set the limit to 0 to require owner approval for every refund."
                        : "Merges above the refund limit need review. Set it to 0 to review every merge that includes a refund."}
                    </p>
                    {s.refund === "label" && (
                      <p className="muted">
                        We check the order timeline first. Shopify’s report can take up to 24 hours. You’ll review
                        refunds if we can’t match every tracking number.
                      </p>
                    )}
                    <p className="muted">
                      Refunds go to the original payments. Split payments and partial shipping tax refunds need review.
                    </p>
                  </>
                )}
              </Card>
            )}
            {!timing && page === "Tags and notes" && <TagFields settings={s} patch={patch} />}
            {!timing && page === "Staff alerts" && (
              <Card heading="Recipients">
                <s-email-field
                  label="Operations email"
                  value={s.staff.email}
                  required={alertsEnabled(s.staff)}
                  disabled={!data.owner}
                  error={!validAlertEmail(s.staff) ? "Enter one email address for your team." : undefined}
                  onInput={(e) => patch({ staff: { ...s.staff, email: e.currentTarget.value.trim() } })}
                />
                <s-divider />
                {alertRows.map(([key, title, detail]) => (
                  <div className="feature" key={key}>
                    <div className="fill">
                      <strong>{title}</strong>
                      <p className="muted">{detail}</p>
                    </div>
                    <s-switch
                      label={title}
                      labelAccessibilityVisibility="exclusive"
                      checked={s.staff[key]}
                      disabled={!data.owner}
                      onChange={(e) => patch({ staff: { ...s.staff, [key]: e.currentTarget.checked } })}
                    />
                  </div>
                ))}
              </Card>
            )}
            {!timing && page === "Email" && (
              <>
                <EmailCard api={api} t={api.i18n.translate} kind="order-merge">
                  <div className="feature">
                    <span className="tile">
                      <s-icon type="email" />
                    </span>
                    <div className="fill">
                      <strong>Merge confirmation</strong>
                      <p className="muted">Send one email when the merged order is ready.</p>
                    </div>
                    <s-switch
                      label="Merge confirmation"
                      labelAccessibilityVisibility="exclusive"
                      checked={s.send}
                      onChange={(e) => patch({ send: e.currentTarget.checked })}
                    />
                  </div>
                </EmailCard>
                <Card heading="Other notifications">
                  <div className="feature">
                    <span className="tile">
                      <s-icon type="delivery" />
                    </span>
                    <div className="fill">
                      <strong>Shipping confirmation</strong>
                      <p className="muted">Shopify sends one update per tracking number.</p>
                    </div>
                    <s-switch
                      label="Shipping confirmation"
                      labelAccessibilityVisibility="exclusive"
                      checked={s.notify}
                      onChange={(e) => patch({ notify: e.currentTarget.checked })}
                    />
                  </div>
                  <s-divider />
                  <div className="feature">
                    <span className="tile">
                      <s-icon type="order" />
                    </span>
                    <div className="fill">
                      <strong>Refund receipt</strong>
                      <p className="muted">
                        Send an itemized receipt once Shopify confirms the shipping refund. Your payment provider may
                        also send a receipt.
                      </p>
                    </div>
                    <s-switch
                      label="Refund receipt"
                      labelAccessibilityVisibility="exclusive"
                      checked={s.sendRefund}
                      onChange={(e) => patch({ sendRefund: e.currentTarget.checked })}
                    />
                  </div>
                </Card>
                <s-banner tone="info" heading="Check other automations">
                  Review Shopify and third-party emails to prevent duplicate messages.
                </s-banner>
              </>
            )}
          </div>
          <div className="stack">
            {!timing && page === "Setup" && (
              <>
                <Setup data={data} api={api} />
                <s-banner tone="warning" heading="Using an external warehouse?">
                  Check for existing labels and picking activity before confirming a merge.
                </s-banner>
              </>
            )}
            {verify && (
              <Card heading="Verification record">
                {location ? (
                  <Pair label="Location">{labels[location]}</Pair>
                ) : (
                  <s-button onClick={() => select("Setup")}>Choose a location</s-button>
                )}
                <s-text-field
                  label="Test reference"
                  required
                  disabled={!location}
                  placeholder="Sandbox order or test run"
                  value={s.verificationReference}
                  onInput={(e) =>
                    patch({ verificationLocation: location, verificationReference: e.currentTarget.value })
                  }
                />
                <p className="muted">
                  Confirm the checks with your warehouse team. Repeat them when your routing or shipping tools change.
                </p>
                <s-button
                  variant="primary"
                  disabled={!data.owner || busy || !valid || !location || !ready(s) || !!data.missing.length}
                  onClick={() => {
                    if (dirty) {
                      save({ ...s, verificationLocation: location })
                    } else {
                      select("Setup")
                    }
                  }}
                >
                  Complete verification
                </s-button>
              </Card>
            )}
            {!timing && page === "Tags and notes" && <TagPreview settings={s} now={data.now} zone={data.zone} />}
            {!timing && page === "Staff alerts" && (
              <>
                <s-banner heading="Staff only" tone="info">
                  Only the operations address receives these alerts. Customer emails stay separate.
                </s-banner>
                {data.owner && !data.senderVerified && (
                  <s-banner heading="Verify your sending domain" tone="warning">
                    Verify the domain in <s-link href="/settings">Order Merge settings</s-link> before turning on staff
                    alerts.
                  </s-banner>
                )}
              </>
            )}
            {!timing && page === "Email" && (
              <Card heading="Sender and branding">
                {data.owner && (
                  <s-badge tone={data.senderVerified ? "success" : "warning"}>
                    {data.senderVerified ? "Sender verified" : "Verify sending domain"}
                  </s-badge>
                )}
                <p>
                  Preview your store’s branding with sample orders in Edit email. If a logo is unavailable, the default
                  shows the store name.
                </p>
                <s-link href="/settings">Manage sender</s-link>
              </Card>
            )}
            {deliveryPage && (
              <Card>
                <div className="between">
                  <h2>Delivery history</h2>
                  <s-button
                    variant="tertiary"
                    icon="refresh"
                    accessibilityLabel="Refresh delivery history"
                    onClick={() => refresh(reload + 1)}
                  />
                </div>
                {page === "Email" && data.owner && (
                  <s-switch
                    label="Show test emails"
                    checked={showTests}
                    onChange={(e) => toggleTests(e.currentTarget.checked)}
                  />
                )}
                {failed && (
                  <s-banner tone="warning" heading="Couldn’t load email activity">
                    Refresh to try again.
                  </s-banner>
                )}
                {!failed && !attempts && <s-spinner accessibilityLabel="Checking delivery history" />}
                {attempts?.length === 0 && <p>No {kind.toLowerCase()} emails recorded in the last 30 days.</p>}
                {attempts &&
                  attempts
                    .filter((row) => row.kind === kind)
                    .map((row, i) => {
                      const job = data.shipments.find((j) => j.id === row.shipment)
                      const deliveryTone = row.status === "Submitted" ? "neutral" : "warning"
                      return (
                        <div key={i} className="rule-check">
                          <div className="between">
                            <strong>
                              {new Date(row.at).toLocaleString(undefined, {
                                timeZone: data.zone,
                                dateStyle: "medium",
                                timeStyle: "short"
                              })}
                            </strong>
                            <s-badge tone={row.status === "Delivered" ? "success" : deliveryTone}>{row.status}</s-badge>
                          </div>
                          {job && <OrderLinks orders={job.orders} />}
                          {row.status === "Unconfirmed" && row.kind === "Staff" && (
                            <p>Check the sender and alert settings. Eligible alerts retry automatically.</p>
                          )}
                          {row.status === "Failed" && <p>Check the address before contacting the recipient again.</p>}
                          {job && kind === "Customer" && job.delivery === "failed" && (
                            <p>
                              {retryMergeEmail(job, data.now)
                                ? "Open History to retry this email."
                                : "Retry unavailable. Check delivery before contacting the customer."}
                            </p>
                          )}
                        </div>
                      )
                    })}
                <p className="muted">
                  The latest 12 attempts appear here for 30 days. Submitted means the email provider accepted the
                  message. Delivery requires a separate receipt.
                </p>
              </Card>
            )}
            {!timing && page === "Shipping" && supportedRefund && refundExample(s, data.currency)}
            {(timing || !["Setup", "Verify", "Tags and notes", "Email", "Staff alerts", "Shipping"].includes(page)) && (
              <>
                <RequiredChecks />
                {timing && (
                  <Card>
                    <div className="between">
                      <h2>Order filters</h2>
                      <s-link onClick={timing.edit}>Edit</s-link>
                    </div>
                    <Pair label="Maximum age">{s.age ? s.age + " hr" : "Off"}</Pair>
                    <Pair label="Filter groups">{s.rules.length}</Pair>
                    <p className="muted">
                      {s.refund === "keep"
                        ? "Keep all shipping payments. No automatic refunds."
                        : "Refund eligible shipping charges after dispatch."}
                    </p>
                  </Card>
                )}
                {!timing && page === "Matching" && (
                  <s-banner tone="info" heading="Search suggestions only">
                    Shared names, emails, tags and addresses never authorize a merge.
                  </s-banner>
                )}
              </>
            )}
          </div>
        </div>
      )}
      {dirty && data.active > 0 && (
        <s-banner tone="warning" heading="Saving pauses automatic merges">
          Existing shipments keep their settings. Run a new preview and approve the updated rules to restart automation.
        </s-banner>
      )}
      {dirty && (
        <Card>
          <div className="between">
            <div>{saveMessage}</div>
            <div className="row">
              <s-button onClick={discard}>Discard</s-button>
              <s-button variant="primary" disabled={!data.owner || !valid || busy} onClick={() => save(s)}>
                Save settings
              </s-button>
            </div>
          </div>
        </Card>
      )}
    </div>
  )
}
