import { useState } from "preact/hooks"
import { dayAt, firstPreviewDay, ready, type Workspace, type Settings } from "../../../shared/orderMerge"
import type { AdminApi } from "../adminApi"
import { sendJson, workerJson, WorkerError } from "../workerApi"
import { SettingsView } from "./Settings"
import { Card, Check, download, FilterMenu, Pair, names, OrderLinks, OrderText, type OrderRef } from "./ui"
type Preview = {
  items: { orders: OrderRef[]; status: string; reason: string }[]
  count: number
  preview: string | null
  partial: boolean
}
const decisionTone = (status: string) => {
  if (status === "Would merge") {
    return "success"
  }
  return status === "Needs review" ? "warning" : "neutral"
}
const decisionIcons = ["check-circle", "clock", "x-circle"] as const
const categories = ["Would merge", "Needs review", "Excluded"]
export function Automation({
  api,
  data,
  save,
  run,
  busy,
  edit
}: {
  api: AdminApi
  data: Workspace
  save: (s: Settings) => void
  run: (input: Record<string, unknown>) => void
  busy: boolean
  edit: (section: string) => void
}) {
  const [showPreview, display] = useState(false)
  const [planning, plan] = useState(false)
  const [custom, customize] = useState(false)
  const [preview, set] = useState<Preview>()
  const [approved, approve] = useState(false)
  const [label, filter] = useState("")
  const [problem, error] = useState("")
  const [loading, load] = useState(false)
  const [pause, ask] = useState(false)
  const today = Date.parse(dayAt(data.now, data.zone))
  const past = (days: number) => new Date(today - days * 86400000).toISOString().slice(0, 10)
  const [start, from] = useState(past(30)),
    [end, until] = useState(past(1))
  const first = firstPreviewDay(data.now, data.zone)
  function clear() {
    set(undefined)
    approve(false)
    error("")
    filter("")
  }
  async function simulate() {
    clear()
    load(true)
    try {
      set(
        await workerJson<Preview>(
          api,
          "/api/order-merge",
          sendJson("POST", { action: "preview", start, end, revision: data.revision })
        )
      )
    } catch (e) {
      error(
        e instanceof WorkerError && e.code === "history"
          ? "Choose a start date in the last 60 days."
          : "Check the dates and order access, then try again."
      )
    } finally {
      load(false)
    }
  }
  const matches = preview?.items.filter((r) => !label || r.status === label) ?? []
  const settings = data.settings
  const checks = [
    { label: "Warehouse and access verified", passed: settings.warehouse && !data.missing.length },
    { label: "Combined labels supported", passed: settings.shipping },
    { label: "Other merge apps paused", passed: settings.otherApps },
    { label: "Sales and returns checked", passed: settings.integrations }
  ]
  const canActivate = ready(settings) && !data.missing.length
  const date = (d: string) =>
    new Date(d + "T00:00:00Z").toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" })
  const mode = (
    <Card>
      <div className="between">
        <h2>Merge mode</h2>
        <s-badge tone={data.active ? "success" : "info"}>{data.active ? "Automatic" : "Review"}</s-badge>
      </div>
      {data.active ? (
        <div className="between">
          <div className="fill">
            <strong>Merge automatically</strong>
            <p className="muted">Only new orders enter the queue. We check each order again before merging.</p>
          </div>
          <s-button disabled={!data.owner} onClick={() => ask(true)}>
            Pause automation
          </s-button>
        </div>
      ) : (
        <s-choice-list
          name="merge-mode"
          label="Merge mode"
          labelAccessibilityVisibility="exclusive"
          values={[planning ? "automatic" : "review"]}
          onChange={(e) => {
            plan(e.currentTarget.values[0] === "automatic")
          }}
        >
          <s-choice value="review">
            Review each suggestion<s-text slot="details">You choose which orders to merge.</s-text>
          </s-choice>
          <s-choice value="automatic" disabled={!data.owner || busy || Boolean(data.missing.length)}>
            Merge automatically
            <s-text slot="details">Preview past orders first. Automation stays off until you confirm.</s-text>
          </s-choice>
        </s-choice-list>
      )}
      {planning && (
        <s-text color="subdued">Select Preview results to review your settings before turning on automation.</s-text>
      )}
      {pause && (
        <s-banner tone="warning" heading="Pause automation?">
          Pending starts will stop. Packing, tracking and recovery stay available.
          <s-button slot="secondary-actions" onClick={() => run({ action: "pause" })}>
            Confirm pause
          </s-button>
          <s-button slot="secondary-actions" onClick={() => ask(false)}>
            Keep running
          </s-button>
        </s-banner>
      )}
    </Card>
  )
  if (!showPreview) {
    return (
      <SettingsView
        api={api}
        data={data}
        busy={busy}
        save={save}
        timing={{ mode, edit: () => edit("Rules"), preview: () => display(true) }}
      />
    )
  }
  return (
    <div className="stack">
      <div className="row">
        <s-button
          icon="arrow-left"
          accessibilityLabel="Back to automation"
          variant="tertiary"
          disabled={loading}
          onClick={() => {
            clear()
            display(false)
          }}
        />
        <h2 className="view-title">Preview automation</h2>
      </div>
      <div className="split">
        <div className="stack">
          <s-banner tone="info" heading="Preview only">
            Check past orders without placing holds, sending emails or issuing refunds.
          </s-banner>
          <Card>
            <div className="stack">
              <div className="between">
                <h2>{start && end ? date(start) + " – " + date(end) : "Choose dates"}</h2>
                {preview && (
                  <s-link
                    onClick={() =>
                      download("merge-preview", [
                        ["Orders", "Decision", "Reason"],
                        ...preview.items.map((r) => [names(r.orders), r.status, r.reason])
                      ])
                    }
                  >
                    Download results
                  </s-link>
                )}
              </div>
              <div className="between">
                <div className="row">
                  {[7, 30, 60].map((days) => (
                    <s-button
                      key={days}
                      disabled={loading}
                      aria-pressed={!custom && start === past(days) && end === past(1)}
                      variant={!custom && start === past(days) && end === past(1) ? "secondary" : "tertiary"}
                      onClick={() => {
                        clear()
                        customize(false)
                        from(past(days))
                        until(past(1))
                      }}
                    >
                      {days} days
                    </s-button>
                  ))}
                </div>
                <s-button
                  icon="calendar"
                  disabled={loading}
                  aria-pressed={custom}
                  variant={custom ? "secondary" : "tertiary"}
                  onClick={() => customize(true)}
                >
                  Custom
                </s-button>
              </div>
              {custom && (
                <div className="duo">
                  <s-date-field
                    label="From"
                    disabled={loading}
                    allow={first + "--"}
                    value={start}
                    onChange={(e) => {
                      clear()
                      from(e.currentTarget.value)
                    }}
                  />
                  <s-date-field
                    label="Through"
                    disabled={loading}
                    allow={first + "--"}
                    value={end}
                    onChange={(e) => {
                      clear()
                      until(e.currentTarget.value)
                    }}
                  />
                </div>
              )}
              {!preview && (
                <div className="between">
                  <span className="muted">{data.zone}</span>
                  <s-button
                    variant="primary"
                    loading={loading}
                    disabled={
                      !start || !end || start < first || start > end || !data.owner || busy || !!data.missing.length
                    }
                    onClick={() => void simulate()}
                  >
                    Run preview
                  </s-button>
                </div>
              )}
              {start && start < first && <s-banner tone="warning">Choose a start date in the last 60 days.</s-banner>}
              {start > end && <s-banner tone="warning">Choose an end date on or after the start date.</s-banner>}
              {problem && <s-banner tone="warning">{problem}</s-banner>}
              {preview && (
                <>
                  {preview.partial && (
                    <s-banner tone="warning">
                      Shopify returned an incomplete order list. Try a shorter period before activating.
                    </s-banner>
                  )}
                  <div className="stats">
                    {categories.map((key, i) => {
                      const groups = preview.items.filter((it) => it.status === key)
                      const count = groups.length
                      const pc = (100 * count) / Math.max(1, preview.items.length)
                      const color = ["#23845b", "#b46a00", "#687182"][i]
                      return (
                        <button
                          key={key}
                          type="button"
                          style={{ background: color + "0c" }}
                          aria-pressed={key === label}
                          onClick={() => filter(label === key ? "" : key)}
                        >
                          <div className="row">
                            <s-icon type={decisionIcons[i]} tone={decisionTone(key)} />
                            <b className="fill">{key}</b>
                            <s-icon type="chevron-right" color="subdued" />
                          </div>
                          <span className="between">
                            <strong>{count}</strong>
                            {pc.toFixed(1)}%
                          </span>
                          <span className="meter">
                            <div style={{ background: color, width: pc + "%" }} />
                          </span>
                          <span className="muted">
                            {
                              [
                                groups.flatMap((g) => g.orders).length +
                                  " orders in " +
                                  count +
                                  (count === 1 ? " group" : " groups"),
                                "Check picking status",
                                "Failed required checks"
                              ][i]
                            }
                          </span>
                        </button>
                      )
                    })}
                  </div>
                  <div className="between">
                    <strong>
                      {matches.length} {matches.length === 1 ? "group" : "groups"}
                    </strong>
                    <FilterMenu
                      id="preview-decision"
                      label="Outcome"
                      icon="filter"
                      value={label || "All outcomes"}
                      options={["All outcomes", ...categories]}
                      change={(v) => filter(v === "All outcomes" ? "" : v)}
                    />
                  </div>
                  {matches.length ? (
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Orders</th>
                          <th>Decision</th>
                          <th>Reason</th>
                        </tr>
                      </thead>
                      <tbody>
                        {matches.map((r) => (
                          <tr key={r.orders.map((o) => o.id).join(",")}>
                            <td>
                              <OrderLinks orders={r.orders} />
                            </td>
                            <td>
                              <s-badge tone={decisionTone(r.status)}>{r.status}</s-badge>
                            </td>
                            <td>
                              <OrderText text={r.reason} orders={r.orders} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <p>{label ? "No groups have this outcome." : "No groups matched. Try a longer period."}</p>
                  )}
                  <small className="muted">
                    {preview.count} orders checked. Picking and routing history may be incomplete.
                  </small>
                </>
              )}
            </div>
          </Card>
          {preview && !data.active && canActivate && !preview.partial && !!preview.preview && (
            <div className="between">
              <Check label="I reviewed the results. Start with new orders only." checked={approved} change={approve} />
              <s-button
                variant="primary"
                disabled={!approved || !data.owner || busy}
                onClick={() => run({ action: "activate", preview: preview.preview })}
              >
                Turn on automation
              </s-button>
            </div>
          )}
        </div>
        <div className="stack">
          <Card>
            <div className="between">
              <h2>Before activation</h2>
              <s-badge tone={canActivate ? "success" : "warning"}>{canActivate ? "Passed" : "Check setup"}</s-badge>
            </div>
            {checks.map((c) => (
              <div key={c.label} className="checkline">
                <s-icon type={c.passed ? "check-circle" : "alert-circle"} tone={c.passed ? "success" : "warning"} />
                {c.label}
              </div>
            ))}
            <s-divider />
            {canActivate ? (
              <s-link onClick={() => edit("Setup")}>View setup checks</s-link>
            ) : (
              <s-button onClick={() => edit("Setup")}>Complete setup</s-button>
            )}
          </Card>
          <Card heading="Proposed settings">
            <Pair label="Timing">
              {settings.timing === "delay"
                ? settings.minutes + " min"
                : settings.timing[0]?.toUpperCase() + settings.timing.slice(1)}
            </Pair>
            <Pair label="Maximum age">{settings.age ? settings.age + " hr" : "Off"}</Pair>
            <Pair label="Shipping refunds">{settings.refund === "keep" ? "Off" : "After dispatch"}</Pair>
            <Pair label="Merge email">{settings.send ? "On" : "Off"}</Pair>
            <s-link onClick={() => edit("Overview")}>Edit settings</s-link>
          </Card>
        </div>
      </div>
    </div>
  )
}
