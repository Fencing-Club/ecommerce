import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks"
import { request } from "../../../shared/adminApi"
import {
  activeJob,
  calendarTime,
  instants,
  type Article,
  type DocBody,
  type WorkspaceResponse
} from "../../../shared/blogWriter"
import { Accordion } from "./Accordion"
import { type Tools, when } from "./workspace"

export function ArticlePreview({ body, title }: { body: string; title: string }) {
  return (
    <iframe
      className="bw-preview"
      title={title}
      sandbox=""
      srcDoc={
        '<meta http-equiv="Content-Security-Policy" content="default-src &apos;none&apos;; img-src https: data:; style-src &apos;unsafe-inline&apos;"><style>body{font:16px/1.6 system-ui;color:#303030}img{max-width:100%}</style>' +
        body
      }
    />
  )
}

export function canSchedule(article: Article, tools: Tools) {
  const head = article.history[0]
  return (
    tools.space.features.publish &&
    !article.pending &&
    !article.remote?.published &&
    !!head.approved &&
    !tools.space.jobs.some((job) => job.revision === head.id && job.kind === "review" && activeJob(job))
  )
}

type PanelProps = {
  tools: Tools
  article: Article
  doc: DocBody
  schedule?: boolean
  back?: () => void
  complete: (outcome: string) => void
}
function publicationZone(zone: string, at: number) {
  function name(timeZoneName: "longGeneric" | "longOffset") {
    return new Intl.DateTimeFormat(undefined, { timeZone: zone, timeZoneName })
      .formatToParts(at)
      .find((p) => p.type === "timeZoneName")?.value
  }
  const local = name("longGeneric") ?? zone
  const offset = name("longOffset")
  return offset && offset !== local ? local + " (" + offset + ")" : local
}
export function PublicationPanel({ tools, article, doc, schedule, back, complete }: PanelProps) {
  const { api, space, busy, call, t } = tools
  const { zone } = space.settings
  const previous = article.remote?.scheduledFor
  const head = article.history[0]
  const [timing, setTiming] = useState(schedule || previous ? "schedule" : "publish")
  const [local, setLocal] = useState(previous ? calendarTime(previous, zone) : "")
  const [late, later] = useState(!!previous && instants(local, zone).indexOf(previous) > 0)
  const [now, tick] = useState(Date.now)
  const [destination, setDestination] = useState<{ id: string; title: string } | null>()
  const [cancelVersion, cancel] = useState<number>()
  const [retry, reload] = useState(0)
  const [initial] = useState({ zone, previous, revision: head.id })
  const [date = "", time = ""] = local.split("T")
  const times = instants(local, zone)
  const at = late ? times.at(-1) : times[0]
  const expired = !!previous && previous <= now
  const changed =
    initial.zone !== zone ||
    initial.previous !== previous ||
    initial.revision !== head.id ||
    (cancelVersion !== undefined && cancelVersion !== space.version)
  const ready = doc.author.trim() && doc.blog && doc.handle && doc.body
  const valid = !!at && at > now && at !== previous && local.length === 16
  const scheduled = timing === "schedule"
  const enabled = canSchedule(article, tools) && space.features.write && space.features.handoff !== false
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 15000)
    return () => clearInterval(timer)
  }, [])
  useEffect(() => {
    let current = true
    if (doc.blog) {
      void request<{ blog: { id: string; title: string } | null }>(
        api.query,
        "query WriterScheduleBlog($id:ID!){blog(id:$id){id title}}",
        { id: doc.blog }
      )
        .then(({ blog }) => {
          if (current) {
            setDestination(blog?.id === doc.blog ? blog : null)
          }
        })
        .catch(() => {
          if (current) {
            setDestination(null)
          }
        })
    }
    return () => {
      current = false
    }
  }, [api, doc.blog, retry])
  const canceling = cancelVersion !== undefined
  const disabled =
    busy ||
    expired ||
    changed ||
    !enabled ||
    (!canceling && (!ready || destination?.id !== doc.blog || (scheduled && !valid)))
  async function submit() {
    if (disabled || (scheduled && !canceling && (!at || at <= Date.now()))) {
      return
    }
    const result = await call({
      action: "handoff",
      id: article.id,
      base: head.id,
      mode: canceling ? "cancelPublication" : timing,
      date: !canceling && scheduled ? { at, local } : undefined
    })
    if (result) {
      const message = scheduled ? "scheduledShopify" : "publishSuccess"
      complete(canceling ? "publicationCanceled" : message)
    }
  }
  const actionLabel = scheduled ? "schedulePublication" : "publish"
  function change(value: string) {
    setLocal(value)
    later(false)
  }
  return (
    <s-section>
      <div className="bw-list bw-publication">
        <div className="bw-between">
          <s-heading>{t(previous ? "managePublication" : "publishHeading")}</s-heading>
          <s-badge tone="success">{t("approved")}</s-badge>
        </div>
        <div className="bw-between">
          <s-text color="subdued">{t("blogDestination")}</s-text>
          <strong>{destination?.title ?? "—"}</strong>
        </div>
        <div className="bw-between">
          <s-text color="subdued">{t("approvedVersion")}</s-text>
          <strong>{article.history.length}</strong>
        </div>
        {(!ready || destination === null) && (
          <s-banner tone="warning" heading={t(!ready ? "checkMetadata" : "error.denied")}>
            {ready && <s-button onClick={() => reload(retry + 1)}>{t("retry")}</s-button>}
          </s-banner>
        )}
        {changed && <s-banner tone="warning" heading={t("error.changed")} />}
        {previous && (
          <>
            <s-banner heading={t("scheduledAt", { date: when(previous, zone), zone })}>{t("lockedCopy")}</s-banner>
            <s-button
              disabled={busy}
              onClick={() => call({ action: "publicationStatus", id: article.id, base: head.id })}
            >
              {t("checkStatus")}
            </s-button>
          </>
        )}
        {expired && <s-text>{t("checkSchedule")}</s-text>}
        {!expired && canceling && (
          <>
            <s-heading>{t("confirmCancel")}</s-heading>
            <s-text>{t("keptHidden")}</s-text>
            <div className="bw-end">
              <s-button disabled={busy} onClick={() => cancel(undefined)}>
                {t("keepSchedule")}
              </s-button>
              <s-button variant="primary" tone="critical" disabled={disabled} onClick={submit}>
                {t("cancelPublication")}
              </s-button>
            </div>
          </>
        )}
        {!expired && !canceling && (
          <>
            <s-divider />
            {!previous && (
              <s-choice-list
                name="publicationTiming"
                label={t("publishTiming")}
                labelAccessibilityVisibility="exclusive"
                values={[timing]}
                disabled={busy}
                onChange={(e) => setTiming(e.currentTarget.values[0] === "schedule" ? "schedule" : "publish")}
              >
                <s-choice value="publish">{t("publish")}</s-choice>
                <s-choice value="schedule">{t("publishLater")}</s-choice>
              </s-choice-list>
            )}
            {scheduled && (
              <>
                <div className="bw-datetime">
                  <s-date-field
                    label={t("publicationDate")}
                    value={date}
                    disabled={busy}
                    onChange={(e) => change(e.currentTarget.value + "T" + time)}
                  />
                  <label className="bw-time">
                    {t("publicationTime")}
                    <input
                      className="bw-date"
                      type="time"
                      value={time}
                      disabled={busy}
                      onInput={(e) => change(date + "T" + e.currentTarget.value)}
                    />
                  </label>
                </div>
                <s-text color="subdued">{publicationZone(zone, at ?? now)}</s-text>
                {times.length > 1 && (
                  <s-checkbox
                    label={t("later")}
                    disabled={busy}
                    checked={late}
                    onChange={(e) => later(e.currentTarget.checked)}
                  />
                )}
                {date && time && !valid && (
                  <s-text>{t(previous && at === previous ? "pickDifferent" : "error.time")}</s-text>
                )}
              </>
            )}
            <s-divider />
            <s-text color="subdued">{t(scheduled ? "automaticPublication" : "publishHint")}</s-text>
            <div className={back ? "bw-end" : "bw-list"}>
              {back && (
                <s-button variant="tertiary" disabled={busy} onClick={back}>
                  {t("cancel")}
                </s-button>
              )}
              <s-button variant="primary" inlineSize={back ? "auto" : "fill"} disabled={disabled} onClick={submit}>
                {t(previous ? "confirmTime" : actionLabel)}
              </s-button>
            </div>
            {previous && (
              <s-button tone="critical" disabled={busy} onClick={() => cancel(space.version)}>
                {t("cancelPublication")}
              </s-button>
            )}
          </>
        )}
      </div>
    </s-section>
  )
}
export function Publishing({ tools, open }: { tools: Tools; open: (result: WorkspaceResponse) => void }) {
  const { publishing, publicationOrigin, call, busy, space, setTab, t } = tools
  const { zone } = space.settings
  const [id, select] = useState(publishing)
  const article = space.articles.find((a) => a.id === id)
  const head = article?.history[0]
  const previous = article?.remote?.scheduledFor
  const [outcome, finish] = useState(tools.publicationResult)
  const [snapshot, review] = useState<WorkspaceResponse>()
  const [loading, load] = useState(false)
  const [retry, reload] = useState(0)
  const eligible = space.articles.filter((a) => canSchedule(a, tools) && !a.remote?.scheduledFor)
  const callRef = useRef(call)
  useLayoutEffect(() => {
    callRef.current = call
  })
  const revision = head?.id
  const blocked = !!article?.pending
  useEffect(() => {
    if (!id || !revision || blocked || outcome) {
      return
    }
    let active = true
    load(true)
    void callRef.current({ action: "open", id, revision }).then((r) => {
      if (active) {
        review(r || undefined)
        load(false)
      }
    })
    return () => {
      active = false
    }
  }, [id, revision, blocked, retry, outcome])
  const backToList = () => setTab(publicationOrigin, previous)
  const back = (
    <div>
      <s-button variant="tertiary" icon="arrow-left" disabled={busy} onClick={backToList}>
        {t(publicationOrigin)}
      </s-button>
    </div>
  )
  const gid = article?.pending?.gid ?? article?.remote?.gid
  const blog = article?.pending?.blog ?? article?.remote?.blog
  const link =
    gid && blog
      ? "shopify://admin/blogs/" + blog.split("/").at(-1) + "/articles/" + gid.split("/").at(-1)
      : "shopify://admin/articles"
  if (article?.pending) {
    return (
      <>
        {back}
        <s-section>
          <div className="bw-list">
            <s-banner tone="warning" heading={t("checkSchedule")}>
              {t("unknownSchedule")}
            </s-banner>
            <a href={link} target="_top">
              {t("checkShopify")}
            </a>
            {gid && (
              <s-button
                disabled={busy}
                onClick={() => call({ action: "handoff", mode: "reconcile", gid, id, base: head?.id })}
              >
                {t("reconcile")}
              </s-button>
            )}
            <s-button onClick={() => setTab("articles")}>{t("articles")}</s-button>
          </div>
        </s-section>
      </>
    )
  }
  if (outcome || article?.remote?.published) {
    return (
      <>
        {back}
        <s-section>
          <div className="bw-list">
            <s-banner tone="success" heading={t(article?.remote?.published ? "publishSuccess" : outcome)}>
              {head?.title}
            </s-banner>
            {previous && (
              <strong>
                {when(previous, zone)} ({zone})
              </strong>
            )}
            {outcome === "publicationCanceled" && <s-text>{t("hiddenAgain")}</s-text>}
            <div className="bw-actions">
              {article?.remote?.published ? (
                <>
                  <a href={article.remote.url} target="_blank" rel="noreferrer">
                    {t("visit")}
                  </a>
                  <s-button onClick={() => tools.performance(id)}>{t("performance")}</s-button>
                </>
              ) : (
                <s-button variant="primary" onClick={() => setTab("schedule", previous)}>
                  {t("viewCalendar")}
                </s-button>
              )}
              {previous && <s-button onClick={() => finish("")}>{t("managePublication")}</s-button>}
              <a href={link} target="_top">
                {t("checkShopify")}
              </a>
              <s-button onClick={() => setTab("articles")}>{t("articles")}</s-button>
            </div>
          </div>
        </s-section>
      </>
    )
  }
  if (!id) {
    return (
      <>
        {back}
        <s-section>
          <div className="bw-list">
            <s-heading>{t("approvedArticle")}</s-heading>
            <s-text color="subdued">{t(eligible.length ? "pickApproved" : "needsApproval")}</s-text>
            {eligible.map((a) => (
              <div className="bw-between bw-line" key={a.id}>
                <strong>{a.history[0].title}</strong>
                <s-button onClick={() => select(a.id)}>{t("chooseTiming")}</s-button>
              </div>
            ))}
            <div>
              <s-button onClick={() => setTab("articles")}>{t("articles")}</s-button>
            </div>
          </div>
        </s-section>
      </>
    )
  }
  if (!article || !head || !canSchedule(article, tools) || !space.features.write || space.features.handoff === false) {
    return (
      <>
        {back}
        <s-banner
          tone="warning"
          heading={t(!space.features.write || space.features.handoff === false ? "unavailableWrite" : "needsApproval")}
        />
      </>
    )
  }
  if (!snapshot?.document || snapshot.articleId !== id || snapshot.revisionId !== revision) {
    return (
      <>
        {back}
        {loading ? (
          <s-text>{t("loadingPreview")}</s-text>
        ) : (
          <s-button disabled={busy} onClick={() => reload(retry + 1)}>
            {t("retry")}
          </s-button>
        )}
      </>
    )
  }
  const doc = snapshot.document
  const preview = (
    <>
      <strong className="bw-preview-title">{head.title}</strong>
      <s-text color="subdued">
        {doc.author}, {t("versionNumber", { number: article.history.length })}
      </s-text>
      <ArticlePreview title={t("readerPreview")} body={doc.body} />
    </>
  )
  return (
    <>
      <div className="bw-between">
        {back}
        {!previous && (
          <s-button disabled={busy} onClick={() => open(snapshot)}>
            {t("changeDraft")}
          </s-button>
        )}
      </div>
      <div className="bw-workspace bw-publishing">
        <div className="bw-reader">
          <s-section>
            <div className="bw-list">
              <s-heading>{t("previewHeading")}</s-heading>
              <s-divider />
              {preview}
            </div>
          </s-section>
        </div>
        <div className="bw-list">
          <strong className="bw-small-title">{head.title}</strong>
          <PublicationPanel
            key={revision}
            article={article}
            tools={tools}
            doc={doc}
            schedule={publicationOrigin === "schedule"}
            back={backToList}
            complete={finish}
          />
          {previous && (
            <a href={link} target="_top">
              {t("checkShopify")}
            </a>
          )}
          <div className="bw-small-title">
            <Accordion label={t("previewHeading")}>{preview}</Accordion>
          </div>
        </div>
      </div>
    </>
  )
}
