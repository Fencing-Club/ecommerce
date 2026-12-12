// Back in stock: how many shoppers wait for each item, sending alerts now, every request with how it went, and how
// alerts are paced. See docs/back-in-stock.md.
import { useEffect, useRef, useState } from "preact/hooks"
import type { Translate } from "../../../shared/PackPriceTable"
import {
  isValidAlertsPerUnit,
  isValidHoursBetweenRounds,
  isValidMinimumStock,
  type RestockSettings,
  restockLimits
} from "../../../shared/restockSettings"
import type { AdminApi } from "../adminApi"
import { EmailCard } from "../emails/EmailCard"
import { SaveBar } from "../SaveBar"
import {
  type Demand,
  deleteRequest,
  exportRequests,
  fetchItems,
  type Item,
  loadOverview,
  loadRequests,
  type Overview,
  type RequestStatus,
  type RestockRequest,
  saveRestockSettings,
  sendNow
} from "./restockApi"

const saveBarId = "restock-save-bar"
const sendModalId = "send-now"
const deleteModalId = "delete-request"
const searchDelayMs = 400
const statuses = ["waiting", "sent", "failed"] as const satisfies readonly RequestStatus[]

const statusTones: Record<RequestStatus, "info" | "success" | "critical"> = {
  waiting: "info",
  sending: "info",
  sent: "success",
  failed: "critical"
}

/** The settings form as typed, before it's checked. */
type SettingsDraft = {
  enabled: boolean
  minimumStock: string
  rounds: boolean
  alertsPerUnit: string
  hoursBetweenRounds: string
}

const toDraft = (settings: RestockSettings): SettingsDraft => ({
  enabled: settings.enabled,
  minimumStock: String(settings.minimumStock),
  rounds: settings.alertsPerUnit !== null,
  alertsPerUnit: String(settings.alertsPerUnit ?? 1),
  hoursBetweenRounds: String(settings.hoursBetweenRounds)
})

/** The settings a draft holds, or null while any field is out of range. */
function fromDraft(draft: SettingsDraft, saved: RestockSettings): RestockSettings | null {
  const minimumStock = Number(draft.minimumStock)
  const alertsPerUnit = draft.rounds ? Number(draft.alertsPerUnit) : null
  // Hours only matter in rounds, so a shop sending to everyone keeps the hours it had.
  const hoursBetweenRounds = draft.rounds ? Number(draft.hoursBetweenRounds) : saved.hoursBetweenRounds
  if (
    !isValidMinimumStock(minimumStock) ||
    !isValidAlertsPerUnit(alertsPerUnit) ||
    !isValidHoursBetweenRounds(hoursBetweenRounds)
  ) {
    return null
  }
  return { enabled: draft.enabled, minimumStock, alertsPerUnit, hoursBetweenRounds }
}

const sameSettings = (a: RestockSettings, b: RestockSettings) =>
  a.enabled === b.enabled &&
  a.minimumStock === b.minimumStock &&
  a.alertsPerUnit === b.alertsPerUnit &&
  a.hoursBetweenRounds === b.hoursBetweenRounds

export function RestockPage({ api }: { api: AdminApi }) {
  const t: Translate = (key, options) => api.i18n.translate(key, options)
  const number = (value: number) => api.i18n.formatNumber(value)
  const date = (value: string) => api.i18n.formatDate(new Date(value), { dateStyle: "medium" })
  const [overview, setOverview] = useState<Overview>()
  const [loadFailed, setLoadFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [items, setItems] = useState<ReadonlyMap<string, Item | null>>(new Map())
  const [draft, setDraft] = useState<SettingsDraft>()
  const [savingSettings, setSavingSettings] = useState(false)
  const [pendingSend, setPendingSend] = useState<Demand>()
  const [sending, setSending] = useState(false)
  const [exporting, setExporting] = useState(false)
  const sendModalRef = useRef<HTMLElementTagNameMap["s-modal"]>(null)

  // Requests: a page at a time, newest first. `cursors` holds where each page so far starts.
  const [statusFilter, setStatusFilter] = useState<RequestStatus>()
  const [searchText, setSearchText] = useState("")
  const [email, setEmail] = useState("")
  const [cursors, setCursors] = useState<(number | undefined)[]>([undefined])
  const [requestPage, setRequestPage] = useState<{ requests: RestockRequest[]; more: boolean }>()
  const [requestsFailed, setRequestsFailed] = useState(false)
  const [requestsVersion, setRequestsVersion] = useState(0)
  const [pendingDelete, setPendingDelete] = useState<RestockRequest>()
  const [deleting, setDeleting] = useState(false)
  const deleteModalRef = useRef<HTMLElementTagNameMap["s-modal"]>(null)

  const settings = overview && draft ? fromDraft(draft, overview.settings) : null
  const settingsDirty = Boolean(overview && draft && !(settings && sameSettings(settings, overview.settings)))

  useEffect(() => {
    let current = true
    api.loading(true)
    loadOverview(api)
      .then((found) => {
        if (current) {
          setOverview(found)
          setDraft(toDraft(found.settings))
          setLoadFailed(false)
        }
      })
      .catch(() => current && setLoadFailed(true))
      .finally(() => api.loading(false))
    return () => {
      current = false
    }
  }, [api, attempt])

  // A search runs a moment after staff stop typing, from the first page.
  useEffect(() => {
    const timer = setTimeout(() => {
      setEmail(searchText.trim().toLowerCase())
      setCursors([undefined])
    }, searchDelayMs)
    return () => clearTimeout(timer)
  }, [searchText])

  const cursor = cursors.at(-1)
  useEffect(() => {
    let current = true
    loadRequests(api, { status: statusFilter, email: email || undefined }, cursor)
      .then((page) => {
        if (current) {
          setRequestPage(page)
          setRequestsFailed(false)
        }
      })
      .catch(() => current && setRequestsFailed(true))
    return () => {
      current = false
    }
  }, [api, statusFilter, email, cursor, requestsVersion])

  // Shopify's word on each item the page names, loaded once. A variant deleted since is kept as null.
  const missing = [
    ...(overview?.variants.map(({ variantId }) => variantId) ?? []),
    ...(requestPage?.requests.map(({ variantId }) => variantId) ?? [])
  ].filter((id) => !items.has(id))
  const missingKey = [...new Set(missing)].sort().join(" ")
  useEffect(() => {
    if (!missingKey) {
      return
    }
    const ids = missingKey.split(" ")
    fetchItems(api, ids)
      .then((found) =>
        setItems((current) => new Map([...current, ...ids.map((id) => [id, found.get(id) ?? null] as const)]))
      )
      .catch(() => undefined)
  }, [api, missingKey])

  useEffect(() => {
    if (settingsDirty) {
      api.saveBar.show(saveBarId)
    } else {
      api.saveBar.hide(saveBarId)
    }
  }, [api, settingsDirty])
  useEffect(() => () => api.saveBar.hide(saveBarId), [api])

  const failed = () => api.toast.show(t("restock.failed"), { isError: true })

  async function saveSettings() {
    if (!overview || !settings) {
      api.toast.show(t("restock.settings.fixErrors"), { isError: true })
      return
    }
    setSavingSettings(true)
    try {
      const saved = await saveRestockSettings(api, settings)
      setOverview({ ...overview, settings: saved })
      setDraft(toDraft(saved))
      api.toast.show(t("restock.settings.saved"))
    } catch {
      failed()
    } finally {
      setSavingSettings(false)
    }
  }

  async function confirmSend() {
    if (!pendingSend) {
      return
    }
    setSending(true)
    try {
      const result = await sendNow(api, pendingSend.variantId)
      sendModalRef.current?.hideOverlay()
      if (result.held) {
        api.toast.show(t(`restock.send.held.${result.held}`), { isError: true })
      } else if (result.sent === 0 && result.failed === 0) {
        api.toast.show(t("restock.send.none"), { isError: true })
      } else {
        api.toast.show(
          result.failed > 0
            ? t("restock.send.someFailed", { count: result.sent, failed: result.failed })
            : t("restock.send.sent", { count: result.sent })
        )
      }
      setAttempt((count) => count + 1)
      setRequestsVersion((count) => count + 1)
    } catch {
      failed()
    } finally {
      setSending(false)
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) {
      return
    }
    setDeleting(true)
    try {
      await deleteRequest(api, pendingDelete.id)
      deleteModalRef.current?.hideOverlay()
      api.toast.show(t("restock.requests.deleted"))
      setAttempt((count) => count + 1)
      setRequestsVersion((count) => count + 1)
    } catch {
      failed()
    } finally {
      setDeleting(false)
    }
  }

  async function exportCsv() {
    setExporting(true)
    try {
      const { name, file } = await exportRequests(api)
      const link = document.createElement("a")
      link.href = URL.createObjectURL(file)
      link.download = name
      link.click()
      URL.revokeObjectURL(link.href)
    } catch {
      failed()
    } finally {
      setExporting(false)
    }
  }

  const stockText = (item: Item) => (item.stock === null ? t("restock.demand.untracked") : number(item.stock))

  const itemName = (variantId: string) => {
    const item = items.get(variantId)
    if (!item) {
      return t("restock.item.unknown")
    }
    return item.variantTitle === "Default Title" ? item.productTitle : `${item.productTitle}, ${item.variantTitle}`
  }

  if (!overview || !draft) {
    return (
      <s-page heading={t("restock.heading")}>
        {loadFailed ? (
          <s-banner tone="critical" heading={t("restock.loadFailed")}>
            <s-button slot="secondary-actions" onClick={() => setAttempt((count) => count + 1)}>
              {t("tryAgain")}
            </s-button>
          </s-banner>
        ) : null}
      </s-page>
    )
  }

  const { counts } = overview
  const total = counts.waiting + counts.sending + counts.sent + counts.failed

  return (
    <s-page heading={t("restock.heading")}>
      <s-button slot="secondary-actions" onClick={() => void exportCsv()} loading={exporting} disabled={total === 0}>
        {t("restock.export")}
      </s-button>

      <SaveBar
        id={saveBarId}
        t={t}
        saving={savingSettings}
        onSave={() => void saveSettings()}
        onDiscard={() => setDraft(toDraft(overview.settings))}
      />

      <s-stack gap="base">
        {overview.sender?.verified ? null : (
          <s-banner tone="warning" heading={t("emails.editor.noSender.heading")}>
            {t("emails.editor.noSender.body")}
            <s-button slot="secondary-actions" href="/settings">
              {t("emails.editor.noSender.action")}
            </s-button>
          </s-banner>
        )}

        <s-section padding="base" accessibilityLabel={t("restock.metrics.label")}>
          <s-grid gridTemplateColumns="1fr auto 1fr auto 1fr" gap="small">
            <Metric label={t("restock.metrics.waiting")} value={number(counts.waiting + counts.sending)} />
            <s-divider direction="block" />
            <Metric label={t("restock.metrics.sent")} value={number(counts.sent)} />
            <s-divider direction="block" />
            <Metric label={t("restock.metrics.failed")} value={number(counts.failed)} />
          </s-grid>
        </s-section>

        <s-section heading={t("restock.demand.heading")}>
          {overview.variants.length === 0 ? (
            <s-paragraph color="subdued">{t("restock.demand.empty")}</s-paragraph>
          ) : (
            <s-table>
              <s-table-header-row>
                <s-table-header listSlot="primary">{t("restock.demand.item")}</s-table-header>
                <s-table-header format="numeric">{t("restock.demand.waiting")}</s-table-header>
                <s-table-header format="numeric">{t("restock.demand.forSale")}</s-table-header>
                <s-table-header>{t("restock.demand.since")}</s-table-header>
                <s-table-header>
                  <s-text accessibilityVisibility="exclusive">{t("restock.demand.actions")}</s-text>
                </s-table-header>
              </s-table-header-row>
              <s-table-body>
                {overview.variants.map((demand) => {
                  const item = items.get(demand.variantId)
                  return (
                    <s-table-row key={demand.variantId}>
                      <s-table-cell>
                        <s-stack direction="inline" gap="small" alignItems="center">
                          <s-thumbnail src={item?.imageUrl ?? undefined} alt="" size="small-200" />
                          <s-text>{itemName(demand.variantId)}</s-text>
                        </s-stack>
                      </s-table-cell>
                      <s-table-cell>{number(demand.waiting)}</s-table-cell>
                      <s-table-cell>{item ? stockText(item) : ""}</s-table-cell>
                      <s-table-cell>{date(demand.since)}</s-table-cell>
                      <s-table-cell>
                        <s-button
                          commandFor={sendModalId}
                          command="--show"
                          disabled={!overview.sender?.verified}
                          accessibilityLabel={t("restock.send.label", { item: itemName(demand.variantId) })}
                          onClick={() => setPendingSend(demand)}
                        >
                          {t("restock.send.button")}
                        </s-button>
                      </s-table-cell>
                    </s-table-row>
                  )
                })}
              </s-table-body>
            </s-table>
          )}
        </s-section>

        <s-section heading={t("restock.settings.heading")}>
          <s-stack gap="base">
            <s-switch
              label={t("restock.settings.enabled")}
              details={t("restock.settings.enabledDetails")}
              checked={draft.enabled}
              onChange={(event) => setDraft({ ...draft, enabled: event.currentTarget.checked })}
            />
            <s-number-field
              label={t("restock.settings.minimumStock")}
              details={t("restock.settings.minimumStockDetails")}
              value={draft.minimumStock}
              min={restockLimits.minimumStock.min}
              max={restockLimits.minimumStock.max}
              step={1}
              inputMode="numeric"
              error={
                isValidMinimumStock(Number(draft.minimumStock))
                  ? undefined
                  : t("restock.settings.wholeNumber", restockLimits.minimumStock)
              }
              onInput={(event) => setDraft({ ...draft, minimumStock: event.currentTarget.value })}
            />
            <s-choice-list
              label={t("restock.settings.pace")}
              values={[draft.rounds ? "rounds" : "all"]}
              onChange={(event) => setDraft({ ...draft, rounds: event.currentTarget.values[0] === "rounds" })}
            >
              <s-choice value="all">{t("restock.settings.all")}</s-choice>
              <s-choice value="rounds">
                {t("restock.settings.rounds")}
                <s-text slot="details">{t("restock.settings.roundsDetails")}</s-text>
              </s-choice>
            </s-choice-list>
            {draft.rounds ? (
              <s-grid gridTemplateColumns="1fr 1fr" gap="base">
                <s-number-field
                  label={t("restock.settings.alertsPerUnit")}
                  value={draft.alertsPerUnit}
                  min={restockLimits.alertsPerUnit.min}
                  max={restockLimits.alertsPerUnit.max}
                  step={0.1}
                  inputMode="decimal"
                  error={
                    isValidAlertsPerUnit(Number(draft.alertsPerUnit))
                      ? undefined
                      : t("restock.settings.between", restockLimits.alertsPerUnit)
                  }
                  onInput={(event) => setDraft({ ...draft, alertsPerUnit: event.currentTarget.value })}
                />
                <s-number-field
                  label={t("restock.settings.hoursBetweenRounds")}
                  value={draft.hoursBetweenRounds}
                  min={restockLimits.hoursBetweenRounds.min}
                  max={restockLimits.hoursBetweenRounds.max}
                  step={1}
                  inputMode="numeric"
                  error={
                    isValidHoursBetweenRounds(Number(draft.hoursBetweenRounds))
                      ? undefined
                      : t("restock.settings.wholeNumber", restockLimits.hoursBetweenRounds)
                  }
                  onInput={(event) => setDraft({ ...draft, hoursBetweenRounds: event.currentTarget.value })}
                />
              </s-grid>
            ) : null}
          </s-stack>
        </s-section>

        <EmailCard api={api} t={t} kind="back-in-stock" />

        <s-section heading={t("restock.requests.heading")} padding="none">
          <s-table
            paginate
            hasPreviousPage={cursors.length > 1}
            hasNextPage={requestPage?.more ?? false}
            loading={!requestPage && !requestsFailed}
            onPreviousPage={() => setCursors(cursors.slice(0, -1))}
            onNextPage={() => {
              const last = requestPage?.requests.at(-1)
              if (last) {
                setCursors([...cursors, last.id])
              }
            }}
          >
            <s-grid slot="filters" gridTemplateColumns="1fr auto" gap="small-200" alignItems="center">
              <s-search-field
                label={t("restock.requests.search")}
                labelAccessibilityVisibility="exclusive"
                placeholder={t("restock.requests.search")}
                value={searchText}
                onInput={(event) => setSearchText(event.currentTarget.value)}
              />
              <s-select
                label={t("restock.requests.status")}
                labelAccessibilityVisibility="exclusive"
                value={statusFilter ?? "all"}
                onChange={(event) => {
                  setStatusFilter(statuses.find((status) => status === event.currentTarget.value))
                  setCursors([undefined])
                }}
              >
                <s-option value="all">{t("restock.requests.all")}</s-option>
                {statuses.map((status) => (
                  <s-option key={status} value={status}>
                    {t(`restock.status.${status}`)}
                  </s-option>
                ))}
              </s-select>
            </s-grid>
            <s-table-header-row>
              <s-table-header listSlot="primary">{t("restock.requests.email")}</s-table-header>
              <s-table-header listSlot="secondary">{t("restock.requests.item")}</s-table-header>
              <s-table-header listSlot="inline">{t("restock.requests.status")}</s-table-header>
              <s-table-header>{t("restock.requests.asked")}</s-table-header>
              <s-table-header>{t("restock.requests.result")}</s-table-header>
              <s-table-header>
                <s-text accessibilityVisibility="exclusive">{t("restock.requests.actions")}</s-text>
              </s-table-header>
            </s-table-header-row>
            <s-table-body>
              {(requestPage?.requests ?? []).map((row) => (
                <s-table-row key={row.id}>
                  <s-table-cell>{row.email}</s-table-cell>
                  <s-table-cell>{itemName(row.variantId)}</s-table-cell>
                  <s-table-cell>
                    <s-badge tone={statusTones[row.status]}>{t(`restock.status.${row.status}`)}</s-badge>
                  </s-table-cell>
                  <s-table-cell>{date(row.requestedAt)}</s-table-cell>
                  <s-table-cell>
                    {row.status === "sent" && row.sentAt
                      ? t("restock.requests.sentOn", { date: date(row.sentAt) })
                      : (row.failure ?? "")}
                  </s-table-cell>
                  <s-table-cell>
                    <s-button
                      variant="tertiary"
                      icon="delete"
                      commandFor={deleteModalId}
                      command="--show"
                      accessibilityLabel={t("restock.requests.delete", { email: row.email })}
                      onClick={() => setPendingDelete(row)}
                    />
                  </s-table-cell>
                </s-table-row>
              ))}
            </s-table-body>
          </s-table>
          {requestsFailed ? (
            <s-box padding="base">
              <s-banner tone="critical" heading={t("restock.requests.loadFailed")}>
                <s-button slot="secondary-actions" onClick={() => setRequestsVersion((count) => count + 1)}>
                  {t("tryAgain")}
                </s-button>
              </s-banner>
            </s-box>
          ) : null}
          {requestPage?.requests.length === 0 ? (
            <s-box padding="base">
              <s-paragraph color="subdued">
                {total === 0 ? t("restock.requests.none") : t("restock.requests.noMatches")}
              </s-paragraph>
            </s-box>
          ) : null}
        </s-section>
      </s-stack>

      <s-modal
        id={sendModalId}
        ref={sendModalRef}
        heading={t("restock.send.heading", {
          count: pendingSend?.waiting ?? 0,
          item: pendingSend ? itemName(pendingSend.variantId) : ""
        })}
      >
        <s-paragraph>{t("restock.send.body")}</s-paragraph>
        <s-button slot="primary-action" variant="primary" loading={sending} onClick={() => void confirmSend()}>
          {t("restock.send.confirm")}
        </s-button>
        <s-button slot="secondary-actions" commandFor={sendModalId} command="--hide">
          {t("restock.cancel")}
        </s-button>
      </s-modal>

      <s-modal id={deleteModalId} ref={deleteModalRef} heading={t("restock.requests.deleteHeading")}>
        <s-paragraph>
          {t("restock.requests.deleteBody", {
            email: pendingDelete?.email ?? "",
            item: pendingDelete ? itemName(pendingDelete.variantId) : ""
          })}
        </s-paragraph>
        <s-button
          slot="primary-action"
          variant="primary"
          tone="critical"
          loading={deleting}
          onClick={() => void confirmDelete()}
        >
          {t("restock.requests.deleteConfirm")}
        </s-button>
        <s-button slot="secondary-actions" commandFor={deleteModalId} command="--hide">
          {t("restock.cancel")}
        </s-button>
      </s-modal>
    </s-page>
  )
}

/** One figure in the counts row. */
function Metric({ label, value }: { label: string; value: string }) {
  return (
    <s-box paddingBlock="small-400" paddingInline="small-100">
      <s-grid gap="small-300">
        <s-text color="subdued">{label}</s-text>
        <s-text type="strong">{value}</s-text>
      </s-grid>
    </s-box>
  )
}
