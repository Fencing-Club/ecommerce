import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks"
import { signalKinds, isSignalKind, type SignalKind } from "../../../shared/trustBindings"
import { maxSignals, toStoredTrustSignals, type TrustSignal, type TrustSignalPlace } from "../../../shared/trustSignals"
// The Trust signals page: the store's promises in one list, where each shows, a preview, and the store values their
// sentences use. Changes to the list wait for the save bar; a signal opens in its own view. See
// docs/trust-signals-page.md.
import "./trustSignals.css"
import type { AdminApi } from "../adminApi"
import { SaveBar } from "../SaveBar"
import { WorkerError, workerJson, sendJson } from "../workerApi"
import { scoped } from "./copy"
import { FirstVisit } from "./FirstVisit"
import { addBlockUrl, Preview, StoreValuesSection, valueLink, WhereTheyShow } from "./ListSections"
import { SignalEditor } from "./SignalEditor"
import { SignalList } from "./SignalList"
import { IconTile } from "./SignalParts"
import { type SaveFailure, SaveFailedBanner } from "./SignalParts"
import {
  blankSignal,
  dayOf,
  moveSignal,
  newSignalId,
  pageBanner,
  previousDay,
  putSignal,
  type RowBadge,
  rowBadge,
  valuesSet
} from "./signalRules"
import { preset, presetIcons } from "./sources"
import { reviewReturns, returnCostNote, sampleValues, shippingExample, valuesIn } from "./storeValues"
import { type ThemeStatus } from "./themeStatus"
import { loadThemeStatus, loadTrustSignals, type TrustSignalsData } from "./trustSignalsApi"

/** Which view the page shows, kept in its address so the browser's back button returns to the list. */
type Route =
  | { view: "list" }
  | { view: "edit"; id: string; setup?: boolean }
  | { view: "new"; setup?: boolean; kind?: SignalKind; copyOf: string | undefined }

function routeFrom(search: string): Route {
  const params = new URLSearchParams(search)
  const setup = params.has("setup")
  const id = params.get("signal")
  if (id !== null) {
    return { view: "edit", id, setup }
  }
  const kind = params.get("kind")
  return params.has("new")
    ? { view: "new", setup, ...(isSignalKind(kind) ? { kind } : {}), copyOf: params.get("copy") ?? undefined }
    : { view: "list" }
}

function searchFor(route: Route) {
  if (route.view === "edit") {
    return `?${new URLSearchParams({ signal: route.id, ...(route.setup ? { setup: "" } : {}) })}`
  }
  if (route.view === "new") {
    const params = new URLSearchParams({ new: "" })
    if (route.copyOf) {
      params.set("copy", route.copyOf)
    }
    if (route.kind) {
      params.set("kind", route.kind)
    }
    if (route.setup) {
      params.set("setup", "")
    }
    return "?" + params
  }
  return ""
}

const saveBarId = "trust-signals-save-bar"
const same = (a: readonly TrustSignal[], b: readonly TrustSignal[]) => JSON.stringify(a) === JSON.stringify(b)

export function TrustSignalsPage({ api }: { api: AdminApi }) {
  const t = scoped(api.i18n.translate)
  const locale = api.i18n.locale
  const [now, setNow] = useState(() => new Date())
  const [checks, recheck] = useState(0)
  const setupRef = useRef<HTMLElementTagNameMap["s-modal"]>(null)
  const pendingRef = useRef(false)
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000)
    return () => clearInterval(timer)
  }, [])
  const [data, setData] = useState<TrustSignalsData | "failed" | "denied">()
  const [theme, setTheme] = useState<ThemeStatus | "checking" | "failed">("checking")
  const [saved, setSaved] = useState<TrustSignal[]>([])
  const [digest, setDigest] = useState<string | null>(null)
  const [list, setList] = useState<TrustSignal[]>([])
  const [route, setRoute] = useState(() => routeFrom(location.search))
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<SaveFailure>()
  const [previewPlace, setPreviewPlace] = useState<TrustSignalPlace>("product")
  const [previewCountry, setPreviewCountry] = useState<string>()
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
      .catch((error: unknown) => {
        if (current) {
          setData(
            error instanceof Error && /access[_ ]denied|permission|forbidden/i.test(error.message) ? "denied" : "failed"
          )
        }
      })
      .finally(() => {
        if (current) {
          api.loading(false)
        }
      })
    return () => {
      current = false
      api.loading(false)
    }
  }, [api, reloads])
  useEffect(() => {
    let current = true
    setTheme("checking")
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
  }, [api, reloads, checks])
  const load = () => {
    setSaveError(undefined)
    setReloads((count) => count + 1)
  }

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
    const pagePath = location.pathname
    const onMove = () => {
      if (location.pathname !== pagePath) {
        return
      }
      const now = latestRef.current
      const next = routeFrom(location.search)
      if (ownMoveRef.current || !now.unsaved) {
        ownMoveRef.current = false
        leave(now.route, next)
        return
      }
      history.pushState({ trustSignals: true }, "", `${location.pathname}${searchFor(now.route)}`)
      void api.saveBar.leaveConfirmation().then(() => {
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

  if (data === undefined || typeof data === "string") {
    return (
      <s-page heading={t("heading")}>
        {typeof data === "string" ? (
          <s-banner tone="critical" heading={t("loadFailed.heading")}>
            {data === "denied" ? t("loadFailed.denied") : null}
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
        <s-banner tone="warning">
          {t("newerVersion")}
          <s-button slot="secondary-actions" onClick={() => location.reload()}>
            {t("saveFailed.reload")}
          </s-button>
        </s-banner>
      </s-page>
    )
  }

  const loaded = data
  const set = valuesSet(loaded)
  const country =
    previewCountry ?? (loaded.countries.includes(loaded.shopCountry) ? loaded.shopCountry : (loaded.countries[0] ?? ""))
  const values = valuesIn(loaded, country, locale, now)
  const home = loaded.countries.includes(loaded.shopCountry) ? loaded.shopCountry : (loaded.countries[0] ?? "")
  const sample =
    route.view === "list" && saved.length > 0
      ? valuesIn(loaded, home, locale, now)
      : sampleValues(loaded, home, locale, now)
  const known = theme === "checking" || theme === "failed" ? undefined : theme

  async function go(next: Route) {
    await api.saveBar.leaveConfirmation()
    history.pushState({ trustSignals: true }, "", `${location.pathname}${searchFor(next)}`)
    leave(route, next)
    scrollTo(0, 0)
  }

  /** Back to the list after a signal is saved or deleted: the browser's own back when the list opened it. */
  function backToList() {
    setSaveError(undefined)
    ownMoveRef.current = Boolean(history.state?.trustSignals)
    if (history.state?.trustSignals) {
      history.back()
    } else {
      history.replaceState(null, "", location.pathname)
      setRoute({ view: "list" })
    }
  }

  async function saveList(next: TrustSignal[], message: string) {
    if (pendingRef.current) {
      return false
    }
    pendingRef.current = true
    setSaving(true)
    setSaveError(undefined)
    try {
      const { digest: nextDigest } = await workerJson<{ digest: string }>(
        api,
        "/api/trust-signals",
        sendJson("PUT", { list: toStoredTrustSignals(next), digest })
      )
      if (!nextDigest) {
        throw new Error("Missing saved digest")
      }
      setSaved(next)
      setList(next)
      setDigest(nextDigest)
      api.toast.show(message)
      return true
    } catch (error) {
      const status = error instanceof WorkerError ? error.status : 0
      if (status === 409) {
        setSaveError("stale")
      } else if (status === 401 || status === 403) {
        setSaveError("denied")
      } else if (status === 413) {
        setSaveError("tooLarge")
      } else if (status === 400) {
        setSaveError("invalid")
      } else {
        setSaveError("failed")
      }
      return false
    } finally {
      pendingRef.current = false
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
    const kind = route.view === "new" ? route.kind : undefined
    const initial = kind
      ? preset(id, kind, t, !!loaded.policies?.some((p) => p.type === "SHIPPING_POLICY"))
      : blankSignal(id)
    const signal = original ?? (copied ? { ...copied, id, translations: { ...copied.translations } } : initial)
    return (
      <SignalEditor
        key={route.view === "edit" ? route.id : `new-${route.copyOf ?? route.kind ?? ""}`}
        api={api}
        data={loaded}
        t={t}
        signal={signal}
        setup={route.setup}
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
    const countries = api.i18n.formatList(signal.countries.map((code) => api.i18n.formatCountry(code)))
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
      return (
        <SaveFailedBanner
          onRetry={() => void saveChanges()}
          draft={list}
          t={t}
          error={saveError}
          heading={t("saveFailed.list")}
          onReload={load}
        />
      )
    }
    if (banner?.kind === "nothingShows") {
      return (
        <s-banner tone="warning" heading={t("banner.nothingTitle")}>
          {t("banner.nothingBody", { place: t(`placesLower.${banner.place}`) })}
          <s-button
            slot="secondary-actions"
            href={addBlockUrl(api.appId, banner.place, banner.template, theme)}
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
            values: api.i18n.formatList(banner.values.map((value) => t(`valuesLower.${value}`)))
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

  function openPreset(kind: SignalKind, setup = false) {
    const existing = kind === "custom" || kind === "guarantee" ? undefined : list.find((s) => s.kind === kind)
    void go(existing ? { view: "edit", id: existing.id, setup } : { view: "new", copyOf: undefined, kind, setup })
  }
  const review = list.find((signal) => reviewReturns(signal, loaded.facts, t))
  const firstVisit = saved.length === 0 && list.length === 0
  const example = firstVisit ? shippingExample(loaded, now) : undefined

  return (
    <main className="trust-workspace">
      <header>
        <h1>{t("heading")}</h1>
        {!firstVisit ? (
          <div className="trust-setup">
            <s-button
              icon="adjust"
              onClick={() => {
                if (list.filter((signal) => signal.kind === "shipping-and-arrival").length > 1) {
                  setupRef.current?.showOverlay()
                } else {
                  openPreset("shipping-and-arrival", true)
                }
              }}
            >
              {t("dynamic.setup")}
            </s-button>
          </div>
        ) : null}
        {firstVisit ? null : (
          <s-button
            variant="primary"
            disabled={saving || list.length >= maxSignals}
            icon="plus"
            commandFor="trust-add"
            command="--show"
          >
            {t("add")}
          </s-button>
        )}
      </header>
      <s-modal id="trust-settings" ref={setupRef} heading={t("dynamic.chooseSignal")}>
        <s-stack gap="base">
          {list
            .filter((s) => s.kind === "shipping-and-arrival")
            .map((signal) => (
              <s-button
                key={signal.id}
                commandFor="trust-settings"
                command="--hide"
                onClick={() => void go({ view: "edit", id: signal.id, setup: true })}
              >
                {signal.name || signal.text} ({signal.id})
              </s-button>
            ))}
        </s-stack>
      </s-modal>
      <s-modal id="trust-add" heading={t("add")}>
        <s-stack gap="small-200">
          {signalKinds.map((kind, index) => (
            <div key={kind}>
              {index === 0 || index === 4 ? <h2>{t(index === 0 ? "dynamic.delivery" : "dynamic.policies")}</h2> : null}
              <s-clickable
                padding="base"
                borderRadius="base"
                onClick={() => {
                  openPreset(kind)
                }}
                commandFor="trust-add"
                command="--hide"
              >
                <div className="trust-preset">
                  <IconTile icon={presetIcons[kind]} />
                  <div>
                    <strong>{t("dynamic.names." + kind)}</strong>
                    <div className="trust-detail">{t("dynamic.descriptions." + kind)}</div>
                  </div>
                  {kind !== "custom" && kind !== "guarantee" && list.some((s) => s.kind === kind) ? (
                    <s-badge>{t("dynamic.inUse")}</s-badge>
                  ) : (
                    <s-icon type="chevron-right" />
                  )}
                </div>
              </s-clickable>
            </div>
          ))}
        </s-stack>
      </s-modal>
      <SaveBar
        id={saveBarId}
        api={api}
        dirty={dirty}
        saving={saving}
        onSave={() => void saveChanges()}
        onDiscard={() => {
          setList(saved)
          setSaveError(undefined)
        }}
      />

      {review && !saveError ? (
        <s-banner tone="warning" heading={t("edit.review")}>
          {returnCostNote(review, loaded.facts, t)}
          <s-button slot="secondary-actions" onClick={() => void go({ view: "edit", id: review.id })}>
            {t("edit.reviewAction")}
          </s-button>
        </s-banner>
      ) : null}

      {topBanner()}
      <div className={firstVisit ? "trust-column trust-first" : "trust-columns"}>
        <div className="trust-column">
          {firstVisit ? (
            <FirstVisit
              t={t}
              set={set}
              values={sample}
              shippingCountry={example ? api.i18n.formatCountry(example) : undefined}
              saving={saving}
              onSetup={() => openPreset("shipping-and-arrival", true)}
              onScratch={() => void go({ view: "new", copyOf: undefined })}
              onAdd={(made) => {
                void saveList(made, t("toast.added", { count: made.length }))
              }}
            />
          ) : (
            <>
              <div inert={saving} style={{ overflowWrap: "anywhere" }}>
                <SignalList
                  t={t}
                  signals={list}
                  values={sample}
                  badge={(signal) => rowBadge(signal, now, set, known)}
                  conditions={conditions}
                  reason={reason}
                  onOpen={(id) => void go({ view: "edit", id })}
                  placeNames={(signal) =>
                    api.i18n.formatList(
                      signal.places.map((place) => t("places." + place)),
                      { type: "unit" }
                    )
                  }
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
              </div>
              <WhereTheyShow
                onCheck={() => recheck((count) => count + 1)}
                t={t}
                appId={api.appId}
                signals={list}
                theme={theme}
              />
            </>
          )}
        </div>
        <div className="trust-column">
          {firstVisit ? null : (
            <Preview
              query={api.query}
              data={loaded}
              locales={loaded.locales}
              currency={loaded.currency}
              t={t}
              i18n={api.i18n}
              appId={api.appId}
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
          {firstVisit ? null : <StoreValuesSection t={t} i18n={api.i18n} data={loaded} />}
        </div>
      </div>
    </main>
  )
}
