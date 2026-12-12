import type { Api } from "@shopify/ui-extensions/admin.app.home.render"
import { useEffect, useState } from "preact/hooks"
import type { Translate } from "../../../shared/PackPriceTable"
import { connectSyncWorker } from "../../../shared/syncWorker"
import {
  addDays,
  isIsoDate,
  localDate,
  parseVacation,
  type Vacation,
  type VacationDates,
  vacationErrors,
  type VacationPhase,
  vacationPhase
} from "../../../shared/vacation"
import {
  clearVacation,
  enableShipDates,
  fetchVacationSettings,
  saveVacation,
  type VacationSettings
} from "./vacationApi"

type Draft = VacationDates

const emptyDraft: Draft = { startsOn: "", endsOn: "", shipsOn: "" }

const datesOf = ({ startsOn, endsOn, shipsOn }: Vacation): Draft => ({ startsOn, endsOn, shipsOn })

const fields = ["startsOn", "endsOn", "shipsOn"] as const

/**
 * The Vacation page: the store's days away and the day their orders ship. While it's away, checkout adds that day to
 * each shipping option, and the sync Worker emails each order. See docs/vacation.md.
 */
export function VacationPage({ api }: { api: Api }) {
  const t: Translate = (key, options) => api.i18n.translate(`vacation.${key}`, options)
  /** Dates are calendar days, so they're formatted as written, in UTC, whatever the admin's own time zone. */
  const day = (iso: string) =>
    api.i18n.formatDate(new Date(`${iso}T00:00:00Z`), { dateStyle: "medium", timeZone: "UTC" })

  /** The settings, and today's date in the store's time zone when they loaded. */
  const [settings, setSettings] = useState<VacationSettings & { today: string }>()
  const [loadFailed, setLoadFailed] = useState(false)
  const [connectFailed, setConnectFailed] = useState(false)
  const [reloads, setReloads] = useState(0)
  const [draft, setDraft] = useState<Draft>(emptyDraft)
  /** Errors show once staff try to save, and follow their edits after that. */
  const [checked, setChecked] = useState(false)
  const [busy, setBusy] = useState(false)

  const saved: Draft = settings?.vacation ? datesOf(settings.vacation) : emptyDraft

  useEffect(() => {
    let current = true
    api.loading(true)
    void fetchVacationSettings(api.query)
      .then((loaded) => {
        if (current) {
          setSettings({ ...loaded, today: localDate(new Date(), loaded.timeZone) })
          setDraft(loaded.vacation ? datesOf(loaded.vacation) : emptyDraft)
          setChecked(false)
          setLoadFailed(false)
        }
      })
      .catch(() => current && setLoadFailed(true))
      .finally(() => api.loading(false))
    // The Worker sends the vacation email, so it needs the store's token, as on the Offers page.
    void connectSyncWorker(api.auth.idToken)
      .then(() => current && setConnectFailed(false))
      .catch(() => current && setConnectFailed(true))
    return () => {
      current = false
    }
  }, [api, reloads])

  if (loadFailed) {
    return (
      <s-page heading={t("heading")}>
        <s-banner tone="critical" heading={t("loadFailed.heading")}>
          {t("loadFailed.body")}
          <s-button slot="secondary-actions" onClick={() => setReloads((count) => count + 1)}>
            {t("tryAgain")}
          </s-button>
        </s-banner>
      </s-page>
    )
  }
  if (!settings) {
    return <s-page heading={t("heading")} />
  }

  const phase = settings.vacation ? vacationPhase(settings.vacation, settings.today) : undefined
  const ahead = phase === "upcoming" || phase === "away"
  const { shipDates } = settings
  const errors = checked ? vacationErrors(draft) : {}

  function setDate(field: keyof Draft, value: string) {
    setDraft((current) => {
      const next = { ...current, [field]: value }
      // Most stores ship the day they're back, so the last day away suggests the next day until staff pick one.
      if (field === "endsOn" && isIsoDate(value) && !current.shipsOn) {
        next.shipsOn = addDays(value, 1)
      }
      return next
    })
  }

  async function save() {
    if (!settings) {
      return
    }
    setChecked(true)
    if (Object.keys(vacationErrors(draft)).length > 0) {
      throw new Error(t("errors.summary"))
    }
    // The page sets only the dates for now; the rest keeps what's saved, or the defaults.
    const vacation = parseVacation({ ...settings.vacation, version: 1, timeZone: settings.timeZone, ...draft })
    if (!vacation) {
      throw new Error(t("errors.summary"))
    }
    await saveVacation(api.query, settings, vacation)
    api.toast.show(t("saved"))
    setReloads((count) => count + 1)
  }

  async function run(action: () => Promise<void>, done: string) {
    setBusy(true)
    try {
      await action()
      api.toast.show(t(done))
      setReloads((count) => count + 1)
    } catch {
      api.toast.show(t("actionFailed"), { isError: true })
    } finally {
      setBusy(false)
    }
  }

  /** One line on where a saved vacation stands. */
  function statusLine(vacation: Vacation, at: VacationPhase) {
    switch (at) {
      case "upcoming":
        return t("status.upcoming", { start: day(vacation.startsOn), ships: day(vacation.shipsOn) })
      case "away":
        return t("status.away", { end: day(vacation.endsOn), ships: day(vacation.shipsOn) })
      case "over":
        return t("status.over", { end: day(vacation.endsOn) })
    }
  }

  return (
    <s-page heading={t("heading")}>
      {ahead ? (
        <s-button
          slot="secondary-actions"
          loading={busy}
          onClick={() => void run(() => clearVacation(api.query, settings), "cleared")}
        >
          {t("turnOff")}
        </s-button>
      ) : null}
      {ahead && settings.deliveryDatesEnabled ? (
        <s-banner tone="warning" heading={t("deliveryDates.heading")}>
          {t("deliveryDates.body")}
          <s-button slot="secondary-actions" href="shopify://admin/settings/shipping">
            {t("deliveryDates.action")}
          </s-button>
        </s-banner>
      ) : null}
      {ahead && shipDates && !shipDates.enabled ? (
        <s-banner tone="warning" heading={t("shipDatesOff.heading")}>
          {t("shipDatesOff.body")}
          <s-button
            slot="secondary-actions"
            loading={busy}
            onClick={() => void run(() => enableShipDates(api.query, shipDates), "shipDatesOn")}
          >
            {t("shipDatesOff.action")}
          </s-button>
        </s-banner>
      ) : null}
      {connectFailed ? (
        <s-banner tone="warning" heading={t("connect.heading")}>
          {t("connect.body")}
          <s-button slot="secondary-actions" onClick={() => setReloads((count) => count + 1)}>
            {t("tryAgain")}
          </s-button>
        </s-banner>
      ) : null}
      <s-form
        onSubmit={(event) => event.waitUntil?.(save())}
        onReset={() => {
          setDraft(saved)
          setChecked(false)
        }}
      >
        <s-section heading={t("dates.heading")}>
          <s-stack gap="base">
            <s-paragraph>
              {settings.vacation && phase ? statusLine(settings.vacation, phase) : t("status.none")}
            </s-paragraph>
            <s-grid gridTemplateColumns="@container (inline-size > 560px) 1fr 1fr 1fr, 1fr" gap="base">
              {fields.map((field) => (
                <s-date-field
                  key={field}
                  name={field}
                  label={t(`dates.${field}`)}
                  value={draft[field]}
                  defaultValue={saved[field]}
                  error={errors[field] ? t(`errors.${errors[field]}`) : undefined}
                  onChange={(event) => setDate(field, event.currentTarget.value)}
                />
              ))}
            </s-grid>
          </s-stack>
        </s-section>
      </s-form>
      <s-section heading={t("away.heading")}>
        <s-unordered-list>
          <s-list-item>{t("away.checkout")}</s-list-item>
          <s-list-item>{t("away.email")}</s-list-item>
        </s-unordered-list>
      </s-section>
    </s-page>
  )
}
