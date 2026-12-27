import { useEffect, useRef, useState } from "preact/hooks"
import {
  formatMoney,
  needsAttention,
  suggestions,
  groupKey,
  reasons,
  ready,
  refundPlan,
  shippingRefund,
  type Settings,
  type Workspace,
  type ShippingSample,
  type Purchase,
  type Shipment
} from "../../../shared/orderMerge"
import type { AdminApi } from "../adminApi"
import { SectionSwitcher } from "../SectionSwitcher"
import { WorkerError, workerJson, sendJson } from "../workerApi"
import { Automation } from "./Automation"
import { SettingsView, Setup, SetupChecklist } from "./Settings"
import { ShipmentView, shipmentStatus } from "./Shipment"
import { FilterMenu, names, OrderLinks, OrderText, sum, toggle, download } from "./ui"
import "./merge.css"
const orderAge = (at: number, now: number) => {
  const minutes = Math.max(0, Math.floor((now - at) / 60000))
  if (!minutes) {
    return "Just now"
  }
  if (minutes < 60) {
    return minutes + " min ago"
  }
  if (minutes < 1440) {
    return Math.floor(minutes / 60) + " hr ago"
  }
  const days = Math.floor(minutes / 1440)
  return days + (days === 1 ? " day ago" : " days ago")
}
const endpoint = "/api/order-merge"
const sections = ["Suggestions", "All orders", "History", "Automation", "Settings"]
const filters = ["Ready", "Excluded", "Dismissed"]
const failures: Record<string, string> = {
  stale: "This review is out of date. Refresh and check the orders again.",
  selection: "Some selected orders are missing or inaccessible. Reopen the full selection in Shopify.",
  membership: "The matching orders changed. Refresh and review the current group.",
  owner: "Only the store owner can change these settings.",
  denied: "Ask the store owner for order access.",
  stage: "The shipment changed. Check its current status before continuing.",
  approval: "The approved refund amount changed. Review the original payments again.",
  setup: "Check access, labels and warehouse setup before proceeding.",
  blocked: "At least one purchase no longer qualifies. Review the refreshed list.",
  repair: "A step couldn’t be verified. Open History and check the shipment before retrying.",
  shippingOrder: "Check the merged order in Shopify. Order Merge couldn’t verify its identity.",
  tracking:
    "Check the fulfilled items and tracking on the merged order. Each original must ship in full under one tracking number.",
  refund: "Check the original payment and refund status in Shopify. Recheck the shipment after the payment settles.",
  payment: "Check the original payments and returns in Shopify before refunding shipping.",
  label: "Check the Shopify Shipping label and its cost before retrying.",
  tax: "The refund includes a partial shipping tax adjustment. Review the original payment in Shopify.",
  recheck: "We couldn’t verify the result. Check History and the original orders before retrying.",
  sender: "Verify your sending domain in Order Merge settings before turning on staff alerts.",
  settings: "Check each field and complete the rules before saving."
}
const message = (e: unknown) =>
  (e instanceof WorkerError && e.code && failures[e.code]) || "Couldn’t reach Shopify. Refresh and try again."
const changedSettings = (before: Settings, after: Settings) => {
  const groups: [string, (keyof Settings)[]][] = [
    ["Schedule", ["timing", "minutes", "hour", "day"]],
    ["Order filters", ["rules", "age", "ageUnit", "exclude"]],
    ["Matching", ["matchPeople", "matchTags", "addressComparison", "prefix"]],
    ["Shipping refunds", ["refund", "autoCap", "handlingFee"]],
    ["Tags and notes", ["tags", "mergedTags", "note", "copyTags", "copyNotes", "hiddenTags"]],
    ["Email and staff alerts", ["staff", "send", "notify", "sendRefund"]],
    [
      "Warehouse and access",
      ["verificationLocation", "verificationReference", "warehouse", "integrations", "otherApps", "shipping"]
    ],
    ["Savings", ["labelCost"]]
  ]
  return groups
    .filter(([, keys]) => keys.some((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k])))
    .map(([name]) => name)
}
const option = (id: string) => ({ id, label: id })
const labels = (date: number, zone: string) =>
  new Date(date).toLocaleString(undefined, {
    timeZone: zone,
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit"
  })
function selection() {
  const text = new URLSearchParams(location.search).get("orders")
  if (!text) {
    return []
  }
  return text.split(",").map((s) => "gid://shopify/Order/" + s)
}
const loadWorkspace = (api: AdminApi, selected = false) =>
  workerJson<Workspace>(api, selected ? endpoint + "?view=selection" : endpoint)
function parcelsAvoided(job: Shipment) {
  const tracking = job.orders.map((o) => o.sent)
  return !job.alert && tracking.every(Boolean) ? tracking.length - new Set(tracking).size : 0
}
async function stopAsking(api: AdminApi, finish: (value: boolean) => void) {
  finish(true)
  try {
    await workerJson(api, endpoint, sendJson("POST", { action: "reviewed" }))
  } catch {
    api.toast.show("Couldn’t save your review preference. You may see this reminder again.", { isError: true })
  }
}
export function OrderMergePage({
  api,
  read = loadWorkspace
}: {
  api: AdminApi
  read?: (api: AdminApi, selected?: boolean) => Promise<Workspace>
}) {
  const [workspace, show] = useState<Workspace>()
  const [sample, setSample] = useState<ShippingSample | null>()
  const [fromShopify, setFromShopify] = useState(() => selection().length > 0)
  const data = workspace && {
    ...workspace,
    shippingSample: workspace.shippingSample === undefined ? sample : workspace.shippingSample
  }
  const loadSample = !!workspace && !fromShopify && !workspace.missing.length && workspace.shippingSample === undefined
  // Refresh on a new order list or a change to the purchases excluded from the sample.
  // Tracking and email updates alone don't need another scan.
  const excludedMerges = workspace?.shipments
    .filter((j) => j.stage !== "undone")
    .map((j) => j.id)
    .sort()
    .join(",")
  useEffect(() => {
    if (!loadSample) {
      return
    }
    const controller = new AbortController()
    void workerJson<ShippingSample | null>(api, endpoint + "?view=shipping-sample", { signal: controller.signal })
      .then((value) => {
        if (!controller.signal.aborted) {
          setSample(value)
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setSample(null)
        }
      })
    return () => controller.abort()
  }, [api, loadSample, workspace?.orders, excludedMerges])
  const staffAlerts =
    typeof location !== "undefined" && new URLSearchParams(location.search).get("view") === "staff-alerts"
  const [page, select] = useState(staffAlerts ? "Settings" : "Suggestions"),
    [tab, filter] = useState("Ready")
  const [search, query] = useState(""),
    [loc, locationFilter] = useState("All locations"),
    [range, period] = useState("All dates"),
    [latest, sort] = useState(true)
  const [selected, choose] = useState<string[]>([]),
    [review, inspect] = useState<{
      orders: Purchase[]
      job?: Shipment
      previous?: Purchase[]
      membershipChanged?: boolean
    }>()
  const [busy, setBusy] = useState(true),
    [problem, error] = useState(""),
    [stale, outdated] = useState(false)
  const [bulk, batch] = useState<string[][]>([]),
    [results, result] = useState<{ group: Purchase[]; message: string; job?: Shipment }[]>([])
  const [settingsPage, setSettingsPage] = useState(staffAlerts ? "Staff alerts" : "Overview")
  const [deferred, defer] = useState("")
  const [finished, finish] = useState(false)
  const nativeAttemptRef = useRef("")
  const pendingRef = useRef(false)
  useEffect(() => {
    if (!workspace || read !== loadWorkspace) {
      return
    }
    const controller = new AbortController()
    let checking = false
    const check = async () => {
      if (checking || pendingRef.current || document.hidden) {
        return
      }
      checking = true
      try {
        const changes = await workerJson<Shipment[]>(api, endpoint + "?view=alerts", { signal: controller.signal })
        if (controller.signal.aborted || pendingRef.current) {
          return
        }
        const current = new Map(workspace.shipments.map((j) => [j.id, j.version]))
        if (changes.length === current.size && changes.every((j) => current.get(j.id) === j.version)) {
          return
        }
        const changed = changes.filter((j) => needsAttention(j) && current.get(j.id) !== j.version)
        if (changed.length) {
          api.toast.show("A merged shipment needs attention. Open History to review it.", { isError: true })
        }
        const currentJob = changes.find((j) => j.id === review?.job?.id)
        if (currentJob && review?.job && currentJob.version !== review.job.version) {
          // Hide obsolete pick lists immediately, even when fetching fresh details fails.
          inspect(undefined)
          api.toast.show("Shipment updated. Open it in History to see the latest orders.")
          select("History")
        }
        show({ ...workspace, shipments: changes })
      } catch {
        // Keep the last confirmed list while the page is offline.
      } finally {
        checking = false
      }
    }
    const timer = window.setInterval(() => void check(), 60000)
    document.addEventListener("visibilitychange", check)
    return () => {
      controller.abort()
      window.clearInterval(timer)
      document.removeEventListener("visibilitychange", check)
    }
  }, [api, workspace, read, review])
  const [attempt, retry] = useState(0)
  const post = <T,>(values: Record<string, unknown>) =>
    workerJson<T>(api, endpoint, sendJson("POST", { revision: data?.revision, ...values }))
  const invite =
    data &&
    !data.shipments.some(needsAttention) &&
    !data.reviewed &&
    !data.missing.length &&
    !finished &&
    !busy &&
    !problem &&
    !stale
      ? latestMerge(data.shipments)
      : undefined
  const eligible =
    invite && deferred !== invite.id && (review ? review.job?.id === invite.id : page === "Suggestions" && !bulk.length)
  // An unpublished app can lack a listing URL. Let Shopify decide whether to show its native prompt.
  useEffect(() => {
    if (!eligible || !invite || data?.reviewUrl || !api.requestReview || nativeAttemptRef.current === invite.id) {
      return
    }
    nativeAttemptRef.current = invite.id
    void requestShipmentReview(api.requestReview, () => stopAsking(api, finish))
  }, [api, data?.reviewUrl, eligible, invite])
  async function refresh() {
    try {
      const state = await read(api)
      setFromShopify(false)
      show(state)
      outdated(false)
      return state
    } catch (e) {
      outdated(true)
      throw e
    }
  }
  async function perform(work: () => Promise<void>) {
    if (pendingRef.current) {
      return
    }
    pendingRef.current = true
    setBusy(true)
    error("")
    try {
      await work()
    } catch (e) {
      error(message(e))
    } finally {
      pendingRef.current = false
      setBusy(false)
    }
  }
  useEffect(() => {
    let active = true
    async function start() {
      setBusy(true)
      error("")
      try {
        const ids = selection()
        const state = await read(api, !!ids.length)
        if (!active) {
          return
        }
        if (ids.length && !state.missing.length) {
          select("All orders")
          const values = await workerJson<Purchase[]>(api, endpoint, sendJson("POST", { action: "lookup", ids }))
          if (active) {
            inspect({ orders: values })
          }
        }
        if (active) {
          show(state)
        }
      } catch (e) {
        if (active) {
          error(message(e))
        }
      } finally {
        if (active) {
          setBusy(false)
        }
      }
    }
    void start()
    return () => {
      active = false
    }
  }, [api, read, attempt])
  const open = async (next: string, section = "Overview") => {
    try {
      await api.saveBar.leaveConfirmation()
    } catch {
      return
    }
    setSettingsPage(section)
    select(next)
    choose([])
    query("")
    locationFilter("All locations")
    period("All dates")
    inspect(undefined)
    batch([])
    result([])
    error("")
    window.scrollTo(0, 0)
  }
  const details = async (job: Shipment) => {
    const orders = await post<Purchase[]>({ action: "details", id: job.id, version: job.version })
    inspect({ job, orders })
    window.scrollTo(0, 0)
  }
  function run(input: Record<string, unknown>) {
    void perform(async () => {
      try {
        const response = await post<Shipment | { ok: boolean }>(input)
        await refresh()
        if ("id" in response) {
          select("History")
          choose([])
          await details(response)
          if (input.action === "dispatch" && response.version === input.version && response.stage !== "shipped") {
            api.toast.show("Waiting for Shopify to confirm fulfillment with tracking")
          }
        } else {
          choose([])
          api.toast.show(input.action === "settings" ? "Settings saved" : "Order Merge updated")
        }
      } catch (e) {
        inspect(undefined)
        const latest = await refresh()
        if (e instanceof WorkerError && data && e.code === "stale" && latest.revision !== data.revision) {
          const changes = changedSettings(data.settings, latest.settings)
          error(
            (changes.length
              ? "Updated settings include " + changes.join(", ") + ". "
              : "The automation status changed. ") + "Review the latest settings and check the orders again."
          )
          return
        }
        if (
          input.action === "create" &&
          review &&
          !review.job &&
          !latest.missing.length &&
          e instanceof WorkerError &&
          (e.code === "stale" || e.code === "blocked" || e.code === "approval" || e.code === "membership")
        ) {
          const ids = review.orders.map((o) => o.id)
          const rows = await post<Purchase[]>({ action: "lookup", ids })
          inspect({ orders: rows, previous: review.orders, membershipChanged: e.code === "membership" })
          if (e.code === "membership") {
            error("The group changed. Return to the list to review the current selection.")
          }
          window.scrollTo(0, 0)
          return
        }
        const affected = latest.shipments.find(
          (job) =>
            job.id === input.id ||
            (input.action === "create" &&
              job.stage !== "undone" &&
              job.orders.some((row) => review?.orders.some((o) => o.id === row.id)))
        )
        if (affected) {
          await details(affected)
        }
        throw e
      }
    })
  }
  function reload() {
    void perform(async () => {
      await refresh()
      inspect(undefined)
      choose([])
      batch([])
    })
  }
  if (!data) {
    return (
      <s-page heading="Order Merge">
        {busy ? (
          <s-section>
            <s-stack gap="base">
              <s-stack direction="inline" alignItems="center" gap="small">
                <s-spinner accessibilityLabel="Checking orders" />
                <s-text type="strong">Checking orders</s-text>
              </s-stack>
              <div aria-hidden="true" className="mk-merge">
                {[0, 1, 2].map((i) => (
                  <s-box key={i} background="subdued" borderRadius="base" blockSize="56px" />
                ))}
              </div>
            </s-stack>
          </s-section>
        ) : (
          <s-banner tone="critical" heading="Couldn’t load orders">
            {problem}
            <s-button slot="secondary-actions" onClick={() => retry(attempt + 1)}>
              Retry
            </s-button>
          </s-banner>
        )}
      </s-page>
    )
  }
  if (fromShopify && !review) {
    return (
      <s-page heading="Review selected orders">
        <div className="mk-merge stack">
          {data.missing.length > 0 && <Setup data={data} api={api} />}
          <s-banner heading={problem ? "Couldn’t check the selection" : "Connect your orders"} tone="warning">
            {problem || "After granting access, check the selected orders again. Nothing will merge automatically."}
            <s-button slot="secondary-actions" disabled={busy} onClick={() => retry(attempt + 1)}>
              Check selected orders
            </s-button>
          </s-banner>
        </div>
      </s-page>
    )
  }
  const state = data
  const { orders, settings, shipments, now, zone } = data
  const suggestion = page === "Suggestions"
  const setup = !ready(settings) || !!data.missing.length
  const reminder = eligible && invite && data.reviewUrl && (
    <ReviewReminder
      key={invite.id}
      job={invite}
      url={data.reviewUrl}
      later={() => defer(invite.id)}
      stop={() => stopAsking(api, finish)}
    />
  )
  const every = page === "All orders"
  const isHistory = page === "History"
  const matches = (values: string[]) => values.join(" ").toLowerCase().includes(search.trim().toLowerCase())
  const visible = (o: Purchase) =>
    matches([o.name, o.recipient, o.address, ...o.tags, ...o.items.map((i) => i.sku)]) &&
    (loc === "All locations" || o.locationName === loc) &&
    (range === "All dates" || now - o.created <= Number.parseInt(range, 10) * 86400000)
  const rows = (every ? orders.map((o) => [o]) : suggestions(orders, settings, now, zone, shipments))
    .map((items) => {
      const key = groupKey(items)
      const issues = reasons(items, settings, now, zone, shipments)
      const eligibility = issues.length ? "Excluded" : "Ready"
      const status = data.dismissed.includes(key) ? "Dismissed" : eligibility
      return { key, items, issues, status, last: items.at(-1)?.created ?? 0 }
    })
    .filter((r) => (every || tab === r.status) && r.items.some(visible))
    .sort((a, b) => (latest ? b.last - a.last : a.last - b.last))
  const outstanding = shipments.filter((j) => !["undone", "shipped"].includes(j.stage))
  const attention = shipments.filter(needsAttention)
  const urgent = attention[0]
  const emailWarning =
    urgent?.delivery === "failed" ? "Check the customer email." : "Check holds, tracking and refunds before continuing."

  const saved = shipments
    .filter((j) => j.stage === "shipped" && j.updated >= now - 30 * 86400000)
    .reduce((n, j) => n + parcelsAvoided(j), 0)
  const cost = settings.labelCost ?? data.shippingSample?.average
  const selectedOrders = orders.filter((o) => selected.includes(o.id))
  function queueLabel(items: Purchase[]) {
    if (items.some((o) => o.created < state.active)) {
      return "Manual review"
    }
    if (settings.timing === "delay") {
      return (
        "Check at " + labels(Math.min(...items.map((o) => state.queue[o.id] ?? now)) + settings.minutes * 60000, zone)
      )
    }
    if (settings.timing === "immediate") {
      return "Next automatic check"
    }
    const hour = String(settings.hour).padStart(2, "0") + ":00"
    let cadence = "Daily"
    if (settings.timing === "weekly") {
      cadence =
        "Every " + ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"][settings.day]
    }
    if (settings.timing === "monthly") {
      cadence = "Day " + settings.day + " of each month"
    }
    return cadence + " at " + hour + " (" + zone + ")"
  }
  const options = sections.map(option)
  const save = (value: Workspace["settings"]) => run({ action: "settings", settings: value })
  const openReview = (items: Purchase[]) => {
    inspect({ orders: items })
    window.scrollTo(0, 0)
  }
  const bulkReview = () => batch(rows.filter((r) => selected.includes(r.key)).map((r) => r.items.map((o) => o.id)))
  const doBulk = () =>
    void perform(async () => {
      const messages: { group: Purchase[]; message: string; job?: Shipment }[] = []
      for (const ids of bulk) {
        const group = ids.flatMap((id) => state.orders.filter((o) => o.id === id))
        try {
          const job = await post<Shipment>({
            action: "create",
            ids,
            updated: group.map((o) => o.updated),
            confirm: true,
            send: false,
            bulk: true,
            refund: 0
          })
          messages.push({ group, job, message: job.alert ?? shipmentStatus(job) })
        } catch (e) {
          messages.push({ group, message: message(e) })
        }
      }
      result(messages)
      batch([])
      choose([])
      await refresh()
    })
  return (
    <s-page heading="Order Merge" inlineSize="large">
      {!review && suggestion && !data.missing.length && (
        <>
          {!setup && (
            <s-button slot="secondary-actions" disabled={busy} onClick={() => open("Settings", "Setup")}>
              Check setup
            </s-button>
          )}
          <s-button
            slot="primary-action"
            variant="primary"
            icon="plus"
            disabled={busy}
            onClick={() => open("All orders")}
          >
            Select orders
          </s-button>
        </>
      )}
      <div className="mk-merge" aria-busy={busy}>
        {problem && (
          <s-banner tone="critical" heading={stale ? "Showing the last successful check" : "Check required"}>
            {problem}
            <s-button slot="secondary-actions" onClick={reload}>
              Refresh
            </s-button>
          </s-banner>
        )}
        <div className="stack" inert={busy || stale}>
          {review ? (
            <ShipmentView
              key={(review.job?.id ?? "new") + String(review.job?.version ?? data.now) + String(!!review.previous)}
              previous={review.previous}
              membershipChanged={review.membershipChanged}
              timing={data.active ? queueLabel(review.orders) : undefined}
              data={data}
              orders={review.orders}
              job={review.job}
              manual={every}
              back={() => (fromShopify ? reload() : inspect(undefined))}
              busy={busy}
              run={run}
              reminder={reminder}
            />
          ) : (
            <>
              <SectionSwitcher options={options} label="Order Merge views" selected={page} onSelect={open} />
              {urgent && (
                <s-banner
                  tone="warning"
                  heading={
                    attention.length === 1
                      ? "A shipment needs attention"
                      : attention.length + " shipments need attention"
                  }
                >
                  {!urgent.orders.some((row) => urgent.alert?.includes(row.name)) && (
                    <OrderLinks orders={urgent.orders} />
                  )}{" "}
                  <OrderText
                    orders={urgent.orders}
                    text={
                      urgent.alert ??
                      (urgent.refundDelivery === "failed"
                        ? "Check the customer’s shipping refund receipt."
                        : emailWarning)
                    }
                  />
                  <s-button slot="secondary-actions" onClick={() => void perform(() => details(urgent))}>
                    Review shipment
                  </s-button>
                </s-banner>
              )}
              {suggestion && setup && <SetupChecklist data={data} edit={(section) => open("Settings", section)} />}
              {!urgent && reminder}
              {!urgent && !!outstanding.length && !isHistory && (
                <s-banner tone={data.missing.length ? "warning" : "info"} heading="Open shipments">
                  {outstanding.length} open. Resolve holds before disconnecting Order Merge.
                  <s-button slot="secondary-actions" onClick={() => open("History")}>
                    Open history
                  </s-button>
                </s-banner>
              )}
              {data.missing.length > 0 && !suggestion && page !== "Settings" && (
                <s-banner heading="Connect your orders" tone="warning">
                  Review permissions and finish setup before checking for matches.
                  <s-button slot="secondary-actions" onClick={() => open("Settings", "Setup")}>
                    Check setup
                  </s-button>
                </s-banner>
              )}
              {data.partial && (
                <s-banner tone="warning">
                  Shopify returned an incomplete list. Refresh before merging or select orders in Shopify. Automatic
                  merging skips incomplete checks.
                </s-banner>
              )}
              {((suggestion && !data.missing.length) || every) && (
                <>
                  <s-section>
                    <div className="stack">
                      <div className="between">
                        <h2>{every ? "All open orders" : "Suggested shipments"}</h2>
                        <s-badge>{rows.length}</s-badge>
                        <s-link onClick={reload}>Refresh</s-link>
                      </div>
                      {suggestion && (
                        <SectionSwitcher
                          label="Suggestion status"
                          selected={tab}
                          options={filters.map(option)}
                          onSelect={(s) => {
                            filter(s)
                            choose([])
                          }}
                        />
                      )}
                      <div className="filters">
                        <div className="fill">
                          <s-search-field
                            label="Search orders"
                            labelAccessibilityVisibility="exclusive"
                            placeholder="Search orders, customers, tags or SKUs"
                            value={search}
                            onInput={(e) => query(e.currentTarget.value)}
                          />
                        </div>
                        <FilterMenu
                          id="merge-location"
                          label="Location"
                          icon="filter"
                          value={loc}
                          options={["All locations", ...new Set(orders.map((o) => o.locationName).filter(Boolean))]}
                          change={locationFilter}
                        />
                        <FilterMenu
                          id="merge-period"
                          label="Order date"
                          icon="calendar"
                          value={range}
                          options={["All dates", "1 day", "7 days", "30 days", "60 days", "90 days"]}
                          change={period}
                        />
                        <s-button
                          variant="tertiary"
                          icon="sort"
                          accessibilityLabel={latest ? "Sort oldest first" : "Sort newest first"}
                          onClick={() => sort(!latest)}
                        />
                      </div>
                      {(search || loc !== "All locations" || range !== "All dates") && (
                        <div className="between">
                          <output>
                            {rows.length} {every ? "orders" : "groups"} found
                          </output>
                          <s-button
                            variant="tertiary"
                            onClick={() => {
                              query("")
                              locationFilter("All locations")
                              period("All dates")
                            }}
                          >
                            Clear filters
                          </s-button>
                        </div>
                      )}
                      {!every && selected.length > 0 && (
                        <div className="between">
                          <b>{selected.length} selected</b>
                          <div className="row">
                            <s-button onClick={() => choose([])}>Clear</s-button>
                            <s-button
                              variant="primary"
                              disabled={!rows.some((r) => selected.includes(r.key))}
                              onClick={bulkReview}
                            >
                              Review selection
                            </s-button>
                          </div>
                        </div>
                      )}
                      {bulk.length > 0 && (
                        <s-banner heading="Confirm separate shipments" tone="warning">
                          {bulk.map((ids) => (
                            <p key={ids.join(",")}>
                              <OrderLinks orders={orders.filter((o) => ids.includes(o.id))} />
                            </p>
                          ))}
                          <p>
                            Confirm that packing hasn’t started and no labels exist. Groups with refunds need individual
                            approval. Bulk emails stay off.{" "}
                            {settings.refund === "label" && "Review label refunds individually after fulfillment."}
                          </p>
                          <s-button slot="secondary-actions" onClick={() => batch([])}>
                            Cancel
                          </s-button>
                          <s-button
                            slot="secondary-actions"
                            disabled={
                              data.partial ||
                              !ready(settings) ||
                              bulk.some((ids) =>
                                refundPlan(
                                  orders.filter((o) => ids.includes(o.id)),
                                  settings
                                ).some(Boolean)
                              )
                            }
                            onClick={doBulk}
                          >
                            Confirm {bulk.length} groups
                          </s-button>
                        </s-banner>
                      )}
                      {!!results.length && (
                        <div className="stack bulk-outcomes" aria-live="polite">
                          <div className="between">
                            <h2>Bulk results</h2>
                            <s-button
                              icon="x"
                              variant="tertiary"
                              accessibilityLabel="Dismiss results"
                              onClick={() => result([])}
                            />
                          </div>
                          <p>
                            {results.filter((r) => r.job?.stage === "packing" && !r.job.alert).length} of{" "}
                            {results.length} groups ready to pack
                          </p>
                          {results.map((r) => (
                            <div key={groupKey(r.group)} className="rule-check">
                              <div className="between">
                                <OrderLinks orders={r.group} />
                                {r.job?.stage === "packing" && !r.job.alert ? (
                                  <s-badge tone="success">Ready to pack</s-badge>
                                ) : (
                                  <s-badge tone="warning">Check required</s-badge>
                                )}
                              </div>
                              {r.job?.shippingOrder && (
                                <div>
                                  Shipping order <OrderLinks orders={[r.job.shippingOrder]} />
                                </div>
                              )}
                              {(!r.job || r.job.alert) && <OrderText orders={r.group} text={r.message} />}
                            </div>
                          ))}
                        </div>
                      )}
                      {rows.length ? (
                        <table className={every ? "table manual" : "table order-list"}>
                          <thead>
                            <tr>
                              {(every
                                ? ["Order", "Placed", "Customer", "Delivery", "Location", "Total", "Eligibility"]
                                : [
                                    "Customer and orders",
                                    "Destination",
                                    "Items",
                                    "Shipping paid",
                                    "Last order",
                                    "Action"
                                  ]
                              ).map((t) => (
                                <th key={t}>{t}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {rows.map(({ key, items, issues, status, last }) => {
                              const first = items[0]
                              if (!first) {
                                return null
                              }
                              const id = every ? first.id : key
                              const actionsId = "merge-row-" + first.id.split("/").at(-1)
                              const blocked = every
                                ? issues.filter(
                                    (reason) => !reason.startsWith("Choose 2") && !reason.startsWith("Rule group")
                                  )
                                : issues
                              if (every) {
                                const explanationId = "excluded-" + actionsId
                                return (
                                  <tr key={key}>
                                    <td>
                                      <div className="identity">
                                        {blocked.length ? (
                                          <s-icon type="lock" color="subdued" />
                                        ) : (
                                          <s-checkbox
                                            label={"Select " + first.name}
                                            labelAccessibilityVisibility="exclusive"
                                            checked={selected.includes(id)}
                                            onChange={() => choose(toggle(selected, id))}
                                          />
                                        )}
                                        <OrderLinks orders={items} />
                                      </div>
                                    </td>
                                    <td>
                                      <time dateTime={new Date(last).toISOString()}>{labels(last, zone)}</time>
                                    </td>
                                    <td>{first.recipient || "No recipient"}</td>
                                    <td data-caption="Delivery">{first.service || "Unavailable"}</td>
                                    <td data-caption="Location">{first.locationName || "Unassigned"}</td>
                                    <td data-caption="Total">{sum(items, "paid")}</td>
                                    <td>
                                      {blocked.length ? (
                                        <>
                                          <s-link
                                            commandFor={explanationId}
                                            accessibilityLabel={"Why excluded? " + first.name}
                                          >
                                            Why excluded?
                                          </s-link>
                                          <s-popover id={explanationId}>
                                            <s-box padding="base" maxInlineSize="300px">
                                              <s-stack gap="small-200">
                                                <s-text type="strong">Why this order can’t merge</s-text>
                                                {blocked.map((reason) => (
                                                  <p key={reason}>
                                                    <OrderText orders={items} text={reason} />
                                                  </p>
                                                ))}
                                              </s-stack>
                                            </s-box>
                                          </s-popover>
                                        </>
                                      ) : (
                                        <s-badge tone="success">Ready</s-badge>
                                      )}
                                    </td>
                                  </tr>
                                )
                              }
                              return (
                                <tr key={key}>
                                  <td>
                                    <div className="identity">
                                      {status === "Ready" && (
                                        <s-checkbox
                                          label={"Select " + names(items)}
                                          labelAccessibilityVisibility="exclusive"
                                          checked={selected.includes(id)}
                                          onChange={() => choose(toggle(selected, id))}
                                        />
                                      )}
                                      <div>
                                        <strong>{first.recipient || "No recipient"}</strong>
                                        <div className="muted">
                                          <OrderLinks orders={items} />
                                          <span className="phone-age"> / {orderAge(last, now)}</span>
                                        </div>
                                      </div>
                                    </div>
                                    {status === "Excluded" &&
                                      blocked.map((reason) => (
                                        <div key={reason} className="muted">
                                          <OrderText text={reason} orders={items} />
                                        </div>
                                      ))}
                                    {!!data.active && status === "Ready" && (
                                      <p className="muted">{queueLabel(items)}</p>
                                    )}
                                  </td>
                                  <td>{first.destination || first.address || "Address unavailable"}</td>
                                  <td data-caption="Items">
                                    {items.flatMap((o) => o.items).reduce((n, i) => n + i.quantity, 0)}
                                  </td>
                                  <td data-caption="Shipping paid">{sum(items, "shipping")}</td>
                                  <td className="age">
                                    <time title={labels(last, zone)} dateTime={new Date(last).toISOString()}>
                                      {orderAge(last, now)}
                                    </time>
                                  </td>
                                  <td>
                                    <div className="row actions">
                                      <s-link onClick={() => openReview(items)}>
                                        {status === "Excluded" ? "Details" : "Review"}
                                      </s-link>
                                      {status === "Dismissed" ? (
                                        <s-link onClick={() => run({ action: "restore", ids: items.map((o) => o.id) })}>
                                          Restore
                                        </s-link>
                                      ) : (
                                        items.length >= 2 &&
                                        items.length <= 20 && (
                                          <>
                                            <s-button
                                              variant="tertiary"
                                              icon="menu-horizontal"
                                              accessibilityLabel={"More actions for " + names(items)}
                                              commandFor={actionsId}
                                            />
                                            <s-menu id={actionsId} accessibilityLabel={"Actions for " + names(items)}>
                                              <s-button
                                                onClick={() => run({ action: "dismiss", ids: items.map((o) => o.id) })}
                                              >
                                                Dismiss
                                              </s-button>
                                            </s-menu>
                                          </>
                                        )
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              )
                            })}
                          </tbody>
                        </table>
                      ) : (
                        <div className="empty">
                          <s-icon type="package" />
                          <h2>{search ? "No results" : "No matches yet"}</h2>
                          <p>Check other filters or select individual purchases from All orders.</p>
                          <s-button onClick={() => open(every ? "Suggestions" : "All orders")}>
                            {every ? "View suggestions" : "Select orders"}
                          </s-button>
                        </div>
                      )}
                      {every && selectedOrders.length > 0 ? (
                        <>
                          <s-divider />
                          <div className="between">
                            <div>
                              <strong>
                                {selectedOrders.length === 1
                                  ? "1 order selected"
                                  : selectedOrders.length + " orders selected"}
                              </strong>
                              <p className="muted">
                                {new Set(selectedOrders.map((o) => o.address)).size === 1
                                  ? "One destination"
                                  : "Multiple destinations"}
                                {new Set(selectedOrders.map((o) => o.currency)).size === 1
                                  ? ", " + sum(selectedOrders, "paid") + " paid"
                                  : ", multiple currencies"}
                              </p>
                            </div>
                            <div className="row">
                              <s-button variant="tertiary" onClick={() => choose([])}>
                                Clear selection
                              </s-button>
                              <s-button
                                variant="primary"
                                disabled={selectedOrders.length < 2 || selectedOrders.length > 20}
                                onClick={() => openReview(selectedOrders)}
                              >
                                Review merge
                              </s-button>
                            </div>
                          </div>
                          {selectedOrders.length > 20 && (
                            <s-banner tone="warning">Select up to 20 orders for one shipment.</s-banner>
                          )}
                        </>
                      ) : (
                        <small className="muted">
                          {rows.length}{" "}
                          {every ? "orders" : "groups, " + rows.flatMap((r) => r.items).length + " orders"}. Checked{" "}
                          {labels(now, zone)}
                        </small>
                      )}
                    </div>
                  </s-section>
                  {every && (
                    <s-banner heading="Starting in Shopify?" tone="info">
                      Select 2 to 20 orders in Shopify. Open Actions and choose Merge orders to review your selection.
                    </s-banner>
                  )}
                  {suggestion && (
                    <div className="duo summaries">
                      <s-section>
                        <div className="row">
                          <span className="tile">
                            <s-icon type="check-circle" />
                          </span>
                          <div className="fill">
                            <strong>{data.active ? "Automation on" : "Review mode"}</strong>
                            <div className="muted">
                              {data.active ? "New matches are checked automatically." : "Nothing merges automatically."}
                            </div>
                          </div>
                          <s-link onClick={() => open("Automation")}>Automation</s-link>
                        </div>
                      </s-section>
                      <s-section>
                        <div className="row">
                          <span className="tile">
                            <s-icon type="package" />
                          </span>
                          <div className="fill">
                            <strong>Last 30 days</strong>
                            <div className="muted">
                              {saved} {saved === 1 ? "parcel" : "parcels"} avoided
                              {saved > 0 &&
                                cost !== undefined &&
                                " for an estimated " + formatMoney(saved * cost, data.currency) + " in savings"}
                            </div>
                          </div>
                          <s-link onClick={() => open("History")}>View history</s-link>
                        </div>
                      </s-section>
                    </div>
                  )}
                </>
              )}
              {isHistory && <History data={data} inspect={(job) => void perform(() => details(job))} />}
              {page === "Settings" && (
                <SettingsView
                  initialPage={settingsPage}
                  key={data.revision}
                  api={api}
                  data={data}
                  save={save}
                  busy={busy}
                />
              )}
              {page === "Automation" && (
                <Automation
                  edit={(section) => open("Settings", section)}
                  key={data.revision}
                  api={api}
                  data={data}
                  save={save}
                  busy={busy}
                  run={run}
                />
              )}
            </>
          )}
        </div>
      </div>
    </s-page>
  )
}
// Prefer creation time. Tracking updates on an earlier shipment mustn't revive a deferred reminder.
function latestMerge(jobs: Shipment[]) {
  let newest: Shipment | undefined
  for (const job of jobs) {
    if (
      job.shippingOrder &&
      (job.stage === "packing" || job.stage === "shipped") &&
      job.delivery !== "failed" &&
      job.refundDelivery !== "failed" &&
      !job.cancelRequested &&
      (!newest || job.created > newest.created)
    ) {
      newest = job
    }
  }
  return newest
}
function ReviewReminder({
  job,
  url,
  later,
  stop
}: {
  job: Shipment
  url: string
  later: () => void
  stop: () => Promise<void>
}) {
  const key = "merchant-kit:order-merge:review-later:" + job.id
  const [hidden] = useState(() => {
    try {
      return localStorage.getItem(key) === "true"
    } catch {
      return false
    }
  })
  if (hidden) {
    return null
  }
  const postpone = () => {
    try {
      localStorage.setItem(key, "true")
    } catch {
      // The page keeps the choice in memory when the embedded browser blocks storage.
    }
    later()
  }
  return (
    <div className="no-print">
      <s-section>
        <div className="review-invite">
          <div className="feature">
            <span className="tile">
              <s-icon type="chat" />
            </span>
            <div className="fill">
              <strong>{job.orders.length} orders merged into one shipment</strong>
              <p className="muted">How did Order Merge work for you? Share your experience with other merchants.</p>
            </div>
          </div>
          <div className="review-choices">
            <s-button href={url} target="_blank" onClick={() => void stop()}>
              Leave a review
            </s-button>
            <s-button variant="tertiary" onClick={postpone}>
              Maybe later
            </s-button>
            <s-button variant="tertiary" onClick={() => void stop()}>
              Don’t ask again
            </s-button>
          </div>
        </div>
      </s-section>
    </div>
  )
}
// A suppressed Shopify prompt should never consume the store's invitation or affect the merge.
export async function requestShipmentReview(
  request: NonNullable<AdminApi["requestReview"]>,
  record: () => Promise<unknown>
) {
  try {
    const result = await request()
    if (result.success || result.code === "already-reviewed" || result.code === "cancelled") {
      await record()
    }
  } catch {
    // App Bridge or the receipt may be unavailable. Shopify also enforces its own cooldown.
  }
}
function History({ data, inspect }: { data: Workspace; inspect: (job: Shipment) => void }) {
  const [tab, filter] = useState("All"),
    [search, query] = useState(""),
    [method, change] = useState("All methods"),
    [range, period] = useState("30 days"),
    [latest, sort] = useState(true),
    [page, select] = useState(0)
  const amount = (n: number) => formatMoney(n, data.currency)
  const needs = needsAttention
  const shipmentTone = (j: Shipment) => {
    if (needs(j)) {
      return "warning"
    }
    return j.stage === "shipped" ? "success" : "neutral"
  }
  const refundText = (j: Shipment) => {
    if (j.label && j.stage !== "undone") {
      if (j.label.status === "manual") {
        return "Handled in Shopify"
      }
      if (j.label.status === "approval") {
        return amount(refund(j)) + " to approve"
      }
      if (j.label.status === "review") {
        return "Review refund"
      }
      if (!j.label.quote) {
        return "Awaiting label cost"
      }
    }
    if (j.orders.some((o) => o.refundManaged)) {
      return refund(j) && j.stage === "shipped" ? amount(refund(j)) + " plus manual review" : "Handled in Shopify"
    }
    if (!refund(j) || j.stage === "undone") {
      return "None"
    }
    return j.stage === "shipped" ? amount(refund(j)) : "Pending"
  }
  const methodName = (j: Shipment) => (j.automatic ? "Automatic" : "Manual")
  const refund = (j: Shipment) => j.orders.reduce((n, o) => n + shippingRefund(o), 0)
  const entries = data.shipments.filter(
    (j) =>
      (range === "All dates" || data.now - j.created <= Number.parseInt(range, 10) * 86400000) &&
      (method === "All methods" || methodName(j) === method) &&
      [j.id, j.shippingOrder?.name, ...j.orders.flatMap((o) => [o.name, o.sent ?? ""])]
        .join(" ")
        .toLowerCase()
        .includes(search.trim().toLowerCase())
  )
  const jobs = entries
    .filter((j) => tab === "All" || tab === shipmentStatus(j) || (tab === "Needs attention" && needs(j)))
    .sort((a, b) => (latest ? b.created - a.created : a.created - b.created))
  const completed = entries.filter((j) => j.stage === "shipped")
  const parcels = completed.reduce((a, j) => a + parcelsAvoided(j), 0)
  const cost = data.settings.labelCost ?? data.shippingSample?.average
  const start = Math.min(page * 10, Math.max(0, Math.floor((jobs.length - 1) / 10) * 10))
  return (
    <div className="stack">
      <div className="metrics">
        {[
          ["Parcels avoided", parcels, "Completed shipments only"],
          cost === undefined
            ? [
                "Orders shipped",
                completed.reduce((n, j) => (j.alert ? n : n + j.orders.length), 0),
                "Original orders in completed shipments"
              ]
            : [
                "Estimated savings",
                amount(parcels * cost),
                data.settings.labelCost !== null
                  ? amount(cost) + " per label from Settings"
                  : amount(cost) + " average shipping charge"
              ],
          ["Shipping refunded", amount(completed.reduce((n, j) => n + refund(j), 0)), "Confirmed on original orders"],
          ["Needs attention", entries.filter(needs).length, "Check tracking, refunds or email"]
        ].map(([title, value, hint]) => (
          <s-section key={title}>
            <div className="metric">
              <span className="muted">{title}</span>
              <strong>{value}</strong>
              <small className="muted">{hint}</small>
            </div>
          </s-section>
        ))}
      </div>
      <s-section>
        <div className="stack">
          <div className="between">
            <div className="fill">
              <SectionSwitcher
                label="Shipment status"
                options={["All", "Packing", "Completed", "Needs attention", "Undone"].map(option)}
                selected={tab}
                onSelect={(v) => {
                  select(0)
                  filter(v)
                }}
              />
            </div>
          </div>
          <div className="filters history-filters">
            <div className="fill">
              <s-search-field
                label="Search shipments"
                labelAccessibilityVisibility="exclusive"
                placeholder="Search by shipment, order or tracking number"
                value={search}
                onInput={(e) => {
                  select(0)
                  query(e.currentTarget.value)
                }}
              />
            </div>
            <FilterMenu
              label="Method"
              id="merge-method"
              icon="filter"
              value={method}
              options={["All methods", "Automatic", "Manual"]}
              change={(v) => {
                select(0)
                change(v)
              }}
            />
            <FilterMenu
              label="Created"
              id="merge-created"
              icon="calendar"
              value={range}
              options={["7 days", "30 days", "60 days", "90 days", "All dates"]}
              change={(v) => {
                select(0)
                period(v)
              }}
            />
            <s-button
              variant="tertiary"
              icon="sort"
              accessibilityLabel={latest ? "Sort oldest first" : "Sort newest first"}
              onClick={() => sort(!latest)}
            />
            <s-button
              icon="download"
              variant="tertiary"
              disabled={!jobs.length}
              accessibilityLabel="Export filtered shipments as CSV"
              interestFor="history-export"
              onClick={() =>
                download("order-merge", [
                  ["Group", "Merged order", "Orders", "Status", "Tracking"],
                  ...jobs.map((j) => [
                    j.id,
                    j.shippingOrder?.name ?? "",
                    names(j.orders),
                    shipmentStatus(j),
                    j.orders.map((o) => o.sent ?? "").join(", ")
                  ])
                ])
              }
            />
            <s-tooltip id="history-export">Export CSV</s-tooltip>
          </div>
          {(search || range !== "30 days" || method !== "All methods" || tab !== "All") && (
            <div className="between">
              <output>
                {jobs.length} {jobs.length === 1 ? "shipment" : "shipments"} found
              </output>
              <s-button
                variant="tertiary"
                onClick={() => {
                  query("")
                  select(0)
                  change("All methods")
                  period("30 days")
                  filter("All")
                }}
              >
                Reset filters
              </s-button>
            </div>
          )}
          {!jobs.length ? (
            <div className="empty">
              <s-icon type="package" />
              <h2>No shipments found</h2>
              <p className="muted">
                {data.shipments.length ? "Check your search or filters." : "Merged orders will appear here."}
              </p>
            </div>
          ) : (
            <>
              <table className="table history">
                <thead>
                  <tr>
                    {["Shipment", "Original orders", "Created", "Method", "Status", "Refund", "Action"].map((label) => (
                      <th key={label}>{label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {jobs.slice(start, start + 10).map((j) => (
                    <tr key={j.id}>
                      <td>
                        {j.shippingOrder ? (
                          <OrderLinks orders={[j.shippingOrder]} />
                        ) : (
                          <s-link onClick={() => inspect(j)}>{j.id.slice(0, 11).toUpperCase()}</s-link>
                        )}
                      </td>
                      <td>
                        <OrderLinks orders={j.orders} />
                      </td>
                      <td>{labels(j.created, data.zone)}</td>
                      <td>{methodName(j)}</td>
                      <td>
                        <s-badge tone={shipmentTone(j)}>
                          {j.delivery === "failed" ? "Email failed" : shipmentStatus(j)}
                        </s-badge>
                      </td>
                      <td data-caption="Refund">{refundText(j)}</td>
                      <td aria-label={"Actions for " + names(j.orders)}>
                        <div className="row actions">
                          <s-link
                            accessibilityLabel={(needs(j) ? "Resolve " : "View ") + names(j.orders)}
                            onClick={() => inspect(j)}
                          >
                            {needs(j) ? "Resolve" : "View"}
                          </s-link>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="between">
                <small className="muted">
                  {start + 1}–{Math.min(start + 10, jobs.length)} of {jobs.length} shipments
                </small>
                <div className="row">
                  <s-button disabled={!start} onClick={() => select(page - 1)}>
                    Previous
                  </s-button>
                  <s-button disabled={start + 10 >= jobs.length} onClick={() => select(page + 1)}>
                    Next
                  </s-button>
                </div>
              </div>
            </>
          )}
        </div>
      </s-section>
    </div>
  )
}
