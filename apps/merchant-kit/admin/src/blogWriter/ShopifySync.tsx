import { activeJob, storeKinds, type Workspace } from "../../../shared/blogWriter"
import { type Tools, when } from "./workspace"

const icons = { products: "product", pages: "page", articles: "blog" } as const

function summary(space: Workspace) {
  const rows = storeKinds.map((kind) => {
    const source = space.sources.find((s) => s.kind === kind)
    const job = source && space.jobs.find((j) => j.target === source.id && j.kind === "refresh")
    const progress = source?.progress
    const failed = job?.state === "failed"
    const waiting = job && activeJob(job) && job.reason === "unavailable"
    const finished = progress?.stage === "ready" || progress?.stage === "preparing"
    const pending = !progress || (progress.stage === "counting" && !job?.attempts && job?.state !== "working")
    return { kind, source, progress, failed, finished, pending, retry: waiting ? job.due : 0 }
  })
  const on = space.shopifySync
  const access = space.features.read && space.features.products
  const running =
    on &&
    rows.some(
      (r) =>
        r.progress ||
        (r.source && space.jobs.some((j) => j.target === r.source?.id && j.kind === "refresh" && activeJob(j)))
    )
  const failed = running && rows.find((r) => r.failed)
  const retry = running && rows.find((r) => r.retry)?.retry
  const complete = rows.every((r) => r.source?.completed)
  const last = complete ? Math.min(...rows.map((r) => r.source?.completed ?? 0)) : undefined
  const processed = rows.reduce((n, r) => n + (r.progress?.processed ?? 0), 0)
  const known = rows.every((r) => r.progress?.total !== undefined)
  const total = rows.reduce((n, r) => n + (r.progress?.total ?? 0), 0)
  const percent = known && total ? Math.min(99, Math.round((100 * processed) / total)) : undefined
  const empty = complete && rows.every((r) => !r.source?.count)
  const preparing = rows.every((r) => r.finished)
  const delta = rows.some((r) => r.progress?.delta)
  const unchanged = rows.every((r) => r.source?.unchanged)
  const denied = !access || rows.some((r) => r.source?.unavailable && r.failed)
  const busy = rows.some(
    (r) => r.source && space.jobs.some((j) => j.target === r.source?.id && j.kind === "refresh" && activeJob(j))
  )
  return {
    rows,
    on,
    running,
    failed,
    retry,
    last,
    processed,
    percent,
    total,
    empty,
    preparing,
    delta,
    unchanged,
    denied,
    busy
  }
}
const format = (n: number) => n.toLocaleString()
export function ShopifySync({ tools, inspect }: { tools: Tools; inspect?: () => void }) {
  const { space, api, call, busy, t, setProblem } = tools
  const {
    rows,
    on,
    running,
    failed,
    retry,
    last,
    processed,
    percent,
    total,
    empty,
    preparing,
    delta,
    unchanged,
    denied,
    busy: active
  } = summary(space)
  const label = (key: string, args?: Record<string, string | number>) => t("shopSync." + key, args)
  const stamp = when(last, space.settings.zone)
  const values = { count: format(processed), total: format(total) }
  const progressText = () => {
    if (!processed && percent === undefined) {
      return label(delta ? "checking" : "first")
    }
    if (rows.some((r) => r.progress?.skipped)) {
      if (percent !== undefined) {
        return label("processedTotal", values)
      }
      return label(processed === 1 ? "processedOne" : "processed", values)
    }
    if (percent === undefined) {
      return label(processed === 1 ? "importOne" : "imported", values)
    }
    return label(delta ? "changes" : "items", values)
  }
  async function toggle(checked: boolean) {
    if (checked && denied) {
      try {
        const result = await api.scopes?.request(["read_online_store_pages"])
        if (result?.result !== "granted-all") {
          setProblem(t("error.denied"))
          return
        }
      } catch {
        setProblem(t("error.denied"))
        return
      }
    }
    await call({ action: "syncStore", enabled: checked })
  }
  const stampText = label("last", { date: stamp })
  function status() {
    if (!on) {
      return {
        title: label("off"),
        body: last ? label("offSaved") : label("offStart"),
        icon: <s-icon type="pause-circle" />
      }
    }
    if (denied) {
      return { title: label("access"), body: t("contentAccess"), icon: <s-icon type="lock" tone="warning" /> }
    }
    if (failed) {
      return {
        title: label("interrupted"),
        body: label("failed." + failed.kind),
        icon: <s-icon type="alert-circle" tone="critical" />
      }
    }
    if (retry) {
      const minutes = Math.ceil((retry - (space.checkedAt ?? retry)) / 60000)
      const title = minutes > 1 ? label("retryIn", { minutes }) : label("shortly")
      return { title, body: label("resume"), icon: <s-icon type="clock" tone="warning" /> }
    }
    if (running) {
      if (!preparing) {
        return
      }
      return {
        title: label("preparing"),
        body: label("makingSearchable"),
        icon: <s-spinner accessibilityLabel={t("working")} />
      }
    }
    if (empty) {
      return { title: label("empty"), body: label("emptyHint"), icon: <s-icon type="product" /> }
    }
    if (!last) {
      return { title: t("syncPending"), body: t("dailyContent"), icon: <s-icon type="clock" /> }
    }
    return {
      title: label("current"),
      body: unchanged ? label("same", { date: stamp }) : stampText,
      icon: <s-icon type="check-circle" tone="success" />
    }
  }
  const previous = last ? stampText : ""
  const state = status()
  const meter = running && !denied && !failed && !preparing
  const saved = running && last
  return (
    <s-section>
      <div className="bw-sync">
        <div className="bw-between">
          <s-heading>{t("store")}</s-heading>
          <s-switch
            label={t("syncShopify")}
            labelAccessibilityVisibility="exclusive"
            checked={on}
            disabled={busy || (!on && !space.features.products)}
            onChange={(e) => {
              const checked = e.currentTarget.checked
              e.currentTarget.checked = on
              void toggle(checked)
            }}
          />
        </div>
        <output className="bw-sync-state">
          {state && (
            <div className="bw-sync-caption">
              <div className="bw-actions">
                {state.icon}
                <strong>{state.title}</strong>
              </div>
              <s-text color="subdued">{state.body}</s-text>
            </div>
          )}
          {meter && (
            <div className="bw-sync-meter">
              <div className="bw-between">
                <strong>{progressText()}</strong>
                {percent === undefined ? <s-spinner accessibilityLabel={t("working")} /> : <strong>{percent}%</strong>}
              </div>
              <s-progress accessibilityLabel={progressText()} tone="info" max={100} value={percent} />
            </div>
          )}
        </output>
        {on && denied ? (
          <div>
            <s-button disabled={busy || !space.features.products} onClick={() => toggle(true)}>
              {t("reviewAccess")}
            </s-button>
          </div>
        ) : (
          <>
            {(running || (!!last && !empty)) && (
              <div className="bw-store-list">
                {rows.map(({ kind, source, progress, finished, pending, retry: delayed, failed: broken }) => {
                  let value = format(source?.count ?? 0)
                  let indicator = on ? (
                    <span>
                      <s-text accessibilityVisibility="exclusive">{t("syncedContent")}</s-text>
                      <s-icon type="check-circle" tone="success" />
                    </span>
                  ) : null
                  if (running) {
                    value = label(pending ? "waiting" : "counting")
                    if (progress?.processed) {
                      value = format(progress.processed)
                    }
                    if (progress?.total !== undefined) {
                      value = label("of", { count: format(progress.processed), total: format(progress.total) })
                    }
                    if (broken) {
                      indicator = (
                        <span>
                          <s-text accessibilityVisibility="exclusive">{t("failed")}</s-text>
                          <s-icon type="alert-circle" tone="critical" />
                        </span>
                      )
                    } else if (delayed || pending) {
                      indicator = (
                        <span>
                          <s-text accessibilityVisibility="exclusive">{label("waiting")}</s-text>
                          <s-icon type="clock" />
                        </span>
                      )
                    } else if (!finished) {
                      indicator = <s-spinner accessibilityLabel={t("working")} />
                    }
                  }
                  const note = running && !finished && !pending && !delayed && !broken
                  return (
                    <div key={kind} className="bw-shop-source">
                      <s-icon type={icons[kind]} tone="neutral" />
                      <span>{t(kind)}</span>
                      <span className={note ? "bw-sync-number" : undefined}>{value}</span>
                      {indicator}
                    </div>
                  )
                })}
              </div>
            )}
            {running && (!failed || last) && (
              <div className="bw-sync-note">
                <s-icon type="info" tone="neutral" />
                <s-text color="subdued">{label(saved ? "saved" : "background")}</s-text>
              </div>
            )}
            {!on && last && <s-text color="subdued">{stampText}</s-text>}
            {on && (!running || failed) && (
              <div className="bw-between">
                <s-text color="subdued">{failed ? previous : label("daily")}</s-text>
                <s-button icon="refresh" disabled={busy || active} onClick={() => call({ action: "syncStore" })}>
                  {failed ? label("tryAgain") : t("refresh")}
                </s-button>
              </div>
            )}
            {inspect && !!last && (
              <div>
                <s-button variant="tertiary" disabled={busy} onClick={inspect}>
                  {t("ingestion.inspect")}
                </s-button>
              </div>
            )}
          </>
        )}
      </div>
    </s-section>
  )
}
