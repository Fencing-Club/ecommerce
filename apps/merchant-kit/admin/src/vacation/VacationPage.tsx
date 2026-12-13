import type { ComponentChildren } from "preact"
import { useEffect, useRef, useState } from "preact/hooks"
import type { Translate } from "../../../shared/PackPriceTable"
import { connectSyncWorker } from "../../../shared/syncWorker"
import {
  addDays,
  isIsoDate,
  localDate,
  type Vacation,
  type VacationEmailPage,
  vacationPhase
} from "../../../shared/vacation"
import type { AdminApi } from "../adminApi"
import { EmailCard } from "../emails/EmailCard"
import { SaveBar } from "../SaveBar"
import {
  clearVacation,
  emailedVacation,
  emailsSent,
  enableCheckoutRule,
  enableShipDates,
  fetchVacationEmails,
  fetchVacationSettings,
  saveThemeDraws,
  saveVacation,
  type VacationSettings
} from "./vacationApi"
import {
  type DateField,
  type Draft,
  type DraftErrors,
  draftErrors,
  draftOf,
  emptyDraft,
  endedToday,
  sameDraft,
  vacationOf,
  withDate
} from "./vacationDraft"
import { VacationEmails } from "./VacationEmails"
import { noticeEditorUrl, type SetupStep, setupSteps, shipDateEditorUrl, type ThemePart } from "./vacationSetup"

const saveBarId = "vacation-save-bar"
const cancelModalId = "cancel-vacation"
const endModalId = "end-vacation"
const ordersUrl = "shopify://admin/orders"
const shippingUrl = "shopify://admin/settings/shipping"

/** The form's fields in the order they appear, which is the order Save moves focus through to the first error. */
const fieldOrder = ["startsOn", "endsOn", "shipsOn", "daysBefore"] as const

/** The settings, and today's date in the store's time zone when they loaded. */
type Loaded = VacationSettings & { today: string }

/** The store's time zone as people say it, such as "Pacific Time". */
function zoneName(timeZone: string) {
  const parts = new Intl.DateTimeFormat(undefined, { timeZone, timeZoneName: "longGeneric" }).formatToParts()
  return parts.find((part) => part.type === "timeZoneName")?.value ?? timeZone
}

/**
 * The Vacation page: the days the store is away, what happens to orders placed then, and the storefront notice, with a
 * setup guide for the parts staff turn on outside the app. See docs/vacation.md.
 */
export function VacationPage({ api }: { api: AdminApi }) {
  const t: Translate = (key, options) => api.i18n.translate(`vacation.${key}`, options)
  /** Dates are calendar days, so they're formatted as written, in UTC, whatever the admin's own time zone. */
  const day = (iso: string) =>
    api.i18n.formatDate(new Date(`${iso}T00:00:00Z`), { month: "short", day: "numeric", timeZone: "UTC" })

  const [loaded, setLoaded] = useState<Loaded>()
  const [loadFailed, setLoadFailed] = useState(false)
  const [connectFailed, setConnectFailed] = useState(false)
  const [reloads, setReloads] = useState(0)
  const [draft, setDraft] = useState<Draft>(emptyDraft)
  /** Whether staff chose to plan a vacation when the store has none coming. */
  const [planning, setPlanning] = useState(false)
  /** Errors show once staff try to save, and follow their edits after that. */
  const [checked, setChecked] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveFailed, setSaveFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  /** The emails the vacation under way or over sent, a page at a time, when it kept taking orders. */
  const [emails, setEmails] = useState<VacationEmailPage | "failed">()
  const [emailPage, setEmailPage] = useState(1)
  const [emailsLoading, setEmailsLoading] = useState(false)
  const cancelModal = useRef<HTMLElementTagNameMap["s-modal"]>(null)
  const endModal = useRef<HTMLElementTagNameMap["s-modal"]>(null)

  const vacation = loaded?.vacation ?? null
  const phase = loaded && vacation ? vacationPhase(vacation, loaded.today) : undefined
  /** The vacation still to come or under way. One that's over only shows how it went. */
  const active = phase && phase !== "over" ? vacation : null
  const editing = active !== null || planning
  const baseline = active ? draftOf(active) : emptyDraft
  const dirty = editing && !sameDraft(draft, baseline)

  useEffect(() => {
    let current = true
    api.loading(true)
    void Promise.all([
      fetchVacationSettings(api.query, (timeZone) => localDate(new Date(), timeZone))
        .then(async (settings) => {
          const today = localDate(new Date(), settings.timeZone)
          const emailedFrom = emailedVacation(settings.vacation, today)
          const sent = emailedFrom ? await fetchVacationEmails(api, emailedFrom, 1) : undefined
          if (current) {
            const upcoming = settings.vacation && vacationPhase(settings.vacation, today) !== "over"
            setLoaded({ ...settings, today })
            setEmails(sent)
            setEmailPage(1)
            setDraft(draftOf(upcoming ? settings.vacation : null))
            setPlanning(false)
            setChecked(false)
            setLoadFailed(false)
          }
        })
        .catch(() => {
          if (current) {
            setLoadFailed(true)
          }
        }),
      // The vacation email comes from the Worker, which needs the store's token to read its orders.
      connectSyncWorker(api.idToken, "")
        .then(() => current && setConnectFailed(false))
        .catch(() => current && setConnectFailed(true))
    ]).finally(() => api.loading(false))
    return () => {
      current = false
    }
  }, [api, reloads])

  // The admin's save bar shows while the form differs from what's saved, and keeps staff from leaving with it.
  useEffect(() => {
    if (dirty) {
      api.saveBar.show(saveBarId)
    } else {
      api.saveBar.hide(saveBarId)
    }
  }, [api, dirty])
  useEffect(() => () => api.saveBar.hide(saveBarId), [api])

  const reload = () => setReloads((count) => count + 1)

  /** Shows a page of the vacation's emails: another one, or the same one again after it failed. */
  async function showEmails(page: number) {
    const emailedFrom = loaded ? emailedVacation(loaded.vacation, loaded.today) : null
    if (!emailedFrom) {
      return
    }
    setEmailPage(page)
    setEmailsLoading(true)
    setEmails(await fetchVacationEmails(api, emailedFrom, page))
    setEmailsLoading(false)
  }

  const emailList = (timeZone: string) =>
    emails ? (
      <VacationEmails
        api={api}
        t={t}
        timeZone={timeZone}
        emails={emails}
        page={emailPage}
        loading={emailsLoading}
        onPage={(page) => void showEmails(page)}
      />
    ) : null

  if (loadFailed) {
    return (
      <s-page heading={t("heading")}>
        <s-banner tone="critical" heading={t("loadFailed.heading")}>
          <s-button slot="secondary-actions" onClick={reload}>
            {api.i18n.translate("tryAgain")}
          </s-button>
        </s-banner>
      </s-page>
    )
  }
  if (!loaded) {
    return <s-page heading={t("heading")} />
  }

  const errors: DraftErrors = checked ? draftErrors(draft, { today: loaded.today, savedStart: active?.startsOn }) : {}

  async function save() {
    if (!loaded) {
      return
    }
    setChecked(true)
    const found = draftErrors(draft, { today: loaded.today, savedStart: active?.startsOn })
    const first = fieldOrder.find((field) => found[field])
    if (first) {
      document.querySelector<HTMLElement>(`[name="${first}"]`)?.focus()
      return
    }
    const next = vacationOf(draft, loaded.timeZone)
    if (!next) {
      return
    }
    setSaving(true)
    try {
      await saveVacation(api.query, loaded, next)
      setSaveFailed(false)
      api.toast.show(t("saved"))
      reload()
    } catch {
      setSaveFailed(true)
    } finally {
      setSaving(false)
    }
  }

  function discard() {
    setDraft(baseline)
    setChecked(false)
    setSaveFailed(false)
    if (!active) {
      setPlanning(false)
    }
  }

  /** Runs an action that changes the store right away, then reloads what the page shows. */
  async function run(action: () => Promise<void>, done?: string, modal?: HTMLElementTagNameMap["s-modal"] | null) {
    setBusy(true)
    try {
      await action()
      modal?.hideOverlay()
      if (done) {
        api.toast.show(t(done))
      }
      reload()
    } catch {
      api.toast.show(t("actionFailed"), { isError: true })
    } finally {
      setBusy(false)
    }
  }

  const settings = loaded

  if (!editing) {
    return (
      <s-page heading={t("heading")}>
        {vacation && phase === "over" ? (
          <LastVacation
            api={api}
            t={t}
            day={day}
            settings={settings}
            vacation={vacation}
            emailsSent={emailsSent(vacation, emails)}
            emailList={emailList(settings.timeZone)}
            onPlan={() => setPlanning(true)}
          />
        ) : (
          <s-section accessibilityLabel={t("empty.heading")}>
            <s-empty-state heading={t("empty.heading")}>
              <s-icon slot="graphic" type="calendar" />
              <s-text slot="subheading">{t("empty.body")}</s-text>
              <s-button slot="primary-action" variant="primary" onClick={() => setPlanning(true)}>
                {t("empty.action")}
              </s-button>
            </s-empty-state>
          </s-section>
        )}
      </s-page>
    )
  }

  const keep = draft.orders === "keep"
  const datesSet = isIsoDate(draft.startsOn) && isIsoDate(draft.endsOn) && !errors.endsOn
  const back = datesSet ? addDays(draft.endsOn, 1) : ""
  const away = phase === "away"
  const steps = setupSteps({
    saved: active !== null,
    orders: draft.orders,
    theme: settings.theme,
    themeDraws: settings.themeDraws,
    deliveryDatesEnabled: settings.deliveryDatesEnabled
  })

  const dateError = (field: DateField) => {
    const error = errors[field]
    if (!error) {
      return undefined
    }
    const date = error === "beforeStart" ? draft.startsOn : draft.endsOn
    return t(`errors.${error}`, { date: isIsoDate(date) ? day(date) : "" })
  }

  const dateField = (field: DateField) => (
    <s-date-field
      key={field}
      name={field}
      label={t(`dates.${field}`)}
      value={draft[field]}
      disabled={field === "startsOn" && away}
      error={dateError(field)}
      onChange={(event) => setDraft((current) => withDate(current, field, event.currentTarget.value))}
    />
  )

  function datesHelp() {
    if (away && active) {
      return t("dates.started")
    }
    if (!datesSet) {
      return t("dates.pickHelp")
    }
    const values = { start: day(draft.startsOn), back: day(back), zone: zoneName(settings.timeZone) }
    return t(keep ? "dates.keepHelp" : "dates.pauseHelp", values)
  }

  function badge() {
    if (!active) {
      return null
    }
    if (!away) {
      return (
        <s-badge slot="accessory" tone="info">
          {t("badge.scheduled")}
        </s-badge>
      )
    }
    const paused = active.orders === "pause"
    return (
      <s-badge slot="accessory" tone={paused ? "warning" : "success"}>
        {t(paused ? "badge.paused" : "badge.away")}
      </s-badge>
    )
  }

  return (
    <s-page heading={t("heading")}>
      {badge()}
      {active ? (
        <s-button slot="secondary-actions" commandFor={away ? endModalId : cancelModalId} command="--show">
          {t(away ? "end.button" : "cancel.button")}
        </s-button>
      ) : null}
      <SaveBar id={saveBarId} t={api.i18n.translate} saving={saving} onSave={() => void save()} onDiscard={discard} />

      {saveFailed ? <s-banner tone="critical" heading={t("saveFailed.heading")} /> : null}
      {active?.orders === "keep" && settings.shipDates && !settings.shipDates.enabled ? (
        <s-banner tone="warning" heading={t("shipDatesOff.heading")}>
          {t("shipDatesOff.body")}
          <s-button
            slot="secondary-actions"
            loading={busy}
            onClick={() => {
              const { shipDates } = settings
              if (shipDates) {
                void run(() => enableShipDates(api.query, shipDates), "shipDatesOff.done")
              }
            }}
          >
            {t("shipDatesOff.action")}
          </s-button>
        </s-banner>
      ) : null}
      {active?.orders === "pause" && settings.checkoutRule && !settings.checkoutRule.enabled ? (
        <s-banner tone="warning" heading={t("ruleOff.heading")}>
          {t("ruleOff.body")}
          <s-button
            slot="secondary-actions"
            loading={busy}
            onClick={() => {
              const { checkoutRule } = settings
              if (checkoutRule) {
                void run(() => enableCheckoutRule(api.query, checkoutRule), "ruleOff.done")
              }
            }}
          >
            {t("ruleOff.action")}
          </s-button>
        </s-banner>
      ) : null}
      {connectFailed && keep && draft.email ? (
        <s-banner tone="warning" heading={t("connect.heading")}>
          {t("connect.body")}
          <s-button slot="secondary-actions" onClick={reload}>
            {api.i18n.translate("tryAgain")}
          </s-button>
        </s-banner>
      ) : null}

      {away && active ? (
        <>
          <WhileAway
            t={t}
            day={day}
            vacation={active}
            orders={settings.ordersWhileAway}
            emailsSent={emailsSent(active, emails)}
          />
          {emailList(settings.timeZone)}
        </>
      ) : null}

      <s-section heading={t("dates.heading")}>
        <s-stack gap="base">
          <s-query-container>
            <s-grid
              gridTemplateColumns={
                keep
                  ? "@container (inline-size > 560px) 1fr 1fr 1fr, 1fr"
                  : "@container (inline-size > 560px) 1fr 1fr, 1fr"
              }
              gap="base"
            >
              {dateField("startsOn")}
              {dateField("endsOn")}
              {keep ? dateField("shipsOn") : null}
            </s-grid>
          </s-query-container>
          <s-text color="subdued">{datesHelp()}</s-text>
        </s-stack>
      </s-section>

      <s-section heading={t("orders.heading")}>
        <s-choice-list
          name="orders"
          label={t("orders.heading")}
          labelAccessibilityVisibility="exclusive"
          values={[draft.orders]}
          onChange={(event) => {
            const [value] = event.currentTarget.values
            if (value === "keep" || value === "pause") {
              setDraft((current) => ({ ...current, orders: value }))
            }
          }}
        >
          <s-choice value="keep">
            {t("orders.keep")}
            <s-text slot="details">{t("orders.keepDetails")}</s-text>
          </s-choice>
          <s-choice value="pause">
            {t("orders.pause")}
            <s-text slot="details">{t("orders.pauseDetails")}</s-text>
          </s-choice>
        </s-choice-list>
      </s-section>

      <NoticeSection
        t={t}
        day={day}
        settings={settings}
        draft={draft}
        errors={errors}
        datesSet={datesSet}
        busy={busy}
        onChange={(change) => setDraft((current) => ({ ...current, ...change }))}
        onUseAppNotice={() => void run(() => saveThemeDraws(api.query, settings, "notice", false))}
      />

      <s-section heading={t("checkout.heading")}>
        {keep ? (
          <s-stack gap="base">
            <s-text color="subdued">{t("checkout.keepIntro")}</s-text>
            {datesSet && isIsoDate(draft.shipsOn) && !errors.shipsOn ? (
              <s-table>
                <s-table-header-row>
                  <s-table-header listSlot="primary">{t("checkout.rateHeader")}</s-table-header>
                  <s-table-header listSlot="inline" format="numeric">
                    {t("checkout.priceHeader")}
                  </s-table-header>
                </s-table-header-row>
                <s-table-body>
                  {[
                    {
                      rate: t("checkout.rate", { rate: t("checkout.sampleGround"), date: day(draft.shipsOn) }),
                      price: 8.4
                    },
                    {
                      rate: t("checkout.rate", { rate: t("checkout.sampleUps"), date: day(draft.shipsOn) }),
                      price: 12.15
                    },
                    {
                      rate: t("checkout.pickup", { rate: t("checkout.samplePickup"), date: day(draft.shipsOn) }),
                      price: 0
                    }
                  ].map(({ rate, price }) => (
                    <s-table-row key={rate}>
                      <s-table-cell>{rate}</s-table-cell>
                      <s-table-cell>
                        {price === 0
                          ? t("checkout.free")
                          : api.i18n.formatCurrency(price, { currency: settings.currencyCode })}
                      </s-table-cell>
                    </s-table-row>
                  ))}
                </s-table-body>
              </s-table>
            ) : null}
            <s-text color="subdued">{t("checkout.keepHelp")}</s-text>
          </s-stack>
        ) : (
          <s-stack gap="base">
            <s-text color="subdued">{t("checkout.pauseIntro")}</s-text>
            {datesSet ? (
              <s-banner tone="critical">
                {t("checkout.pauseMessage", { end: day(draft.endsOn), back: day(back) })}
              </s-banner>
            ) : null}
          </s-stack>
        )}
      </s-section>

      {keep ? (
        <EmailCard api={api} t={api.i18n.translate} kind="vacation">
          <s-checkbox
            name="email"
            label={t("email.label")}
            details={t("email.details")}
            checked={draft.email}
            onChange={(event) => {
              const { checked: email } = event.currentTarget
              setDraft((current) => ({ ...current, email }))
            }}
          />
        </EmailCard>
      ) : null}

      <SetupGuide
        api={api}
        t={t}
        day={day}
        steps={steps}
        settings={settings}
        draft={draft}
        away={away}
        busy={busy}
        onThemeDraws={(part, draws) => void run(() => saveThemeDraws(api.query, settings, part, draws))}
      />

      {active ? (
        <>
          <s-modal id={cancelModalId} ref={cancelModal} heading={t("cancel.heading")}>
            <s-paragraph>{t("cancel.body")}</s-paragraph>
            <s-button
              slot="primary-action"
              variant="primary"
              tone="critical"
              loading={busy}
              onClick={() => void run(() => clearVacation(api.query, settings), "cancel.done", cancelModal.current)}
            >
              {t("cancel.button")}
            </s-button>
            <s-button slot="secondary-actions" commandFor={cancelModalId} command="--hide">
              {t("keepVacation")}
            </s-button>
          </s-modal>
          <s-modal id={endModalId} ref={endModal} heading={t("end.heading")}>
            <s-paragraph>{t(active.orders === "pause" ? "end.pauseBody" : "end.keepBody")}</s-paragraph>
            <s-button
              slot="primary-action"
              variant="primary"
              tone="critical"
              loading={busy}
              onClick={() =>
                void run(
                  async () => {
                    const ended = endedToday(active, settings.today)
                    await (ended ? saveVacation(api.query, settings, ended) : clearVacation(api.query, settings))
                  },
                  "end.done",
                  endModal.current
                )
              }
            >
              {t("end.button")}
            </s-button>
            <s-button slot="secondary-actions" commandFor={endModalId} command="--hide">
              {t("keepVacation")}
            </s-button>
          </s-modal>
        </>
      ) : null}
    </s-page>
  )
}

type Day = (iso: string) => string

/** What's happened since the store left: orders placed, emails sent, and the day it's back. */
function WhileAway({
  t,
  day,
  vacation,
  orders,
  emailsSent
}: {
  t: Translate
  day: Day
  vacation: Vacation
  orders: number | null
  emailsSent: number | null
}) {
  const back = day(addDays(vacation.endsOn, 1))
  if (vacation.orders === "pause") {
    return (
      <s-section heading={t("away.heading")}>
        <s-stack gap="base">
          <s-paragraph>{t("away.paused", { back })}</s-paragraph>
          <s-stack direction="inline">
            <s-button href={ordersUrl} target="_top">
              {t("away.viewOrders")}
            </s-button>
          </s-stack>
        </s-stack>
      </s-section>
    )
  }
  const stats = [orders, emailsSent, back].filter((stat) => stat !== null).length
  return (
    <s-section heading={t("away.heading")}>
      <s-query-container>
        <s-grid
          gridTemplateColumns={`@container (inline-size > 400px) ${Array(stats).fill("1fr").join(" ")}, 1fr`}
          gap="base"
        >
          {orders === null ? null : (
            <s-stack gap="small-200">
              <s-text color="subdued">{t("away.orders")}</s-text>
              <s-heading>{String(orders)}</s-heading>
              <s-link href={ordersUrl} target="_top">
                {t("away.viewOrders")}
              </s-link>
            </s-stack>
          )}
          {emailsSent === null ? null : (
            <s-stack gap="small-200">
              <s-text color="subdued">{t("away.emails")}</s-text>
              <s-heading>{String(emailsSent)}</s-heading>
            </s-stack>
          )}
          <s-stack gap="small-200">
            <s-text color="subdued">{t("away.back")}</s-text>
            <s-heading>{back}</s-heading>
          </s-stack>
        </s-grid>
      </s-query-container>
    </s-section>
  )
}

/**
 * A vacation that has ended: how it went and the emails it sent, and a reminder to set back what staff changed before
 * leaving.
 */
function LastVacation(props: {
  api: AdminApi
  t: Translate
  day: Day
  settings: Loaded
  vacation: Vacation
  emailsSent: number | null
  emailList: ComponentChildren
  onPlan(): void
}) {
  const { api, t, day, settings, vacation, emailsSent, emailList, onPlan } = props
  const orders = settings.ordersWhileAway
  function outcome() {
    if (orders === null) {
      return emailsSent === null ? "" : t("last.emailed", { count: emailsSent })
    }
    return emailsSent === null
      ? api.i18n.translate("vacation.last.orders", { count: orders })
      : t("last.ordersEmailed", { count: orders, emailed: emailsSent })
  }
  const summary = [t("last.dates", { start: day(vacation.startsOn), end: day(vacation.endsOn) }), outcome()]
  return (
    <s-stack gap="base">
      {vacation.orders === "keep" && !settings.deliveryDatesEnabled ? (
        <s-banner tone="info" heading={t("back.heading")}>
          {t("back.body", { end: day(vacation.endsOn) })}
          <s-button slot="secondary-actions" href={shippingUrl} target="_top">
            {t("back.action")}
          </s-button>
        </s-banner>
      ) : null}
      <s-section heading={t("last.heading")}>
        <s-stack gap="base">
          <s-paragraph>{summary.filter(Boolean).join(" ")}</s-paragraph>
          <s-stack direction="inline" gap="small">
            <s-button variant="primary" onClick={onPlan}>
              {t("last.plan")}
            </s-button>
            {orders ? (
              <s-button href={ordersUrl} target="_top">
                {t("last.viewOrders")}
              </s-button>
            ) : null}
          </s-stack>
        </s-stack>
      </s-section>
      {emailList}
    </s-stack>
  )
}

/** The storefront notice's settings, with how it looks before and during the vacation. */
function NoticeSection(props: {
  t: Translate
  day: Day
  settings: Loaded
  draft: Draft
  errors: DraftErrors
  datesSet: boolean
  busy: boolean
  onChange(change: Partial<Draft>): void
  onUseAppNotice(): void
}) {
  const { t, day, settings, draft, errors, datesSet, busy, onChange, onUseAppNotice } = props
  const { theme } = settings
  const themeNotice = settings.themeDraws.notice
  const keep = draft.orders === "keep"
  const days = Number(draft.daysBefore)
  const values = {
    start: datesSet ? day(draft.startsOn) : "",
    end: datesSet ? day(draft.endsOn) : "",
    ships: isIsoDate(draft.shipsOn) ? day(draft.shipsOn) : "",
    back: datesSet ? day(addDays(draft.endsOn, 1)) : ""
  }
  const previews =
    datesSet && !errors.daysBefore
      ? [
          {
            label: t("notice.from", { date: day(addDays(draft.startsOn, -days)) }),
            line: t(keep ? "notice.keepSoon" : "notice.pausedSoon", values)
          },
          { label: t("notice.during", values), line: t(keep ? "notice.keepAway" : "notice.pausedAway", values) }
        ]
      : []

  /** Whether the live theme shows the notice, or that the store's theme draws its own. */
  function status() {
    if (themeNotice) {
      return (
        <s-stack gap="small-200">
          <s-paragraph>{t("notice.theme")}</s-paragraph>
          <s-stack direction="inline">
            <s-button variant="tertiary" loading={busy} onClick={onUseAppNotice}>
              {t("notice.useApp")}
            </s-button>
          </s-stack>
        </s-stack>
      )
    }
    if (!theme) {
      return null
    }
    return (
      <s-stack direction="inline" gap="small-200" alignItems="center">
        <s-icon type={theme.notice ? "check-circle" : "alert-circle"} tone={theme.notice ? "success" : "warning"} />
        <s-text>{t(theme.notice ? "notice.on" : "notice.off", { theme: theme.name })}</s-text>
      </s-stack>
    )
  }

  return (
    <s-section heading={t("notice.heading")}>
      <s-stack gap="base">
        {status()}
        {themeNotice
          ? null
          : previews.map(({ label, line }) => (
              <s-stack key={label} gap="small-200">
                <s-text color="subdued">{label}</s-text>
                <NoticePreview t={t} message={draft.message} line={line} link={draft.link} />
              </s-stack>
            ))}
        {themeNotice ? null : (
          <s-query-container>
            <s-grid gridTemplateColumns="@container (inline-size > 480px) 1fr 1fr, 1fr" gap="base">
              <s-text-field
                name="message"
                label={t("notice.message")}
                details={t("notice.messageHelp")}
                value={draft.message}
                onInput={(event) => onChange({ message: event.currentTarget.value })}
              />
              <s-text-field
                name="link"
                label={t("notice.link")}
                details={t("notice.linkHelp")}
                value={draft.link}
                onInput={(event) => onChange({ link: event.currentTarget.value })}
              />
            </s-grid>
          </s-query-container>
        )}
        <s-box maxInlineSize="320px">
          <s-number-field
            name="daysBefore"
            label={t("notice.days")}
            suffix={t("notice.daysSuffix")}
            details={t(themeNotice ? "notice.daysHelpTheme" : "notice.daysHelp")}
            min={0}
            max={30}
            step={1}
            value={draft.daysBefore}
            error={errors.daysBefore ? t("errors.days") : undefined}
            onInput={(event) => onChange({ daysBefore: event.currentTarget.value })}
          />
        </s-box>
      </s-stack>
    </s-section>
  )
}

/** The notice as the app's block draws it by default: the store's message, the line for the phase, and the link. */
function NoticePreview({ t, message, line, link }: { t: Translate; message: string; line: string; link: string }) {
  return (
    <div
      style={{
        background: "#1F1F1F",
        color: "#FFFFFF",
        borderRadius: "8px",
        padding: "10px 16px",
        textAlign: "center",
        fontSize: "12px",
        lineHeight: "16px"
      }}
    >
      <s-text accessibilityVisibility="exclusive">{`${t("notice.previewLabel")}: `}</s-text>
      {message ? (
        <span style={{ fontWeight: 650, letterSpacing: "0.06em", textTransform: "uppercase", marginInlineEnd: "8px" }}>
          {message}
        </span>
      ) : null}
      <span>{line}</span>
      {link ? (
        <span style={{ fontWeight: 650, marginInlineStart: "8px", textDecoration: "underline" }}>
          {t("notice.learnMore")}
        </span>
      ) : null}
    </div>
  )
}

/** The steps staff take outside the app before they leave, each checked against the store as it is. */
function SetupGuide(props: {
  api: AdminApi
  t: Translate
  day: Day
  steps: { step: SetupStep; done: boolean }[]
  settings: Loaded
  draft: Draft
  /** Whether the vacation is under way. */
  away: boolean
  busy: boolean
  /** Saves whether the theme draws a part itself. */
  onThemeDraws(part: ThemePart, draws: boolean): void
}) {
  const { api, t, day, steps, settings, draft, away, busy, onThemeDraws } = props
  const done = steps.filter((step) => step.done).length
  const next = steps.find((step) => !step.done)?.step
  const dates = isIsoDate(draft.startsOn) && isIsoDate(draft.endsOn)
  const values = {
    start: dates ? day(draft.startsOn) : "",
    back: dates ? day(addDays(draft.endsOn, 1)) : "",
    theme: settings.theme?.name ?? ""
  }

  /**
   * A step's title. The Ship date step says so when the theme draws its own. Delivery dates are due by the first day
   * away, which a vacation under way has passed.
   */
  function title(step: SetupStep) {
    if (step === "shipDate" && settings.themeDraws.shipDate) {
      return "guide.shipDate.themeTitle"
    }
    if (step !== "deliveryDates") {
      return `guide.${step}.title`
    }
    if (away) {
      return "guide.deliveryDates.titleAway"
    }
    return dates ? "guide.deliveryDates.title" : "guide.deliveryDates.titleUndated"
  }

  function body(step: SetupStep) {
    switch (step) {
      case "dates":
        return null
      case "notice":
        return (
          <>
            <s-text color="subdued">{t("guide.notice.body")}</s-text>
            <s-stack direction="inline" gap="small" alignItems="center">
              <s-button variant="primary" href={noticeEditorUrl(api.appId)} target="_top">
                {t("guide.notice.action")}
              </s-button>
              <s-button variant="tertiary" loading={busy} onClick={() => onThemeDraws("notice", true)}>
                {t("guide.notice.theme")}
              </s-button>
            </s-stack>
          </>
        )
      case "shipDate":
        return (
          <>
            <s-text color="subdued">{t("guide.shipDate.body")}</s-text>
            <s-stack direction="inline" gap="small" alignItems="center">
              <s-button variant="primary" href={shipDateEditorUrl(api.appId)} target="_top">
                {t("guide.shipDate.action")}
              </s-button>
              <s-button variant="tertiary" loading={busy} onClick={() => onThemeDraws("shipDate", true)}>
                {t("guide.shipDate.theme")}
              </s-button>
            </s-stack>
          </>
        )
      case "deliveryDates":
        return (
          <>
            <s-text color="subdued">
              {t(dates ? "guide.deliveryDates.body" : "guide.deliveryDates.bodyUndated", values)}
            </s-text>
            <s-stack direction="inline">
              <s-button variant="primary" href={shippingUrl} target="_top">
                {t("guide.deliveryDates.action")}
              </s-button>
            </s-stack>
          </>
        )
    }
  }

  return (
    <s-section slot="aside" heading={t("guide.heading")}>
      <s-stack gap="base">
        <s-stack gap="small-200">
          <s-text color="subdued">{t("guide.progress", { done, total: steps.length })}</s-text>
          <s-progress value={done} max={steps.length} accessibilityLabel={t("guide.heading")} />
        </s-stack>
        <s-stack gap="small">
          {steps.map(({ step, done: complete }) => (
            <s-box
              key={step}
              padding="small"
              borderRadius="base"
              background={step === next ? "subdued" : "transparent"}
            >
              <s-grid gridTemplateColumns="auto 1fr" gap="small" alignItems="start">
                <s-icon type={complete ? "check-circle-filled" : "circle"} />
                <s-stack gap="small">
                  <s-text type={step === next ? "strong" : undefined} color={complete ? "subdued" : undefined}>
                    {t(title(step), values)}
                    <s-text accessibilityVisibility="exclusive">
                      {` ${t(complete ? "guide.done" : "guide.notDone")}`}
                    </s-text>
                  </s-text>
                  {step === next ? body(step) : null}
                  {step === "shipDate" && settings.themeDraws.shipDate ? (
                    <s-stack direction="inline">
                      <s-button variant="tertiary" loading={busy} onClick={() => onThemeDraws("shipDate", false)}>
                        {t("guide.shipDate.useApp")}
                      </s-button>
                    </s-stack>
                  ) : null}
                </s-stack>
              </s-grid>
            </s-box>
          ))}
        </s-stack>
      </s-stack>
    </s-section>
  )
}
