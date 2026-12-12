// The Trust signals page: the store's promises in one list, where each shows, a preview, and the store values their
// sentences use. Changes to the list wait for the save bar; a signal opens in its own view. See
// docs/trust-signals-page.md.
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks"
import { maxSignals, type TrustSignal, type TrustSignalPlace } from "../../../shared/trustSignals"
import type { AdminApi } from "../adminApi"
import { scoped } from "./copy"
import { FirstVisit } from "./FirstVisit"
import { addBlockUrl, Preview, StoreValuesSection, valueLink, WhereTheyShow } from "./ListSections"
import { SignalEditor } from "./SignalEditor"
import { SignalList } from "./SignalList"
import { SaveFailedBanner } from "./SignalParts"
import {
  blankSignal,
  dayOf,
  fromSuggestions,
  moveSignal,
  newSignalId,
  pageBanner,
  previousDay,
  putSignal,
  type RowBadge,
  rowBadge,
  type Suggestion,
  valuesSet
} from "./signalRules"
import { countryName, joinNames, sampleValues, valuesIn } from "./storeValues"
import { type ThemeStatus } from "./themeStatus"
import {
  loadThemeStatus,
  loadTrustSignals,
  StaleListError,
  saveTrustSignals,
  type TrustSignalsData
} from "./trustSignalsApi"

/** Which view the page shows, kept in its address so the browser's back button returns to the list. */
type Route = { view: "list" } | { view: "edit"; id: string } | { view: "new"; copyOf: string | undefined }

function routeFrom(search: string): Route {
  const params = new URLSearchParams(search)
  const id = params.get("signal")
  if (id !== null) {
    return { view: "edit", id }
  }
  return params.has("new") ? { view: "new", copyOf: params.get("copy") ?? undefined } : { view: "list" }
}

function searchFor(route: Route) {
  if (route.view === "edit") {
    return `?${new URLSearchParams({ signal: route.id })}`
  }
  if (route.view === "new") {
    return `?${new URLSearchParams(route.copyOf ? { new: "", copy: route.copyOf } : { new: "" })}`
  }
  return ""
}

const saveBarId = "trust-signals-save-bar"
const same = (a: readonly TrustSignal[], b: readonly TrustSignal[]) => JSON.stringify(a) === JSON.stringify(b)

export function TrustSignalsPage({ api }: { api: AdminApi }) {
  const t = scoped(api.i18n.translate)
  const locale = api.i18n.locale
  const [now] = useState(() => new Date())
  const [data, setData] = useState<TrustSignalsData | "failed">()
  const [theme, setTheme] = useState<ThemeStatus | "checking" | "failed">("checking")
  const [saved, setSaved] = useState<TrustSignal[]>([])
  const [digest, setDigest] = useState<string | null>(null)
  const [list, setList] = useState<TrustSignal[]>([])
  const [route, setRoute] = useState(() => routeFrom(location.search))
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<"failed" | "stale">()
  const [previewPlace, setPreviewPlace] = useState<TrustSignalPlace>("product")
  const [previewCountry, setPreviewCountry] = useState<string>()
  const saveBar = useRef<UISaveBarElement>(null)
  const [reloads, setReloads] = useState(0)
  const [editorDirty, setEditorDirty] = useState(false)

  useEffect(() => {
    let current = true
    setData(undefined)
    api.loading(true)
    loadTrustSignals(api.query)
      .then((loaded) => {
        if (current) {
          setData(loaded)
          setSaved(loaded.signals ?? [])
          setList(loaded.signals ?? [])
          setDigest(loaded.digest)
        }
      })
      .catch(() => {
        if (current) {
          setData("failed")
        }
      })
      .finally(() => api.loading(false))
    loadThemeStatus(api.query)
      .then((status) => {
        if (current) {
          setTheme(status)
        }
      })
      .catch(() => {
        if (current) {
          setTheme("failed")
        }
      })
    return () => {
      current = false
    }
  }, [api, reloads])
  const load = () => setReloads((count) => count + 1)

  const dirty = route.view === "list" && !same(list, saved)
  // What the browser's back and forward buttons need: the view, the saved list and whether the view has unsaved
  // changes, kept current for the listener below, and whether the next address change is the page's own.
  const latestRef = useRef({ route, saved, unsaved: false })
  const ownMoveRef = useRef(false)
  useLayoutEffect(() => {
    latestRef.current = { route, saved, unsaved: route.view === "list" ? dirty : editorDirty }
  })
  useEffect(() => {
    // Back or forward away from unsaved changes asks first, as the page's own links do: the view's address goes back
    // while the admin asks, and once staff choose to leave, the page goes where they were headed.
    const onMove = () => {
      const now = latestRef.current
      const next = routeFrom(location.search)
      if (ownMoveRef.current || !now.unsaved) {
        ownMoveRef.current = false
        leave(now.route, next)
        return
      }
      history.pushState({ trustSignals: true }, "", `${location.pathname}${searchFor(now.route)}`)
      void api.leaveConfirmation().then(() => {
        ownMoveRef.current = true
        history.back()
      })
    }
    addEventListener("popstate", onMove)
    return () => removeEventListener("popstate", onMove)
  }, [api])

  /** Shows the next view. Leaving the list drops its unsaved changes, which staff have just agreed to discard. */
  function leave(from: Route, next: Route) {
    if (from.view === "list" && next.view !== "list") {
      setList(latestRef.current.saved)
    }
    setSaveError(undefined)
    setRoute(next)
  }

  useEffect(() => {
    if (dirty) {
      void saveBar.current?.show()
    } else {
      void saveBar.current?.hide()
    }
  }, [dirty])

  if (data === undefined || data === "failed") {
    return (
      <s-page heading={t("heading")}>
        {data === "failed" ? (
          <s-banner tone="critical" heading={t("loadFailed.heading")}>
            <s-button slot="secondary-actions" onClick={load}>
              {api.i18n.translate("tryAgain")}
            </s-button>
          </s-banner>
        ) : (
          <s-section>
            <s-stack direction="inline" gap="small-200" alignItems="center">
              <s-spinner accessibilityLabel={t("loading")} />
              <s-text color="subdued">{t("loading")}</s-text>
            </s-stack>
          </s-section>
        )}
      </s-page>
    )
  }

  if (data.signals === undefined) {
    return (
      <s-page heading={t("heading")}>
        <s-banner tone="warning">{t("newerVersion")}</s-banner>
      </s-page>
    )
  }

  const loaded = data
  const set = valuesSet(loaded)
  const country =
    previewCountry ?? (loaded.countries.includes(loaded.shopCountry) ? loaded.shopCountry : (loaded.countries[0] ?? ""))
  const values = valuesIn(loaded, country, locale, now)
  const sample = sampleValues(loaded, country, locale, now)
  const known = theme === "checking" || theme === "failed" ? undefined : theme

  async function go(next: Route) {
    await api.leaveConfirmation()
    history.pushState({ trustSignals: true }, "", `${location.pathname}${searchFor(next)}`)
    leave(route, next)
    scrollTo(0, 0)
  }

  /** Back to the list after a signal is saved or deleted: the browser's own back when the list opened it. */
  function backToList() {
    setSaveError(undefined)
    if (history.state?.trustSignals) {
      history.back()
    } else {
      history.replaceState(null, "", location.pathname)
      setRoute({ view: "list" })
    }
  }

  async function saveList(next: TrustSignal[], message: string) {
    setSaving(true)
    setSaveError(undefined)
    try {
      const nextDigest = await saveTrustSignals(api.query, loaded.shopId, next, digest)
      setSaved(next)
      setList(next)
      setDigest(nextDigest)
      api.toast.show(message)
      return true
    } catch (error) {
      setSaveError(error instanceof StaleListError ? "stale" : "failed")
      return false
    } finally {
      setSaving(false)
    }
  }

  if (route.view === "edit" || route.view === "new") {
    const original = route.view === "edit" ? saved.find((signal) => signal.id === route.id) : undefined
    if (route.view === "edit" && !original) {
      return (
        <s-page heading={t("heading")}>
          <s-banner tone="warning" heading={t("edit.missingSignal")}>
            <s-button slot="secondary-actions" onClick={backToList}>
              {t("edit.backToList")}
            </s-button>
          </s-banner>
        </s-page>
      )
    }
    const copied = route.view === "new" ? saved.find((signal) => signal.id === route.copyOf) : undefined
    const id = newSignalId(saved)
    const signal = original ?? (copied ? { ...copied, id, translations: { ...copied.translations } } : blankSignal(id))
    return (
      <SignalEditor
        key={route.view === "edit" ? route.id : `new-${route.copyOf ?? ""}`}
        api={api}
        t={t}
        locale={locale}
        signal={signal}
        isNew={route.view === "new"}
        set={set}
        valuesFor={(code) => valuesIn(loaded, code, locale, now)}
        sample={sample}
        countries={loaded.countries}
        previewCountry={country}
        onPreviewCountry={setPreviewCountry}
        locales={loaded.locales}
        timeZone={loaded.timeZone}
        now={now}
        theme={theme}
        saving={saving}
        saveError={saveError}
        onReload={load}
        onDirtyChange={setEditorDirty}
        onBack={() => void go({ view: "list" })}
        onDone={backToList}
        onSave={(edited) =>
          saveList(
            putSignal(saved, edited, copied?.id),
            t(route.view === "new" ? "toast.added" : "toast.signalSaved", { count: 1 })
          )
        }
        onDelete={() =>
          saveList(
            saved.filter((each) => each.id !== signal.id),
            t("toast.deleted")
          )
        }
      />
    )
  }

  const banner = pageBanner(list, set, known)
  const dates = (signal: TrustSignal) => {
    const zone = loaded.timeZone
    const format = (iso: string) =>
      api.i18n.formatDate(new Date(`${iso}T12:00:00Z`), {
        month: "short",
        day: "numeric",
        timeZone: "UTC"
      })
    const start = signal.startsAt ? format(dayOf(signal.startsAt, zone)) : undefined
    const end = signal.endsAt ? format(previousDay(dayOf(signal.endsAt, zone))) : undefined
    if (start && end) {
      return t("list.dates", { start, end })
    }
    if (start) {
      return t("list.from", { start })
    }
    return end ? t("list.until", { end }) : ""
  }
  const conditions = (signal: TrustSignal) => {
    const countries = joinNames(
      signal.countries.map((code) => countryName(code, locale, code)),
      locale
    )
    const when = dates(signal)
    return countries && when ? t("list.countriesAndDates", { countries, dates: when }) : countries || when
  }
  const reason = (badge: RowBadge) => {
    const day = (iso: string) =>
      api.i18n.formatDate(new Date(iso), {
        month: "short",
        day: "numeric",
        timeZone: loaded.timeZone
      })
    switch (badge.kind) {
      case "off":
        return ""
      case "ended":
        return t("reason.ended", { date: day(badge.at) })
      case "scheduled":
        return t("reason.scheduled", { date: day(badge.at) })
      case "notShowing": {
        const why = badge.reason
        if (why.kind === "value") {
          return t("reason.value", { value: t(`values.${why.value}`) })
        }
        if (why.kind === "checkout") {
          return t("reason.checkout", { value: t(`valuesLower.${why.value}`) })
        }
        if (why.kind === "theme") {
          return t("reason.theme")
        }
        return why.places.length === 1
          ? t("reason.noBlockOne", { place: t(`placesLower.${why.places[0]}`) })
          : t("reason.noBlockMany")
      }
    }
  }

  const saveChanges = () => saveList(list, t("toast.saved"))

  /** The page's one banner: a failed save, then the first of pageBanner's. */
  const topBanner = () => {
    if (saveError) {
      return <SaveFailedBanner t={t} error={saveError} heading={t("saveFailed.list")} onReload={load} />
    }
    if (banner?.kind === "nothingShows") {
      return (
        <s-banner tone="warning" heading={t("banner.nothingTitle")}>
          {t("banner.nothingBody", { place: t(`placesLower.${banner.place}`) })}
          <s-button
            slot="secondary-actions"
            href={addBlockUrl(api.apiKey, banner.place, banner.template)}
            target="_blank"
          >
            {t("banner.nothingAction")}
          </s-button>
        </s-banner>
      )
    }
    if (banner?.kind === "values") {
      return (
        <s-banner
          tone="warning"
          heading={t("banner.valuesTitle", {
            count: banner.count,
            values: joinNames(
              banner.values.map((value) => t(`valuesLower.${value}`)),
              locale
            )
          })}
        >
          {[...new Set(banner.values.map((value) => t(`valueSources.${value}`)))].map((source) => {
            const value = banner.values.find((each) => t(`valueSources.${each}`) === source)
            return value ? (
              <s-button key={source} slot="secondary-actions" href={valueLink(value)}>
                {t("banner.open", { page: source })}
              </s-button>
            ) : null
          })}
        </s-banner>
      )
    }
    return null
  }

  const firstVisit = saved.length === 0 && list.length === 0

  return (
    <s-page heading={t("heading")}>
      {firstVisit ? null : (
        <s-button
          slot="primary-action"
          variant="primary"
          disabled={list.length >= maxSignals}
          onClick={() => void go({ view: "new", copyOf: undefined })}
        >
          {t("add")}
        </s-button>
      )}

      <ui-save-bar id={saveBarId} ref={saveBar}>
        {/* App Bridge reads the save button's variant and loading attributes. */}
        {/* oxlint-disable-next-line react/no-unknown-property */}
        <button variant="primary" loading={saving ? "" : undefined} onClick={() => void saveChanges()}>
          {t("edit.save")}
        </button>
        <button
          onClick={() => {
            setList(saved)
            setSaveError(undefined)
          }}
        >
          {t("edit.discard")}
        </button>
      </ui-save-bar>

      {topBanner()}

      {firstVisit ? (
        <FirstVisit
          t={t}
          set={set}
          values={values}
          saving={saving}
          onScratch={() => void go({ view: "new", copyOf: undefined })}
          onAdd={(keys: Suggestion["key"][]) => {
            const made = fromSuggestions(keys, saved)
            void saveList(made, t("toast.added", { count: made.length }))
          }}
        />
      ) : (
        <>
          <SignalList
            t={t}
            signals={list}
            values={values}
            badge={(signal) => rowBadge(signal, now, set, known)}
            conditions={conditions}
            reason={reason}
            onOpen={(id) => void go({ view: "edit", id })}
            onAdd={() => void go({ view: "new", copyOf: undefined })}
            onDuplicate={(id) => void go({ view: "new", copyOf: id })}
            onMove={(from, to) => setList((current) => moveSignal(current, from, to))}
            onToggle={(id) =>
              setList((current) =>
                current.map((signal) => (signal.id === id ? { ...signal, enabled: !signal.enabled } : signal))
              )
            }
            onDelete={(id) => {
              const index = list.findIndex((signal) => signal.id === id)
              const deleted = list[index]
              if (!deleted) {
                return
              }
              setList((signals) => signals.filter((signal) => signal.id !== id))
              api.toast.show(t("toast.removed"), {
                action: t("toast.undo"),
                onAction: () =>
                  setList((signals) =>
                    signals.some((signal) => signal.id === id)
                      ? signals
                      : [...signals.slice(0, index), deleted, ...signals.slice(index)]
                  )
              })
            }}
          />
          <WhereTheyShow t={t} locale={locale} apiKey={api.apiKey} signals={list} theme={theme} />
        </>
      )}

      {firstVisit ? null : (
        <Preview
          t={t}
          locale={locale}
          apiKey={api.apiKey}
          theme={theme}
          signals={list}
          countries={loaded.countries}
          place={previewPlace}
          country={country}
          values={values}
          now={now}
          timeZone={loaded.timeZone}
          onPlace={setPreviewPlace}
          onCountry={setPreviewCountry}
        />
      )}
      <StoreValuesSection t={t} locale={locale} data={loaded} />
    </s-page>
  )
}
