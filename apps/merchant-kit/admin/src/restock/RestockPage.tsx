import { useEffect, useRef, useState } from "preact/hooks"
import type { AdminApi } from "../adminApi"
import { SectionSwitcher } from "../SectionSwitcher"
import { dateKey, loadSales, type Sale } from "./attribution"
import { Context, download, Heading, type PendingAction, Notice, type Route, useDesk, type View } from "./components"
import { Import } from "./Import"
import { Overview, Waitlists, Requests, Details } from "./Lists"
import { day, loadDesk, type Desk } from "./model"
import { exportRequests } from "./restockApi"
import { Variant, Review, Round, Preview } from "./Rounds"
import { Sales, Order, SalesActions } from "./Sales"
import { Checks, Settings, Setup } from "./Settings"
import "./restock.css"

const sections = ["Overview", "Waitlists", "Requests", "Sales", "Settings"] as const
function Page() {
  const { desk, route, t, go, api, run, mobile, back, busy, pending } = useDesk()
  const switcher = useRef<HTMLDivElement>(null)
  const { view } = route
  const setup =
    view === "setup" ||
    (view === "Overview" &&
      !desk.entries.length &&
      !desk.activity.totals?.requests &&
      !desk.activity.totals?.held?.length &&
      !desk.activity.configured)
  const names = {
    Overview: t("restock.overview"),
    Waitlists: t("restock.waitlists"),
    Requests: t("restock.requests"),
    Sales: t("restock.sales"),
    Settings: t("restock.settings")
  }
  const actions = (
    <>
      {view !== "Overview" && (
        <s-button
          icon="upload"
          variant="secondary"
          onClick={() => {
            go({ view: "import" })
          }}
        >
          {t("restock.import")}
        </s-button>
      )}
      {!setup && (
        <s-button
          icon="download"
          variant="secondary"
          loading={pending === "export"}
          onClick={() => {
            run("export", async () => {
              const { name, file } = await exportRequests(api)
              download(name, file)
            })
          }}
        >
          {t("restock.export")}
        </s-button>
      )}
    </>
  )
  const pages: Record<View, () => preact.ComponentChildren> = {
    Overview: setup ? Setup : Overview,
    Waitlists,
    Requests,
    Sales,
    Settings,
    variant: Variant,
    detail: Details,
    review: Review,
    round: Round,
    preview: Preview,
    checks: Checks,
    setup: Setup,
    import: Import,
    activate: Import,
    sold: Sales,
    order: Order
  }
  const Current = pages[view]
  const main = sections.find((key) => key === view)
  useEffect(() => {
    window.scrollTo(0, 0)
    if (!switcher.current?.contains(document.activeElement)) {
      document.querySelector<HTMLElement>(".bis h1")?.focus({ preventScroll: true })
    }
  }, [view, route.id])
  return (
    <>
      {main && (
        <>
          <Heading title={t("restock.backInStock")} main>
            {(() => {
              if (setup) {
                return (
                  <s-button icon="upload" variant="secondary" onClick={() => go({ view: "import" })}>
                    {t("restock.importWaitlist")}
                  </s-button>
                )
              }
              if (view === "Sales") {
                return !mobile && <SalesActions />
              }
              return (
                view !== "Settings" && (
                  <>
                    {!mobile
                      ? actions
                      : view !== "Overview" && (
                          <>
                            <s-button
                              icon="menu-horizontal"
                              accessibilityLabel={t("restock.moreActions")}
                              commandFor="restock-actions"
                              loading={pending === "export"}
                            />
                            <s-menu id="restock-actions" accessibilityLabel={t("restock.moreActions")}>
                              {actions}
                            </s-menu>
                          </>
                        )}
                    {view === "Overview" && (
                      <s-button icon="search" variant="secondary" onClick={() => go({ view: "Requests" })}>
                        {t("restock.findARequest")}
                      </s-button>
                    )}
                  </>
                )
              )
            })()}
          </Heading>
          <div ref={switcher}>
            <SectionSwitcher
              label={t("restock.backInStock")}
              options={sections.map((id) => ({ id, label: names[id] }))}
              selected={main}
              selectedLabel={(section) => t("restock.selected", { section })}
              disabled={busy}
              onSelect={(id) => {
                if (id !== main) {
                  go({ view: id })
                }
              }}
            />
          </div>
        </>
      )}
      {!main &&
      !["checks", "setup", "import", "activate", "detail", "order"].includes(view) &&
      !desk.lists.some((l) => l.item.id === route.id) ? (
        <s-button variant="secondary" onClick={back}>
          {t("restock.backToWaitlists")}
        </s-button>
      ) : (
        <Current key={view + route.id} />
      )}
    </>
  )
}

export function RestockPage({ api }: { api: AdminApi }) {
  const t = api.i18n.translate
  const [loaded, set] = useState<{ desk: Desk; route: Route }>()
  const desk = loaded?.desk
  const [route, navigate] = useState<Route>({ view: "Overview" })
  const [pending, setPending] = useState<PendingAction>()
  const lockedRef = useRef(false)
  const busy = pending !== undefined
  const [error, fail] = useState(false)
  const [sales, report] = useState<Sale[] | null>()
  const [days, setDays] = useState(30)
  const [mobile, resize] = useState(() => window.matchMedia("(max-width:700px)").matches)
  const seqRef = useRef(0)
  const refresh = async () => {
    const current = ++seqRef.current
    const next = await loadDesk(api, route)
    if (current !== seqRef.current) {
      return
    }
    set({ desk: next, route })
    fail(false)
    if (!next.activity.tracking || !["Overview", "Sales", "sold", "order"].includes(route.view)) {
      report(null)
      return
    }
    report(undefined)
    void loadSales(api.query, next).then(
      (data) => {
        if (seqRef.current === current) {
          report(data)
        }
      },
      () => {
        if (seqRef.current === current) {
          report(null)
        }
      }
    )
  }
  const run = (action: PendingAction, fn: () => Promise<void>) => {
    if (lockedRef.current) {
      return
    }
    fail(false)
    lockedRef.current = true
    setPending(action)
    api.loading(true)
    void fn()
      .catch(() => {
        fail(true)
        api.toast.show(t("restock.refreshToCheckTheLatestStatusBeforeTryingAgain"), { isError: true })
      })
      .finally(() => {
        lockedRef.current = false
        setPending(undefined)
        api.loading(false)
      })
  }
  const refreshRef = useRef(refresh)
  useEffect(() => {
    refreshRef.current = refresh
  })
  useEffect(() => {
    void refreshRef.current().catch(() => fail(true))
  }, [api, route])
  useEffect(() => {
    const query = window.matchMedia("(max-width:700px)")
    const change = () => resize(query.matches)
    query.addEventListener("change", change)
    return () => {
      query.removeEventListener("change", change)
    }
  }, [api])
  useEffect(() => {
    if (route.view !== "round" || !desk?.activity.rounds.some((r) => ["ready", "sending"].includes(r.status))) {
      return
    }
    const timer = setTimeout(() => void refreshRef.current().catch(() => fail(true)), 10000)
    return () => clearTimeout(timer)
  }, [desk, route.view])
  const go = (next: Route, replace = false) => {
    const move = () => navigate({ ...next, previous: next.previous ?? (replace ? route.previous : route) })
    if (route.view === "Settings") {
      void api.saveBar.leaveConfirmation().then(move)
    } else {
      move()
    }
  }
  const back = () => navigate(route.previous ?? { view: "Overview" })
  const filtered =
    desk && sales
      ? sales.filter(
          (s) =>
            dateKey(Date.parse(s.date), desk.shop.ianaTimezone) >=
            dateKey(desk.now - ((route.view === "Overview" ? 30 : days) - 1) * day, desk.shop.ianaTimezone)
        )
      : sales
  return (
    <div className="bis">
      <main aria-busy={busy}>
        {error && (
          <Notice title={t("restock.weCouldnTFinishThatRequest")} tone="critical">
            {t("restock.refreshToCheckTheLatestStatusBeforeTryingAgain")}{" "}
            <s-button variant="secondary" loading={pending === "refresh"} onClick={() => run("refresh", refresh)}>
              {t("restock.refresh")}
            </s-button>
          </Notice>
        )}
        {desk ? (
          <Context.Provider
            value={{
              api,
              desk,
              route: loaded.route,
              back,
              go,
              busy,
              pending,
              run,
              refresh,
              mobile,
              days,
              setDays,
              sales: filtered
            }}
          >
            <Page />
          </Context.Provider>
        ) : (
          !error && <div aria-live="polite">{t("restock.loadingBackInStock")}</div>
        )}
      </main>
    </div>
  )
}
