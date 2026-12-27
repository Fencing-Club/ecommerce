import { useState } from "preact/hooks"
import { calendarTime, instants, activeJob } from "../../../shared/blogWriter"
import { Ideas } from "./Ideas"
import { type Tools, when } from "./workspace"

export function Planner({ tools }: { tools: Tools }) {
  const { space, t, call, busy, tab, setTab } = tools
  const { ideas, settings, jobs } = space
  const { zone, automation } = settings
  const [selected, select] = useState<string[]>([])
  const [date, setDate] = useState("")
  const [now] = useState(() => Date.now())
  const [month, setMonth] = useState(calendarTime(tools.calendarDate ?? now, zone).slice(0, 7))
  const [late, setLate] = useState(false)
  const [kind, setKind] = useState("manual")
  const [moving, move] = useState("")
  const [events, showEvents] = useState("allEvents")
  const [grid, showGrid] = useState(true)
  const available = ideas.filter((i) => i.status === "approved" && !jobs.some((j) => j.target === i.id && activeJob(j)))
  const times = instants(date, zone)
  const at = late ? times.at(-1) : times[0]
  const tasks = jobs
    .filter((j) => ["draft", "reminder", "manual"].includes(j.kind) && j.state !== "canceled")
    .toSorted((a, b) => a.due - b.due)
  const agenda = tasks.filter((j) => events !== "publishingOnly" && calendarTime(j.due, zone).startsWith(month))
  const publications = space.articles
    .flatMap((article) => {
      const remote = article.remote
      const due = remote?.scheduledFor ?? remote?.publishedAt
      return due && remote && events !== "writingOnly" && calendarTime(due, zone).startsWith(month)
        ? [
            {
              article,
              due,
              title: article.history.find((h) => h.id === remote.revision)?.title ?? article.history[0].title,
              id: article.id,
              status: remote.published ? "live" : "scheduledShopify"
            }
          ]
        : []
    })
    .toSorted((a, b) => a.due - b.due)
  const start = Date.parse(month + "-01T00:00Z")
  const days = Number.isFinite(start)
    ? new Date(Date.UTC(new Date(start).getUTCFullYear(), new Date(start).getUTCMonth() + 1, 0)).getUTCDate()
    : 0
  if (tab === "schedule") {
    return (
      <div className="bw-list">
        <div className="bw-side">
          <s-section>
            <div className="bw-list">
              <div className="bw-foot">
                <s-heading>{t("calendar")}</s-heading>
                <s-select label={t("eventFilter")} value={events} onChange={(e) => showEvents(e.currentTarget.value)}>
                  {["allEvents", "writingOnly", "publishingOnly"].map((k) => (
                    <s-option key={k} value={k}>
                      {t(k)}
                    </s-option>
                  ))}
                </s-select>
                <input
                  className="bw-date"
                  aria-label={t("month")}
                  type="month"
                  value={month}
                  onInput={(e) => setMonth(e.currentTarget.value)}
                />
              </div>
              <div className="bw-foot">
                <s-text color="subdued">
                  {zone} / {t("calendarHint")}
                </s-text>
                <div className="bw-month-toggle">
                  <s-button onClick={() => showGrid(!grid)}>{t(grid ? "agenda" : "month")}</s-button>
                </div>
              </div>
              {grid && (
                <div className="bw-calendar">
                  {Array.from({ length: 7 }, (_, i) => (
                    <strong key={i}>
                      {new Intl.DateTimeFormat(undefined, { weekday: "short", timeZone: "UTC" }).format(
                        Date.UTC(2026, 0, 4 + i)
                      )}
                    </strong>
                  ))}
                  {Array.from({ length: days }, (_, i) => {
                    const day = month + "-" + String(i + 1).padStart(2, "0")
                    const writing = agenda.filter((j) => calendarTime(j.due, zone).startsWith(day))
                    return (
                      <button
                        type="button"
                        key={day}
                        aria-label={
                          day +
                          " " +
                          [
                            ...writing.map((j) => j.title),
                            ...publications
                              .filter((p) => calendarTime(p.due, zone).startsWith(day))
                              .map((p) => p.title + " " + t(p.status))
                          ].join(", ")
                        }
                        style={i === 0 ? { gridColumnStart: new Date(start).getUTCDay() + 1 } : undefined}
                        aria-pressed={date.startsWith(day)}
                        onClick={() => setDate(day + "T09:00")}
                      >
                        {i + 1}
                        {writing.map((j) => (
                          <span className="bw-writing-event" key={j.id}>
                            {j.title}
                            <small>{t("jobs." + j.kind)}</small>
                          </span>
                        ))}
                        {publications
                          .filter((p) => calendarTime(p.due, zone).startsWith(day))
                          .map((p) => (
                            <span className={p.article.remote?.published ? "" : "bw-publish-event"} key={p.id}>
                              {p.title}
                              <small>
                                {p.article.remote?.published
                                  ? t("live")
                                  : t("publishesAt", { time: calendarTime(p.due, zone).slice(-5) })}
                              </small>
                            </span>
                          ))}
                      </button>
                    )
                  })}
                </div>
              )}
              <s-heading>{t("agenda")}</s-heading>
              {!agenda.length && !publications.length && <s-text color="subdued">{t("noDates")}</s-text>}
              {[...agenda, ...publications]
                .sort((a, b) => a.due - b.due)
                .map((j) =>
                  "status" in j ? (
                    <div className="bw-line" key={j.id}>
                      <div className="bw-foot">
                        <div className="bw-list">
                          <strong>{j.title}</strong>
                          <span>{when(j.due, zone)}</span>
                        </div>
                        <s-badge tone={j.article.remote?.published ? "success" : "info"}>{t(j.status)}</s-badge>
                        <s-button
                          disabled={busy}
                          onClick={() =>
                            j.article.remote?.published ? tools.performance(j.id) : tools.beginPublication(j.id)
                          }
                        >
                          {t(j.article.remote?.published ? "performance" : "managePublication")}
                        </s-button>
                      </div>
                    </div>
                  ) : (
                    <div className="bw-line" key={j.id}>
                      <strong>{j.title}</strong>
                      <div>
                        {when(j.due, zone)} / {t("jobs." + j.kind)} / {t(j.state)}
                      </div>
                      {j.state === "waiting" && (
                        <div className="bw-actions">
                          <s-button
                            onClick={() => {
                              move(j.id)
                              setDate(calendarTime(j.due, zone))
                              setKind(j.kind)
                            }}
                          >
                            {t("move")}
                          </s-button>
                          <s-button onClick={() => call({ action: "cancel", id: j.id })}>{t("cancel")}</s-button>
                        </div>
                      )}
                    </div>
                  )
                )}
            </div>
          </s-section>
        </div>
        {events !== "publishingOnly" && (
          <s-section>
            <div className="bw-list">
              <s-heading>{moving ? t("move") : t("plan")}</s-heading>
              {!moving && (
                <>
                  {!available.length && <s-button onClick={() => setTab("ideas")}>{t("approveFirst")}</s-button>}
                  {available.map((i) => (
                    <div key={i.id}>
                      <s-checkbox
                        label={i.title}
                        checked={selected.includes(i.id)}
                        disabled={!selected.includes(i.id) && selected.length >= 10}
                        onChange={(e) =>
                          select(e.currentTarget.checked ? [...selected, i.id] : selected.filter((id) => id !== i.id))
                        }
                      />
                      {selected.includes(i.id) && (
                        <p>
                          {i.question} {i.brief}
                        </p>
                      )}
                    </div>
                  ))}
                  <s-select label={t("task")} value={kind} onChange={(e) => setKind(e.currentTarget.value)}>
                    {["manual", ...(automation ? ["draft"] : [])].map((k) => (
                      <s-option key={k} value={k}>
                        {t("jobs." + k)}
                      </s-option>
                    ))}
                  </s-select>
                </>
              )}
              <label className="bw-list">
                {t("date")} ({zone})
                <input
                  className="bw-date"
                  type="datetime-local"
                  value={date}
                  onInput={(e) => {
                    setDate(e.currentTarget.value)
                    setLate(false)
                  }}
                />
              </label>
              {times.length > 1 && (
                <s-checkbox label={t("later")} checked={late} onChange={(e) => setLate(e.currentTarget.checked)} />
              )}
              {date && <s-text color="subdued">{at ? new Date(at).toUTCString() : t("error.time")}</s-text>}
              <s-text color="subdued">{kind === "draft" ? t("willDraft") : t("willRemind")}</s-text>
              <div className="bw-actions">
                <s-button
                  variant="primary"
                  disabled={busy || !at || at <= now || (!moving && !selected.length)}
                  onClick={async () => {
                    const resolved = { local: date, at }
                    if (
                      await call(
                        moving
                          ? { action: "reschedule", id: moving, date: resolved }
                          : { action: "plan", items: selected.map((id) => ({ id, kind, date: resolved })) }
                      )
                    ) {
                      select([])
                      move("")
                      setMonth(date.slice(0, 7))
                    }
                  }}
                >
                  {moving ? t("move") : t("confirmDates")}
                </s-button>
                {moving && <s-button onClick={() => move("")}>{t("cancel")}</s-button>}
              </div>
            </div>
          </s-section>
        )}
      </div>
    )
  }
  return (
    <Ideas
      tools={tools}
      schedule={(id) => {
        select([id])
        setTab("schedule")
      }}
    />
  )
}
