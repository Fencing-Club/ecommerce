import type { ComponentChildren } from "preact"
import { useEffect, useRef, useState } from "preact/hooks"
import { connectSyncWorker } from "../../../shared/syncWorker"
import type { Translate } from "../../../shared/translate"
import {
  addDays,
  localDate,
  type Vacation,
  type VacationEmailPage,
  vacationEmailsPerPage,
  vacationPhase
} from "../../../shared/vacation"
import {
  type DateField,
  type Draft,
  type DraftErrors,
  draftErrors,
  draftOf,
  emptyDraft,
  sameDraft,
  withDate
} from "../../../shared/vacationDraft"
import { vacationState } from "../../../shared/vacationState"
import type { AdminApi } from "../adminApi"
import { EmailCard } from "../emails/EmailCard"
import { SaveBar } from "../SaveBar"
import { WorkerError, sendJson, workerJson } from "../workerApi"
import {
  emailedVacation,
  emailsSent,
  fetchOrdersWhileAway,
  fetchTheme,
  fetchVacationEmails,
  orderSearch,
  saveThemeDraws,
  type VacationSettings
} from "./vacationApi"
import { VacationEmails } from "./VacationEmails"
import { noticeEditorUrl, setupSteps, placementUrl, themeDraws, type ThemePart } from "./vacationSetup"

const saveBarId = "vacation-save-bar"
const timelineIcons = {
  notice: "megaphone",
  start: "calendar",
  back: "store",
  reopen: "store",
  ship: "delivery"
} as const
const checkoutIcons = { shipping: "delivery", local: "location", pickup: "store" } as const
const shippingUrl = "shopify://admin/settings/shipping"
const ordersUrl = (v: Vacation, zone: string) =>
  `shopify://admin/orders?query=${encodeURIComponent(orderSearch(v, zone))}`
const fieldOrder = ["startsOn", "endsOn", "shipsOn", "daysBefore", "message", "link"] as const
type Loaded = VacationSettings & { today: string }
type Action = "save" | "cancel" | "end"
type Failure = "conflict" | "denied" | "saveFailed" | "invalid"
const accessError = (e: unknown) =>
  e instanceof Error && /access denied|permission|forbidden|not authorized|answered 403/i.test(e.message)

export function VacationPage({ api }: { api: AdminApi }) {
  const t: Translate = (key, options) => api.i18n.translate(`vacation.${key}`, options)
  const day = (iso: string, year = false) =>
    api.i18n
      .formatDate(new Date(iso + "T00:00:00Z"), {
        month: "short",
        day: "numeric",
        year: year ? "numeric" : undefined,
        timeZone: "UTC"
      })
      .replaceAll(" ", "\u00a0")
  const [loaded, setLoaded] = useState<Loaded>()
  const [loadError, setLoadError] = useState<"denied" | "loadFailed">()
  const [connectFailed, setConnectFailed] = useState(false)
  const [reloads, setReloads] = useState(0)
  const [draft, setDraft] = useState<Draft>(emptyDraft)
  const [planning, setPlanning] = useState(false)
  const [checked, setChecked] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<Failure>()
  const [emails, setEmails] = useState<VacationEmailPage | "failed">()
  const [emailPage, setEmailPage] = useState(1)
  const [emailsLoading, setEmailsLoading] = useState(false)
  const [themeLoading, setThemeLoading] = useState(false)
  const [checking, setChecking] = useState(false)
  const [dialog, setDialog] = useState<Action>()
  const modal = useRef<HTMLElementTagNameMap["s-modal"]>(null)
  const form = useRef<HTMLDivElement>(null)
  const generationRef = useRef(0)
  const inflightRef = useRef(false)
  const vacation = loaded?.vacation ?? null
  const phase = loaded && vacation ? vacationPhase(vacation, loaded.today) : undefined
  const active = phase && phase !== "over" ? vacation : null
  const away = phase === "away"
  const editing = active !== null || planning
  const baseline = active ? draftOf(active) : emptyDraft
  const dirty = editing && !sameDraft(draft, baseline)
  const reload = () => {
    setLoadError(undefined)
    setLoaded(undefined)
    setFailure(undefined)
    setPlanning(false)
    setReloads((n) => n + 1)
  }
  useEffect(() => {
    const ticket = ++generationRef.current
    let mounted = true
    const current = () => mounted && ticket === generationRef.current
    api.loading(true)
    setThemeLoading(true)
    setEmails(undefined)
    setEmailPage(1)
    setEmailsLoading(false)
    void connectSyncWorker(api.idToken, "")
      .then(() => current() && setConnectFailed(false))
      .catch(() => current() && setConnectFailed(true))
    void vacationState(api.query)
      .then((state) => {
        if (!current()) {
          return
        }
        const today = localDate(new Date(), state.timeZone)
        const v = state.vacation
        setLoaded({ ...state, today, ordersWhileAway: null, theme: null })
        setDraft(draftOf(v && vacationPhase(v, today) !== "over" ? v : null))
        setChecked(false)
        void fetchTheme(api.query).then((theme) => {
          if (current()) {
            setLoaded((s) => s && { ...s, theme })
            setThemeLoading(false)
          }
        })
        if (v && v.startsOn <= today) {
          void fetchOrdersWhileAway(api.query, v, state.timeZone).then((ordersWhileAway) => {
            if (current()) {
              setLoaded((s) => s && { ...s, ordersWhileAway })
            }
          })
        }
        const first = emailedVacation(v, today)
        if (first) {
          void fetchVacationEmails(api, first, 1).then((rows) => {
            if (current()) {
              setEmails(rows)
            }
          })
        }
      })
      .catch((e: unknown) => {
        if (current()) {
          setLoadError(accessError(e) ? "denied" : "loadFailed")
        }
      })
      .finally(() => {
        if (current()) {
          api.loading(false)
        }
      })
    return () => {
      mounted = false
      api.loading(false)
    }
  }, [api, reloads])
  useEffect(() => {
    if (!loaded) {
      return
    }
    const refresh = () => {
      if (busy || localDate(new Date(), loaded.timeZone) === loaded.today) {
        return
      }
      if (dirty || dialog) {
        setFailure("conflict")
      } else {
        reload()
      }
    }
    const timer = setInterval(refresh, 15000)
    document.addEventListener("visibilitychange", refresh)
    return () => {
      clearInterval(timer)
      document.removeEventListener("visibilitychange", refresh)
    }
  }, [loaded, dirty, dialog, busy])
  // A merchant can publish a different theme in another tab without reloading this form.
  // Refresh only theme evidence. Keep their unsaved schedule, validation and focus.
  useEffect(() => {
    if (!loaded || busy || checking || themeLoading) {
      return
    }
    let live = true
    let pending = false
    const refresh = async () => {
      if (document.visibilityState === "hidden" || pending) {
        return
      }
      pending = true
      const theme = await fetchTheme(api.query)
      if (live) {
        setLoaded((s) => s && { ...s, theme })
      }
      pending = false
    }
    const onReturn = () => void refresh()
    window.addEventListener("focus", onReturn)
    document.addEventListener("visibilitychange", onReturn)
    const timer = setInterval(onReturn, 120000)
    return () => {
      live = false
      clearInterval(timer)
      window.removeEventListener("focus", onReturn)
      document.removeEventListener("visibilitychange", onReturn)
    }
  }, [loaded, api, busy, checking, themeLoading])

  useEffect(() => {
    if (dialog) {
      modal.current?.showOverlay()
    }
  }, [dialog])
  useEffect(() => {
    if (failure) {
      document.getElementById("vacation-problem")?.focus()
    }
  }, [failure])
  if (!loaded) {
    return (
      <s-page heading={t("heading")}>
        {loadError ? (
          <s-banner tone="critical" heading={t(loadError + ".heading")}>
            {t(loadError + ".body")}
            <s-button slot="secondary-actions" onClick={reload}>
              {api.i18n.translate("tryAgain")}
            </s-button>
          </s-banner>
        ) : (
          <s-section>
            <s-stack direction="inline" gap="small" alignItems="center">
              <s-spinner accessibilityLabel={t("loading")} />
              <s-text>{t("loading")}</s-text>
            </s-stack>
          </s-section>
        )}
      </s-page>
    )
  }
  const settings = loaded
  const zone = api.i18n.formatTimeZone(settings.timeZone)
  const context = { today: settings.today, savedStart: active?.startsOn, storeFacts: settings.storeFacts }
  const found = draftErrors(draft, context)
  const valid = !Object.keys(found).length
  const priorErrors = active ? draftErrors(baseline, context) : {}
  const nativeNotice = themeDraws(settings, settings.theme, "notice")
  const repairNotice = nativeNotice && Boolean(priorErrors.message || priorErrors.link)
  const keep = draft.orders === "keep"
  const errors: DraftErrors = checked || repairNotice || found.shipsOn === "closed" ? found : {}
  const datesValid = !found.startsOn && !found.endsOn && !found.shipsOn
  const timelineValid = datesValid && !found.daysBefore
  const back = datesValid ? addDays(draft.endsOn, 1) : ""
  const startNotice = timelineValid ? addDays(draft.startsOn, -Number(draft.daysBefore)) : ""
  const blocked = busy || checking
  const disabled = blocked || dirty
  const update = (change: Partial<Draft>) => {
    setDraft((current) => ({ ...current, ...change }))
    if (failure !== "conflict") {
      setFailure(undefined)
    }
  }
  const showEmails = async (page: number) => {
    const first = emailedVacation(settings.vacation, settings.today)
    if (!first || emailsLoading) {
      return
    }
    const ticket = generationRef.current
    setEmailsLoading(true)
    let rows = await fetchVacationEmails(api, first, page)
    if (rows !== "failed" && !rows.emails.length && page > 1 && ticket === generationRef.current) {
      page = Math.max(1, Math.ceil(rows.total / vacationEmailsPerPage))
      rows = await fetchVacationEmails(api, first, page)
      if (rows !== "failed" && rows.total > 0 && !rows.emails.length) {
        rows = "failed"
      }
    }
    if (ticket === generationRef.current) {
      setEmailPage(page)
      setEmails(rows)
      setEmailsLoading(false)
    }
  }
  const history = emails ? (
    <VacationEmails
      api={api}
      t={t}
      timeZone={settings.timeZone}
      emails={emails}
      page={emailPage}
      loading={emailsLoading}
      onPage={(page) => void showEmails(page)}
    />
  ) : (
    <s-section heading={t("sentEmails.heading")}>
      <s-spinner accessibilityLabel={t("sentEmails.loading")} />
    </s-section>
  )
  const emailList = emailedVacation(vacation, settings.today) ? history : null
  async function apply(action: Action, confirmed = false) {
    if (inflightRef.current || checking || failure === "conflict") {
      return
    }
    if (action === "save") {
      setChecked(true)
      const first = fieldOrder.find((field) => found[field])
      if (first) {
        requestAnimationFrame(() => form.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus())
        return
      }
      if (!keep && !confirmed) {
        setDialog("save")
        return
      }
    }
    inflightRef.current = true
    setBusy(true)
    try {
      await workerJson(
        api,
        "/api/vacation/schedule",
        sendJson("PUT", {
          action,
          draft: action === "save" ? draft : undefined,
          confirmPause: confirmed,
          digest: settings.digest,
          timeZone: settings.timeZone,
          today: settings.today
        })
      )
      api.toast.show(t(action === "save" ? "saved" : action + ".done"))
      reload()
    } catch (error) {
      const code = error instanceof WorkerError ? error.code : ""
      if (code === "changed") {
        setFailure("conflict")
      } else if (code === "forbidden") {
        setFailure("denied")
      } else if (code === "invalid") {
        setFailure("invalid")
      } else {
        setFailure("saveFailed")
      }
    } finally {
      modal.current?.hideOverlay()
      setDialog(undefined)
      inflightRef.current = false
      setBusy(false)
    }
  }
  function discard() {
    if (busy) {
      return
    }
    setDraft(baseline)
    setChecked(false)
    setFailure(undefined)
    if (!active) {
      setPlanning(false)
    }
    if (failure === "conflict") {
      reload()
    }
  }
  async function checkStore() {
    if (checking) {
      return
    }
    setChecking(true)
    try {
      const [state, theme] = await Promise.all([vacationState(api.query), fetchTheme(api.query)])
      if (
        state.digest !== settings.digest ||
        state.timeZone !== settings.timeZone ||
        state.shopId !== settings.shopId
      ) {
        setFailure("conflict")
        return
      }
      setLoaded((s) => s && { ...s, ...state, theme })
      api.toast.show(t("checked"))
    } catch {
      api.toast.show(t("actionFailed"), { isError: true })
    } finally {
      setChecking(false)
    }
  }
  async function changeSource(part: ThemePart) {
    if (disabled) {
      return
    }
    setBusy(true)
    try {
      await saveThemeDraws(api.query, settings, part, !themeDraws(settings, settings.theme, part))
      await checkStore()
    } catch {
      setLoaded((s) => s && { ...s, theme: null })
      api.toast.show(t("actionFailed"), { isError: true })
    } finally {
      setBusy(false)
    }
  }
  if (!editing) {
    return (
      <s-page heading={t("heading")}>
        {vacation ? (
          <LastVacation
            t={t}
            day={(iso) => day(iso, true)}
            settings={settings}
            vacation={vacation}
            emailsSent={emailsSent(vacation, emails)}
            emailList={emailList}
            onPlan={() => setPlanning(true)}
          />
        ) : (
          <s-section>
            <s-stack alignItems="center" gap="small">
              <s-icon type="calendar-time" tone="neutral" />
              <s-empty-state heading={t("empty.heading")}>
                <s-text slot="subheading">{t("empty.body")}</s-text>
                <s-button slot="primary-action" variant="primary" onClick={() => setPlanning(true)}>
                  {t("empty.action")}
                </s-button>
              </s-empty-state>
            </s-stack>
          </s-section>
        )}
      </s-page>
    )
  }
  const dateField = (field: DateField) => {
    const error = errors[field]
    const date = error === "beforeStart" ? draft.startsOn : draft.endsOn
    return (
      <div key={field} style={{ minWidth: 0, scrollMarginTop: "72px" }}>
        <s-date-field
          name={field}
          label={t("dates." + field)}
          value={draft[field]}
          disabled={field === "startsOn" && away}
          error={error ? t("errors." + error, { date: date ? day(date) : "" }) : undefined}
          onChange={(e) => {
            const value = e.currentTarget.value
            update(withDate(draft, field, value))
          }}
        />
      </div>
    )
  }
  const steps = setupSteps({
    saved: !!active,
    orders: draft.orders,
    theme: settings.theme,
    native: settings.native,
    deliveryDatesEnabled: settings.deliveryDatesEnabled
  })
  const missing = active && (active.orders === "keep" ? !settings.shipDates?.enabled : !settings.checkoutRule?.enabled)
  const themeIssue =
    !themeLoading &&
    steps.some(({ step, done }) => (step === "notice" || step === "shipDate" || step === "cart") && !done)
  const pauseNow = valid && draft.startsOn <= settings.today
  const words = dialog === "save" ? "confirm" : dialog
  const badge = vacationBadge(active, away)
  const themeName = settings.theme ? t("guide.live", { theme: settings.theme.name }) : t("guide.unknown")
  const endCopy = active?.orders === "pause" ? "end.pauseBody" : "end.keepBody"
  const checkoutEnabled = (keep ? settings.shipDates : settings.checkoutRule)?.enabled
  const summaryRow = (icon: HTMLElementTagNameMap["s-icon"]["type"], label: string, value: string) => (
    <s-stack direction="inline" justifyContent="space-between" alignItems="center" gap="small">
      <s-grid gridTemplateColumns="16px minmax(0, 1fr)" gap="small" alignItems="center">
        <s-icon type={icon} size="small" tone="neutral" />
        <s-text>{label}</s-text>
      </s-grid>
      <s-text type="strong">{value}</s-text>
    </s-stack>
  )
  const timeline = (key: keyof typeof timelineIcons, value: string) =>
    summaryRow(timelineIcons[key], t("timeline." + key), value)
  const checkout = (key: keyof typeof checkoutIcons, value: string) =>
    summaryRow(checkoutIcons[key], t("checkout." + key), value)
  return (
    <s-page heading={t("heading")}>
      <s-badge slot="accessory" tone={badge.tone}>
        {t(badge.label)}
      </s-badge>
      {active && !dirty ? (
        <s-button slot="secondary-actions" disabled={blocked} onClick={() => setDialog(away ? "end" : "cancel")}>
          {t(away ? "end.button" : "cancel.button")}
        </s-button>
      ) : null}
      <SaveBar
        id={saveBarId}
        api={api}
        dirty={dirty}
        saving={busy}
        onSave={() => void apply("save")}
        onDiscard={discard}
      />
      <div
        ref={form}
        inert={busy}
        style={{
          display: "grid",
          minWidth: 0,
          gridTemplateColumns: "minmax(0, 1fr)",
          gap: "16px",
          overflowWrap: "anywhere"
        }}
      >
        {failure ? (
          <div id="vacation-problem" style={{ minWidth: 0, scrollMarginTop: "72px" }} tabIndex={-1} role="alert">
            <s-banner tone="critical" heading={t(failure + ".heading")}>
              {t(failure + ".body")}
              {failure === "conflict" ? (
                <s-button slot="secondary-actions" onClick={reload}>
                  {t("conflict.reload")}
                </s-button>
              ) : null}
            </s-banner>
          </div>
        ) : null}
        {missing && active ? (
          <s-banner tone="warning" heading={t(active.orders === "keep" ? "shipDatesOff.heading" : "ruleOff.heading")}>
            {t(active.orders === "keep" ? "shipDatesOff.body" : "ruleOff.body")}
            <s-button slot="secondary-actions" disabled={disabled} onClick={() => void apply("save")}>
              {t("shipDatesOff.action")}
            </s-button>
          </s-banner>
        ) : null}
        {connectFailed && keep && draft.email ? (
          <s-banner tone="warning" heading={t("connect.heading")}>
            {t("connect.body")}
            <s-button
              slot="secondary-actions"
              onClick={() =>
                void connectSyncWorker(api.idToken, "")
                  .then(() => setConnectFailed(false))
                  .catch(() => api.toast.show(t("actionFailed"), { isError: true }))
              }
            >
              {api.i18n.translate("tryAgain")}
            </s-button>
          </s-banner>
        ) : null}
        {away && active ? (
          <WhileAway
            t={t}
            day={day}
            vacation={active}
            orders={settings.ordersWhileAway}
            emailsSent={emailsSent(active, emails)}
            zone={settings.timeZone}
          />
        ) : null}
        <s-section heading={t("dates.heading")}>
          <s-stack gap="base">
            <s-query-container>
              <s-grid gridTemplateColumns="@container (inline-size > 702px) 1fr 1fr 1fr, 1fr" gap="small">
                {dateField("startsOn")}
                {dateField("endsOn")}
                {keep ? dateField("shipsOn") : null}
              </s-grid>
            </s-query-container>
            <s-text color="subdued">
              {t("dates.zone", { zone, id: settings.timeZone })} {away ? t("dates.started") : ""}
            </s-text>
            {datesValid ? (
              <s-text type="strong">
                {t(keep ? "dates.keepHelp" : "dates.pauseHelp", {
                  back: day(back, true),
                  ships: keep ? day(draft.shipsOn, true) : ""
                })}
              </s-text>
            ) : null}
            <s-divider />
            <s-choice-list
              name="orders"
              label={t("orders.heading")}
              labelAccessibilityVisibility="exclusive"
              values={[draft.orders]}
              onChange={(event) => {
                const [value] = event.currentTarget.values
                if (value === "keep" || value === "pause") {
                  update({ orders: value })
                }
              }}
            >
              {(["keep", "pause"] as const).map((value) => (
                <s-choice key={value} value={value}>
                  {t("orders." + value)}
                  <s-text slot="details">{t("orders." + value + "Details")}</s-text>
                </s-choice>
              ))}
            </s-choice-list>
          </s-stack>
        </s-section>
        {keep && settings.deliveryDatesEnabled ? (
          <s-banner tone="warning" heading={t("guide.deliveryDates.titleAway")}>
            {t("guide.deliveryDates.bodyUndated")}
            <s-button slot="secondary-actions" href={shippingUrl} target="_top">
              {t("back.action")}
            </s-button>
          </s-banner>
        ) : null}
        <s-section heading={t("notice.heading")}>
          <s-stack gap="base">
            {themeIssue ? (
              <s-banner tone="warning" heading={t(settings.theme ? "guide.missing" : "guide.unknown")}>
                {t("guide.verify")}
                <s-button
                  slot="secondary-actions"
                  onClick={() => {
                    const el = document.getElementById("vacation-checks")
                    el?.focus()
                    el?.scrollIntoView({ block: "start" })
                  }}
                >
                  {t("guide.review")}
                </s-button>
              </s-banner>
            ) : null}
            <s-box maxInlineSize="180px">
              <s-number-field
                name="daysBefore"
                label={t("notice.days")}
                min={0}
                max={30}
                step={1}
                value={draft.daysBefore}
                error={errors.daysBefore ? t("errors.days") : undefined}
                onInput={(e) => update({ daysBefore: e.currentTarget.value })}
              />
            </s-box>
            {nativeNotice && !repairNotice ? (
              <s-paragraph>{t("notice.theme")}</s-paragraph>
            ) : (
              <>
                {repairNotice ? <s-paragraph>{t("notice.repair")}</s-paragraph> : null}
                <s-query-container>
                  <s-grid gridTemplateColumns="@container (inline-size > 460px) 1fr 1fr, 1fr" gap="base">
                    <s-text-field
                      name="message"
                      label={t("notice.message")}
                      value={draft.message}
                      error={errors.message ? t("errors.message") : undefined}
                      onInput={(e) => update({ message: e.currentTarget.value })}
                    />
                    <s-text-field
                      name="link"
                      label={t("notice.link")}
                      value={draft.link}
                      error={errors.link ? t("errors.link") : undefined}
                      onInput={(e) => update({ link: e.currentTarget.value })}
                    />
                  </s-grid>
                </s-query-container>
                {!repairNotice &&
                  (valid ? (
                    <>
                      {Number(draft.daysBefore) > 0 && !away ? (
                        <s-stack gap="small-200">
                          <s-text color="subdued">{t("notice.from", { date: day(startNotice) })}</s-text>
                          <NoticePreview
                            t={t}
                            message={draft.message.trim()}
                            link={draft.link.trim()}
                            line={t(keep ? "notice.keepSoon" : "notice.pausedSoon", {
                              start: day(draft.startsOn),
                              end: day(draft.endsOn),
                              ships: keep ? day(draft.shipsOn) : ""
                            })}
                          />
                        </s-stack>
                      ) : null}
                      <s-stack gap="small-200">
                        <s-text color="subdued">
                          {t("notice.during", { start: day(draft.startsOn), end: day(draft.endsOn) })}
                        </s-text>
                        <NoticePreview
                          t={t}
                          message={draft.message.trim()}
                          link={draft.link.trim()}
                          line={t(keep ? "notice.keepAway" : "notice.pausedAway", {
                            ships: keep ? day(draft.shipsOn) : "",
                            back: day(back)
                          })}
                        />
                      </s-stack>
                    </>
                  ) : (
                    <s-text color="subdued">{t("timeline.incomplete")}</s-text>
                  ))}
              </>
            )}
          </s-stack>
        </s-section>
        <s-section heading={t("checkout.heading")}>
          <s-stack gap="base">
            {keep ? (
              <>
                {checkout(
                  "shipping",
                  datesValid ? t("checkout.ships", { date: day(draft.shipsOn) }) : t("empty.action")
                )}
                {checkout("local", datesValid ? t("checkout.from", { date: day(draft.shipsOn) }) : t("empty.action"))}
                {checkout("pickup", t("checkout.setting"))}
                <s-text color="subdued">{t("checkout.keepHelp")}</s-text>
              </>
            ) : (
              <>
                <s-text color="subdued">{t("checkout.pauseIntro")}</s-text>
                {datesValid ? (
                  <s-banner tone="critical">{t("checkout.pauseMessage", { back: day(back) })}</s-banner>
                ) : null}
              </>
            )}
          </s-stack>
        </s-section>
        {keep ? (
          <EmailCard api={api} t={api.i18n.translate} kind="vacation">
            <s-checkbox
              name="email"
              label={t("email.label")}
              details={t("email.details")}
              checked={draft.email}
              onChange={(e) => update({ email: e.currentTarget.checked })}
            />
            {dirty || !active ? <s-text color="subdued">{t("email.sample")}</s-text> : null}
          </EmailCard>
        ) : null}
        {emailList}
      </div>
      <s-stack slot="aside" gap="base">
        <s-box background="base" padding="base" borderRadius="large" border="base">
          <s-stack gap="base">
            <s-heading>{t(dirty ? "timeline.draft" : "timeline.heading")}</s-heading>
            <s-stack gap="base">
              {timelineValid ? (
                <>
                  {timeline("notice", day(startNotice, true))}
                  {timeline("start", day(draft.startsOn, true))}
                  {timeline(keep ? "back" : "reopen", day(back, true))}
                  {keep ? timeline("ship", day(draft.shipsOn, true)) : null}
                </>
              ) : (
                <s-text color="subdued">{t("timeline.incomplete")}</s-text>
              )}
              <s-divider />
              <s-text color="subdued">{t(keep ? "timeline.rate" : "timeline.cart")}</s-text>
            </s-stack>
          </s-stack>
        </s-box>
        <div id="vacation-checks" tabIndex={-1} style={{ scrollMarginTop: "72px" }}>
          <s-box background="base" padding="base" borderRadius="large" border="base">
            <s-stack gap="base">
              <s-heading>{t("guide.heading")}</s-heading>
              <s-stack gap="base">
                <s-text color="subdued">{themeLoading ? t("guide.loading") : themeName}</s-text>
                {(["notice", "shipDate", "cart"] as const).map((part) => {
                  const custom = themeDraws(settings, settings.theme, part)
                  const notice = part === "notice"
                  const missingTemplate = notice ? undefined : settings.theme?.missing[part][0]
                  const placed = notice && settings.theme?.placed.length ? settings.theme.placed : []
                  const present = steps.find((step) => step.step === part)?.done === true
                  const info = themeCheck(custom, themeLoading, !!settings.theme, present)
                  return (
                    <s-stack key={part} gap="small-200">
                      <s-grid gridTemplateColumns="16px minmax(0, 1fr)" gap="small" alignItems="center">
                        <s-icon type={info.icon} size="small" tone={info.tone} />
                        <s-text type="strong">{t("guide." + part + ".label")}</s-text>
                      </s-grid>
                      <s-text color="subdued">{t(info.label)}</s-text>
                      {notice && settings.theme?.embed ? <s-text color="subdued">{t("guide.embed")}</s-text> : null}
                      {placed.length ? (
                        <s-text color="subdued">
                          {t(settings.theme?.embed ? "guide.placed" : "guide.limited", {
                            places: placed.slice(0, 3).join(", ") + (placed.length > 3 ? "…" : "")
                          })}
                        </s-text>
                      ) : null}
                      {missingTemplate && !custom ? (
                        <s-text color="subdued">{t("guide.template", { template: missingTemplate })}</s-text>
                      ) : null}
                      {!custom && settings.theme && (!present || (notice && !settings.theme.embed)) && !themeLoading ? (
                        <s-link
                          href={notice ? noticeEditorUrl(api.appId) : placementUrl(api.appId, missingTemplate ?? part)}
                          target="_top"
                        >
                          {t("guide." + part + ".action")}
                        </s-link>
                      ) : null}
                      {notice && settings.theme && !custom && !placed.length && !themeLoading ? (
                        <s-link href={placementUrl(api.appId, "index", settings.theme)} target="_top">
                          {t(settings.theme.header ? "guide.addNotice" : "guide.addHomeNotice")}
                        </s-link>
                      ) : null}
                      {custom || (!present && settings.theme && !themeLoading) ? (
                        <s-stack direction="inline">
                          <s-button
                            variant="tertiary"
                            disabled={disabled || themeLoading}
                            onClick={() => void changeSource(part)}
                          >
                            {t("guide." + part + (custom ? ".useApp" : ".theme"))}
                          </s-button>
                        </s-stack>
                      ) : null}
                    </s-stack>
                  )
                })}
                <s-divider />
                <s-grid gridTemplateColumns="16px minmax(0, 1fr)" alignItems="center" gap="small">
                  <s-icon
                    type={checkoutEnabled ? "check-circle" : "alert-circle"}
                    tone={checkoutEnabled ? "success" : "warning"}
                    size="small"
                  />
                  <s-text>
                    {t(keep ? "guide.shipDates" : "guide.rule")}{" "}
                    {t(checkoutEnabled ? "guide.enabled" : "guide.disabled")}
                  </s-text>
                </s-grid>
                {keep ? (
                  <>
                    <s-text color="subdued">{t("guide.pickup")}</s-text>
                    <s-link href={shippingUrl} target="_top">
                      {t("back.action")}
                    </s-link>
                  </>
                ) : null}
                <s-stack direction="inline">
                  <s-button disabled={busy || themeLoading} loading={checking} onClick={() => void checkStore()}>
                    {t("guide.refresh")}
                  </s-button>
                </s-stack>
              </s-stack>
            </s-stack>
          </s-box>
        </div>
      </s-stack>
      {dialog && words ? (
        <s-modal ref={modal} heading={t(words + ".heading")} onAfterHide={() => setDialog(undefined)}>
          <s-paragraph>
            {dialog === "save"
              ? t(pauseNow ? "confirm.now" : "confirm.body", {
                  start: day(draft.startsOn, true),
                  back: day(back, true),
                  zone
                })
              : t(dialog === "end" ? endCopy : "cancel.body")}
          </s-paragraph>
          <s-button
            slot="primary-action"
            variant="primary"
            tone="critical"
            loading={busy}
            onClick={() => void apply(dialog, true)}
          >
            {t(dialog === "save" && pauseNow ? "confirm.immediate" : words + ".button")}
          </s-button>
          <s-button slot="secondary-actions" disabled={busy} onClick={() => modal.current?.hideOverlay()}>
            {t(dialog === "save" ? "confirm.edit" : "keepVacation")}
          </s-button>
        </s-modal>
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
  emailsSent,
  zone
}: {
  t: Translate
  zone: string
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
            <s-button href={ordersUrl(vacation, zone)} target="_top">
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
              <s-link href={ordersUrl(vacation, zone)} target="_top">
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
  t: Translate
  day: Day
  settings: Loaded
  vacation: Vacation
  emailsSent: number | null
  emailList: ComponentChildren
  onPlan(): void
}) {
  const { t, day, settings, vacation, emailsSent, emailList, onPlan } = props
  const zone = settings.timeZone
  const orders = settings.ordersWhileAway
  const summary = [
    t("last.dates", { start: day(vacation.startsOn), end: day(vacation.endsOn) }),
    orders === null ? "" : t("last.orders", { count: orders }),
    emailsSent === null ? "" : t("last.emailed", { count: emailsSent })
  ]
  return (
    <s-stack gap="base">
      {vacation.orders === "keep" ? (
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
              <s-button href={ordersUrl(vacation, zone)} target="_top">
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
      ) : null}{" "}
      <span>{line}</span>{" "}
      {link ? (
        <span style={{ fontWeight: 650, marginInlineStart: "6px", whiteSpace: "nowrap", textDecoration: "underline" }}>
          {t("notice.learnMore")}
        </span>
      ) : null}
    </div>
  )
}

function vacationBadge(active: Vacation | null, away: boolean) {
  if (!active) {
    return { tone: "neutral", label: "badge.draft" } as const
  }
  if (!away) {
    return { tone: "info", label: "badge.scheduled" } as const
  }
  return active.orders === "pause"
    ? ({ tone: "warning", label: "badge.paused" } as const)
    : ({ tone: "success", label: "badge.away" } as const)
}

function themeCheck(custom: boolean, loading: boolean, available: boolean, present: boolean) {
  const info = { icon: "info", tone: "info" } as const
  if (custom) {
    return { ...info, label: "guide.manual" }
  }
  if (loading || !available) {
    return { ...info, label: loading ? "guide.loading" : "guide.unknown" }
  }
  return present
    ? ({ icon: "check-circle", tone: "success", label: "guide.on" } as const)
    : ({ icon: "alert-circle", tone: "warning", label: "guide.off" } as const)
}
