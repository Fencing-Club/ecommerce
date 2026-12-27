import { useState } from "preact/hooks"
import { request } from "../../../shared/adminApi"
import type { DocBody, WorkspaceResponse } from "../../../shared/blogWriter"
import { activeJob } from "../../../shared/blogWriter"
import { Accordion } from "./Accordion"
import { canSchedule } from "./Publishing"
import { type Tools, when } from "./workspace"

export function visibleText(body: string) {
  const template = document.createElement("template")
  template.innerHTML = body
  return template.content.textContent ?? ""
}
export function Library({
  tools,
  open,
  dirty
}: {
  tools: Tools
  open: (result: WorkspaceResponse) => void
  dirty: boolean
}) {
  const { t, space, call, busy, api, setProblem } = tools
  const [list, setList] = useState<{ id: string; title: string; blog: { title: string } }[]>([])
  const [filter, filterBy] = useState("")
  const [status, setStatus] = useState("all")
  const ideas = space.ideas.filter((i) => i.status === "proposed" || i.status === "approved")
  const proposed = ideas.filter((i) => i.status === "proposed").length
  const scheduled = ideas.filter((i) =>
    space.jobs.some((j) => j.kind === "draft" && j.target === i.id && activeJob(j))
  ).length
  const articles = space.articles
    .filter((a) => {
      let state = a.remote ? "hidden" : "local"
      if (a.remote?.scheduledFor) {
        state = "scheduledShopify"
      }
      if (a.remote?.published) {
        state = "live"
      }
      return (
        (status === "all" || status === state) &&
        [a.history[0].title, a.remote?.handle].join(" ").toLowerCase().includes(filter.trim().toLowerCase())
      )
    })
    .toSorted((x, y) => y.history[0].at - x.history[0].at)
  const [term, search] = useState("")
  const [compare, show] = useState<{ id: string; revision: string; current: DocBody; previous: DocBody }>()
  async function load() {
    try {
      if (!space.features.read) {
        await api.scopes?.request(["read_online_store_pages"])
      }
      const res = await request<{ articles: { nodes: typeof list } }>(
        api.query,
        "query WriterLibrary($term:String){articles(first:30,query:$term){nodes{id title blog{title}}}}",
        { term: term.trim() || null }
      )
      setList(res.articles.nodes)
      if (!res.articles.nodes.length) {
        setProblem(t("noResults"))
      }
    } catch {
      setProblem(t("error.denied"))
    }
  }
  return (
    <div className="bw-list">
      <s-section>
        <div className="bw-foot">
          <div className="bw-idea">
            <s-icon type="lightbulb" />
            <div>
              <div className="bw-actions">
                <s-heading>{t("backlog")}</s-heading>
                {proposed > 0 && <s-badge tone="warning">{t("ideaCount", { count: proposed })}</s-badge>}
              </div>
              <s-text color="subdued">
                {ideas.length
                  ? t("briefCount", { ready: ideas.length - proposed - scheduled, scheduled })
                  : t("ideaIntro")}
              </s-text>
            </div>
          </div>
          <s-button onClick={() => tools.setTab("ideas")}>
            {ideas.length ? t("ideaLink", { count: ideas.length }) : t("exploreIdeas")}
          </s-button>
        </div>
      </s-section>
      <s-section>
        <div className="bw-list">
          <div className="bw-foot">
            <s-heading>{t("library")}</s-heading>
            <s-button icon="refresh" onClick={() => call()}>
              {t("reload")}
            </s-button>
          </div>
          {!!space.articles.length && (
            <div className="bw-actions">
              <s-search-field
                label={t("findArticle")}
                value={filter}
                onInput={(e) => filterBy(e.currentTarget.value)}
              />
              <s-select label={t("articleStatus")} value={status} onChange={(e) => setStatus(e.currentTarget.value)}>
                {["all", "local", "hidden", "scheduledShopify", "live"].map((k) => (
                  <s-option key={k} value={k}>
                    {t(k)}
                  </s-option>
                ))}
              </s-select>
            </div>
          )}
          {!articles.length && !!space.articles.length && <s-text>{t("noResults")}</s-text>}
          {!space.articles.length && <s-text color="subdued">{t("noArticles")}</s-text>}
          {articles.map((a) => {
            const head = a.history[0]
            let state = "local"
            if (a.remote) {
              state = a.remote.published ? "live" : "hidden"
              if (a.remote.revision !== head.id) {
                state = "unsent"
              }
            }
            if (a.remote?.scheduledFor) {
              state = "scheduledShopify"
            }
            if (a.pending) {
              state = "uncertain"
            }
            const get = (revision: string) => call({ action: "open", id: a.id, revision })
            return (
              <div className="bw-line" key={a.id}>
                <div className="bw-article-row">
                  <div className="bw-list">
                    <strong>{head.title}</strong>
                    <s-text color="subdued">
                      {when(head.at, space.settings.zone)} / {t("versionNumber", { number: a.history.length })}
                    </s-text>
                  </div>
                  <div className="bw-actions">
                    <s-badge
                      tone={
                        a.remote?.published || (canSchedule(a, tools) && !a.remote?.scheduledFor)
                          ? "success"
                          : "neutral"
                      }
                    >
                      {t(canSchedule(a, tools) && !a.remote?.scheduledFor ? "approved" : state)}
                    </s-badge>
                  </div>
                  <div className="bw-actions">
                    {a.remote?.scheduledFor && !a.pending ? (
                      <>
                        <span>{when(a.remote.scheduledFor, space.settings.zone)}</span>
                        <s-button onClick={() => tools.beginPublication(a.id)}>{t("managePublication")}</s-button>
                      </>
                    ) : (
                      <s-button
                        disabled={busy || dirty}
                        onClick={async () => {
                          const result = await get(head.id)
                          if (result) {
                            open(result)
                          }
                        }}
                      >
                        {t("open")}
                      </s-button>
                    )}
                    {!a.remote?.scheduledFor && canSchedule(a, tools) && (
                      <s-button variant="tertiary" onClick={() => tools.beginPublication(a.id)}>
                        {t("publishOptions")}
                      </s-button>
                    )}
                    {a.remote?.published && (
                      <s-button variant="tertiary" onClick={() => tools.performance(a.id)}>
                        {t("performance")}
                      </s-button>
                    )}
                    {a.remote?.published && (
                      <a href={a.remote.url} target="_blank" rel="noreferrer">
                        {t("visit")}
                      </a>
                    )}
                  </div>
                </div>
                {a.history.length > 1 && !a.remote?.scheduledFor && (
                  <Accordion label={t("history")}>
                    {a.history.slice(1).map((r) => (
                      <div className="bw-foot" key={r.id}>
                        {when(r.at, space.settings.zone)} / {r.title}
                        <s-button
                          onClick={async () => {
                            const current = (await get(head.id))?.document
                            const previous = (await get(r.id))?.document
                            if (current && previous) {
                              show({ id: a.id, revision: r.id, current, previous })
                            }
                          }}
                        >
                          {t("compare")}
                        </s-button>
                      </div>
                    ))}
                    {compare?.id === a.id && (
                      <>
                        <div className="bw-compare">
                          {(["previous", "current"] as const).map((field) => (
                            <div key={field}>
                              <strong>
                                {t(field)} / {compare[field].title}
                              </strong>
                              <p>{visibleText(compare[field].body)}</p>
                            </div>
                          ))}
                        </div>
                        <s-button
                          disabled={busy || dirty}
                          onClick={async () => {
                            const result = await call({
                              action: "restore",
                              id: a.id,
                              base: head.id,
                              revision: compare.revision
                            })
                            if (result) {
                              open(result)
                            }
                          }}
                        >
                          {t("restore")}
                        </s-button>
                      </>
                    )}
                  </Accordion>
                )}
              </div>
            )
          })}
        </div>
      </s-section>
      <s-section>
        <div className="bw-list">
          <s-heading>{t("fromShopify")}</s-heading>
          <s-text color="subdued">{t("importHint")}</s-text>
          <s-search-field label={t("findInShopify")} value={term} onInput={(e) => search(e.currentTarget.value)} />
          <s-button disabled={busy} onClick={load}>
            {t("search")}
          </s-button>
          {list.map((item) => (
            <div className="bw-line" key={item.id}>
              <strong>{item.title}</strong>
              <span>{item.blog.title}</span>
              <s-button
                disabled={dirty || busy || space.articles.some((a) => a.remote?.gid === item.id)}
                onClick={async () => {
                  const result = await call({ action: "import", gid: item.id })
                  if (result) {
                    open(result)
                  }
                }}
              >
                {t("importArticle")}
              </s-button>
            </div>
          ))}
        </div>
      </s-section>
    </div>
  )
}
