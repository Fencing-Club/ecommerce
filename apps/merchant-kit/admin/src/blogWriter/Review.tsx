import type { Editor } from "@tiptap/core"
import { useLayoutEffect, useRef, useState } from "preact/hooks"
import { request } from "../../../shared/adminApi"
import { activeJob, type DocBody, type Job } from "../../../shared/blogWriter"
import { Accordion } from "./Accordion"
import { linkAttributes, parseSource } from "./articleEditor"
import { ArticleType } from "./ArticleType"
import { EvidencePicker } from "./EvidencePicker"
import { visibleText } from "./Library"
import { ArticlePreview, canSchedule, PublicationPanel } from "./Publishing"
import { scoreLabel, type Tools } from "./workspace"

type Props = {
  tools: Tools
  doc: DocBody
  update: (doc: DocBody) => void
  editor: Editor
  id?: string
  base?: string
  dirty: boolean
}
function locate(editor: Editor, text: string, heading?: string) {
  if (!text) {
    return
  }
  const matches: number[] = []
  let section = ""
  editor.state.doc.descendants((node, pos) => {
    if (heading && node.type.name === "heading") {
      section = node.textContent.trim()
      return false
    }
    if (!node.isText || !node.text || (heading && heading !== section)) {
      return
    }
    let from = node.text.indexOf(text)
    while (from !== -1) {
      matches.push(pos + from)
      from = node.text.indexOf(text, from + text.length)
    }
  })
  if (matches.length === 1) {
    return { from: matches[0], to: matches[0] + text.length }
  }
}
export function Review({ tools, doc, update, editor, id, base, dirty }: Props) {
  const { t, api, space, setProblem, busy, call } = tools
  const [instruction, instruct] = useState("")
  const [proposal, show] = useState<{ job: Job; body: string }>()
  const [blogs, setBlogs] = useState<{ id: string; title: string }[]>([])
  const [confirm, ask] = useState("")
  const [gid, setGid] = useState("")
  const [images, setImages] = useState<{ url: string; altText: string | null }[]>([])
  const [alt, setAlt] = useState("")
  const [undoTitle, setUndoTitle] = useState<{ previous: string; next: string }>()
  const latestRef = useRef(doc)
  useLayoutEffect(() => {
    latestRef.current = doc
  }, [doc])
  const article = space.articles.find((a) => a.id === id)
  const head = article?.history[0]
  const remote = article?.remote
  const stale = dirty || base !== head?.id || !head || !!article?.pending
  const previousApproval = article?.history.findIndex((r) => !!r.approved) ?? -1
  const { features, settings } = space
  const jobs = space.jobs.filter(
    (j) => base && (j.revision === base || (base === head?.id && head.linkedFrom && j.revision === head.linkedFrom))
  )
  useLayoutEffect(() => {
    ask("")
    show(undefined)
  }, [base])
  const review = jobs.find((j) => j.kind === "review")
  const evaluation = jobs.find((j) => j.id === head?.evaluation)
  const waiting = jobs.some((j) => j.kind === "review" && activeJob(j))
  const suggestions = head?.review?.filter((item) => item.target && item.evaluation && !item.decision) ?? []
  const inserted = head?.review?.filter((item) => item.target && item.decision === "inserted") ?? []
  const linkReviews = jobs.filter(
    (j) =>
      j.link &&
      ((j.link.mode === "saved" && j.parent === evaluation?.id) ||
        (j.link.mode === "skipped" && j.parent === review?.id))
  )
  function linkGrade(job?: Job) {
    const grade = job?.scores?.find((g) => g.name === "bw-link-fit")
    return grade ? (
      <Accordion
        label={t(grade.name)}
        context={job?.link?.mode === "skipped" ? t("linkKinds." + job.link.kind) : job?.title}
        value={scoreLabel(grade, t)}
      >
        {grade.comment}
      </Accordion>
    ) : (
      <s-text color="subdued">{t(job && activeJob(job) ? "linkWaiting" : "linkMissing")}</s-text>
    )
  }
  async function insert(items: typeof suggestions) {
    if (busy || stale || !items.length) {
      return
    }
    const placements = items.flatMap((item) => {
      const context = item.linkContext ?? item.excerpt
      const range = locate(editor, context, item.linkHeading)
      const offset = context.indexOf(item.excerpt)
      if (
        !range ||
        offset < 0 ||
        context.lastIndexOf(item.excerpt) !== offset ||
        !item.target ||
        !item.evaluation ||
        editor.state.doc.rangeHasMark(range.from, range.to, editor.schema.marks.link)
      ) {
        return []
      }
      return [
        {
          range: { from: range.from + offset, to: range.from + offset + item.excerpt.length },
          attrs: linkAttributes(item.target.url, item.target.id),
          evaluation: item.evaluation
        }
      ]
    })
    if (placements.length !== items.length) {
      setProblem(t("error.anchor"))
      return
    }
    const state = editor.state.doc
    const result = await call({ action: "links", id, base, evaluations: placements.map((p) => p.evaluation) })
    if (!result) {
      return
    }
    if (latestRef.current !== doc || !state.eq(editor.state.doc)) {
      setProblem(t("error.anchor"))
      return
    }
    const chain = editor.chain().focus()
    for (const { range, attrs } of placements) {
      chain.setTextSelection(range).setLink(attrs)
    }
    chain.run()
  }
  function removeLink(anchor: string, href?: string) {
    const ranges: { from: number; to: number }[] = []
    editor.state.doc.descendants((node, pos) => {
      if (
        node.text === anchor &&
        node.marks.some((mark) => mark.type.name === "link" && (!href || mark.attrs.href === href))
      ) {
        ranges.push({ from: pos, to: pos + node.nodeSize })
      }
    })
    if (ranges.length !== 1) {
      setProblem(t("error.anchor"))
      return
    }
    editor.chain().focus().setTextSelection(ranges[0]).unsetLink().run()
  }
  async function assist(kind: string) {
    const { from, to } = editor.state.selection
    const passage = kind === "passage" ? editor.state.doc.textBetween(from, to, " ") : ""
    if (kind === "passage" && !locate(editor, passage)) {
      setProblem(t("error.anchor"))
      return
    }
    await call({ action: "assist", id, base, kind, passage, instruction })
  }
  async function decide(job: Job, accept: boolean) {
    const before = job.proposal?.before
    if (!before || !proposal || stale || job.revision !== base) {
      return
    }
    const position = locate(editor, before)
    if (accept && job.kind === "passage" && !position) {
      setProblem(t("error.anchor"))
      return
    }
    const result = await call({ action: "proposal", id: job.id, accept })
    if (!result) {
      return
    }
    if (accept && latestRef.current === doc) {
      if (job.kind === "title") {
        setUndoTitle({ previous: doc.title, next: proposal.body })
        update({ ...doc, title: proposal.body })
      }
      if (job.kind === "passage" && position) {
        editor.chain().focus().insertContentAt(position, { type: "text", text: proposal.body }).run()
      }
      if (job.kind === "polish") {
        editor.commands.setContent(parseSource(editor, "html", proposal.body).toJSON())
      }
    }
    show(undefined)
  }
  async function loadBlogs() {
    try {
      if (!features.read) {
        await api.scopes?.request(["read_online_store_pages"])
      }
      const result = await request<{ blogs: { nodes: typeof blogs } }>(
        api.query,
        "query WriterBlogs{blogs(first:100){nodes{id title}}}"
      )
      setBlogs(result.blogs.nodes)
      if (!result.blogs.nodes.length) {
        setProblem(t("noResults"))
      }
    } catch {
      setProblem(t("error.denied"))
    }
  }
  async function getImages() {
    try {
      const result = await request<{ files: { nodes: { image?: { url: string; altText: string | null } }[] } }>(
        api.query,
        'query WriterImages{files(first:30,query:"media_type:IMAGE"){nodes{... on MediaImage{image{url altText}}}}}'
      )
      const images = result.files.nodes.flatMap((n) => (n.image?.url.startsWith("https://") ? [n.image] : []))
      setImages(images)
      if (!images.length) {
        setProblem(t("noResults"))
      }
    } catch {
      setProblem(t("error.denied"))
    }
  }
  return (
    <>
      {head && !stale && !remote?.scheduledFor && !head.approved && (
        <s-section>
          <div className="bw-list">
            <div className="bw-between">
              <s-heading>{t("reviewVersion", { number: article.history.length })}</s-heading>
              <s-badge tone="warning">{t("awaitingApproval")}</s-badge>
            </div>
            {previousApproval > 0 && (
              <s-text>{t("editedVersion", { number: article.history.length - previousApproval })}</s-text>
            )}
            <s-text color="subdued">{t("approveHint")}</s-text>
            {!stale && (
              <Accordion label={t("preview")}>
                <strong>{doc.title}</strong>
                <ArticlePreview body={editor.getHTML()} title={t("readerPreview")} />
                <s-text>
                  {doc.author} / {doc.handle}
                </s-text>
                {!head.approved ? (
                  <s-button
                    disabled={
                      busy || waiting || head.review?.some((r) => !r.decision && ["question", "claim"].includes(r.type))
                    }
                    onClick={() => call({ action: "approve", id, base })}
                  >
                    {t("approveRevision")}
                  </s-button>
                ) : (
                  <s-badge tone="success">{t("approved")}</s-badge>
                )}
              </Accordion>
            )}
          </div>
        </s-section>
      )}
      {article &&
        !stale &&
        !remote?.scheduledFor &&
        canSchedule(article, tools) &&
        features.write &&
        features.handoff !== false && (
          <PublicationPanel
            key={base}
            tools={tools}
            article={article}
            doc={doc}
            complete={(outcome) => {
              if (outcome === "scheduledShopify") {
                tools.beginPublication(article.id, outcome)
              }
            }}
          />
        )}
      {remote?.published && !stale && remote.revision === base && (
        <s-section>
          <div className="bw-list">
            <s-heading>{t("publishSuccess")}</s-heading>
            <a href={remote.url} target="_blank" rel="noreferrer">
              {t("visit")}
            </a>
            <s-button onClick={() => article && tools.performance(article.id)}>{t("performance")}</s-button>
          </div>
        </s-section>
      )}
      <div className="bw-writing">
        <s-section>
          <div className="bw-list">
            <s-heading>{t("detailsArticle")}</s-heading>
            <ArticleType t={t} value={doc} change={(choice) => update({ ...doc, ...choice })} />
            <Accordion label={t("metadata")}>
              <div className="bw-list">
                <s-text-area
                  label={t("excerpt")}
                  value={doc.excerpt}
                  onInput={(e) => update({ ...doc, excerpt: e.currentTarget.value })}
                />
                {(["author", "handle", "tags"] as const).map((k) => (
                  <s-text-field
                    key={k}
                    label={t(k)}
                    value={doc[k]}
                    onInput={(e) => update({ ...doc, [k]: e.currentTarget.value })}
                  />
                ))}
                {!remote && <s-button onClick={loadBlogs}>{t("loadBlogs")}</s-button>}
                {blogs.length > 0 && !remote && (
                  <s-select
                    label={t("blog")}
                    value={doc.blog}
                    onChange={(e) => update({ ...doc, blog: e.currentTarget.value })}
                  >
                    <s-option value="">{t("choose")}</s-option>
                    {blogs.map((b) => (
                      <s-option key={b.id} value={b.id}>
                        {b.title}
                      </s-option>
                    ))}
                  </s-select>
                )}
                <s-text-area
                  label={t("note")}
                  value={doc.note}
                  onInput={(e) => update({ ...doc, note: e.currentTarget.value })}
                />
              </div>
            </Accordion>
            <Accordion label={t("media")}>
              <div className="bw-list">
                <s-button onClick={getImages}>{t("loadImages")}</s-button>
                {images.length > 0 && (
                  <>
                    <s-text-field label={t("alt")} value={alt} onInput={(e) => setAlt(e.currentTarget.value)} />
                    <div className="bw-actions">
                      {images.map((img, index) => (
                        <button
                          key={img.url}
                          type="button"
                          className="bw-thumb"
                          aria-label={t("useImage") + " " + (img.altText ?? index + 1)}
                          disabled={!alt.trim() && !img.altText}
                          onClick={() =>
                            editor
                              .chain()
                              .focus()
                              .setImage({ src: img.url, alt: alt.trim() || img.altText || "" })
                              .run()
                          }
                        >
                          <img src={img.url} alt={img.altText ?? ""} loading="lazy" width="64" height="64" />
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </Accordion>
            {(space.features.research || !!space.sources.length || !!doc.pins.length) && (
              <Accordion label={t("pins")} value={String(doc.pins.length)}>
                <EvidencePicker
                  tools={tools}
                  topic={doc.title}
                  pins={doc.pins}
                  change={(pins) => update({ ...doc, pins })}
                />
              </Accordion>
            )}
          </div>
        </s-section>
        {!stale && (inserted.length > 0 || suggestions.length > 0 || linkReviews.length > 0) && (
          <s-section>
            <div className="bw-list">
              <s-heading>{t("internalLinks")}</s-heading>
              {[...inserted, ...suggestions].map(
                (item) =>
                  item.target && (
                    <div className="bw-line" key={item.evaluation}>
                      <s-text color="subdued">
                        {t("linkKinds." + item.target.kind)} /{" "}
                        {t(item.decision === "inserted" ? "linkModes.saved" : "linkModes.suggested")}
                      </s-text>
                      <strong>
                        <q>{item.excerpt}</q>
                      </strong>
                      <a href={item.target.url} target="_blank" rel="noreferrer">
                        {item.target.title}
                      </a>
                      <div>{item.issue}</div>
                      {linkGrade(jobs.find((j) => j.id === item.evaluation))}
                      <div className="bw-actions">
                        {item.decision === "inserted" ? (
                          <s-button
                            disabled={busy}
                            accessibilityLabel={t("linkRemove", { anchor: item.excerpt, title: item.target.title })}
                            onClick={() => item.target && removeLink(item.excerpt, item.target.url)}
                          >
                            {api.i18n.translate("blogWriter.tools.unlink")}
                          </s-button>
                        ) : (
                          <>
                            <s-button
                              disabled={busy}
                              accessibilityLabel={t("linkInsert", { anchor: item.excerpt, title: item.target.title })}
                              onClick={() => insert([item])}
                            >
                              {t("insertLink")}
                            </s-button>
                            <s-button
                              disabled={busy}
                              accessibilityLabel={t("linkDismiss", { title: item.target.title })}
                              onClick={() =>
                                call({
                                  action: "finding",
                                  id,
                                  base,
                                  index: head?.review?.indexOf(item),
                                  decision: "dismiss"
                                })
                              }
                            >
                              {t("dismiss")}
                            </s-button>
                          </>
                        )}
                      </div>
                    </div>
                  )
              )}
              {suggestions.length > 1 && (
                <s-button disabled={busy} onClick={() => insert(suggestions)}>
                  {t("insertAll")}
                </s-button>
              )}
              {linkReviews.map(
                (j) =>
                  j.link && (
                    <div className="bw-line" key={j.id}>
                      <s-text color="subdued">
                        {t("linkKinds." + j.link.kind)} / {t("linkModes." + j.link.mode)}
                      </s-text>
                      {j.link.anchor && (
                        <>
                          <q>{j.link.anchor}</q>
                          <strong>{j.title}</strong>
                        </>
                      )}
                      {linkGrade(j)}
                      {j.link.mode === "saved" && j.link.anchor && (
                        <s-button
                          disabled={busy}
                          accessibilityLabel={t("linkRemove", { anchor: j.link.anchor, title: j.title })}
                          onClick={() => j.link && removeLink(j.link.anchor)}
                        >
                          {api.i18n.translate("blogWriter.tools.unlink")}
                        </s-button>
                      )}
                    </div>
                  )
              )}
            </div>
          </s-section>
        )}
      </div>
      {head && (
        <s-section>
          <div className="bw-list">
            <s-heading>{t("review")}</s-heading>
            {!stale && head.approved && (
              <Accordion label={t("previewHeading")}>
                <ArticlePreview title={t("readerPreview")} body={doc.body} />
              </Accordion>
            )}
            {undoTitle && undoTitle.next === doc.title && (
              <s-button
                onClick={() => {
                  update({ ...doc, title: undoTitle.previous })
                  setUndoTitle(undefined)
                }}
              >
                {t("undoTitle")}
              </s-button>
            )}
            {!stale && review?.state === "done" && <s-badge tone="success">{t("reviewComplete")}</s-badge>}
            {!stale &&
              evaluation?.scores?.map((score) => (
                <Accordion key={evaluation.id + score.name} label={t(score.name)} value={scoreLabel(score, t)}>
                  {score.comment}
                </Accordion>
              ))}
            {!stale && evaluation && activeJob(evaluation) && <s-text color="subdued">{t("queuedScores")}</s-text>}
            {stale && !article?.pending && <s-text color="subdued">{t("saveFirst")}</s-text>}
            {settings.automation && (
              <>
                <div className="bw-actions">
                  <s-button disabled={stale || busy || waiting} onClick={() => assist("review")}>
                    {t(waiting ? "reviewing" : "runReview")}
                  </s-button>
                  {jobs.some(activeJob) && (
                    <s-button onClick={() => tools.setTab("activity")}>{t("activity")}</s-button>
                  )}
                </div>
                <Accordion label={t("assist")}>
                  <div className="bw-list">
                    <s-text-area
                      label={t("instruction")}
                      value={instruction}
                      onInput={(e) => instruct(e.currentTarget.value)}
                    />
                    <div className="bw-actions">
                      {["title", "passage", "polish"].map((k) => (
                        <s-button key={k} disabled={stale || busy} onClick={() => assist(k)}>
                          {t("jobs." + k)}
                        </s-button>
                      ))}
                    </div>
                  </div>
                </Accordion>
              </>
            )}
            {jobs
              .filter((j) => j.proposal && j.proposal.accepted === undefined)
              .map((j) => (
                <s-button
                  key={j.id}
                  disabled={stale}
                  onClick={async () => {
                    const res = await call({ action: "proposal", id: j.id })
                    if (res?.comparison) {
                      show({ job: j, body: res.comparison })
                    }
                  }}
                >
                  {t("compare")} / {t("jobs." + j.kind)}
                </s-button>
              ))}
            {proposal && proposal.job.revision === base && (
              <div className="bw-line">
                <strong>{t("current")}</strong>
                {proposal.job.kind === "polish" ? visibleText(doc.body) : proposal.job.proposal?.before}
                <strong>{t("proposed")}</strong>
                {proposal.job.kind === "polish" ? visibleText(proposal.body) : proposal.body}
                <div className="bw-actions">
                  <s-button disabled={stale} onClick={() => decide(proposal.job, true)}>
                    {t("accept")}
                  </s-button>
                  <s-button onClick={() => decide(proposal.job, false)}>{t("reject")}</s-button>
                </div>
              </div>
            )}
            {review?.state === "failed" && <s-banner tone="warning" heading={t("reviewFailed")} />}
            {head.review?.map((item, index) =>
              item.decision || item.target ? null : (
                <div key={index} className="bw-line">
                  <s-text color="subdued">{t(item.type === "style" ? "styleFinding" : item.type)}</s-text>
                  {item.excerpt && <q>{item.excerpt}</q>}
                  <strong>{item.issue}</strong>
                  <div>{item.action}</div>
                  {item.sources?.join(", ")}
                  <div className="bw-actions">
                    <s-button
                      disabled={stale || busy}
                      onClick={() => call({ action: "finding", id, base, index, decision: "resolved" })}
                    >
                      {t("resolved")}
                    </s-button>
                    <s-button
                      disabled={stale || busy}
                      onClick={() => call({ action: "finding", id, base, index, decision: "dismiss" })}
                    >
                      {t("dismiss")}
                    </s-button>
                  </div>
                </div>
              )
            )}
            {article?.pending ? (
              <>
                <s-banner tone="warning" heading={t("error.uncertain")} />
                <s-text-field
                  label={t("match")}
                  value={gid || article.pending.gid || ""}
                  onInput={(e) => setGid(e.currentTarget.value)}
                />
                <s-button
                  disabled={busy || !(gid || article.pending.gid)}
                  onClick={() =>
                    call({ action: "handoff", id, base, mode: "reconcile", gid: gid || article.pending?.gid })
                  }
                >
                  {t("reconcile")}
                </s-button>
              </>
            ) : (
              !stale && head.approved && features.handoff === false && <s-text>{t("unavailableWrite")}</s-text>
            )}
            {!stale && remote?.scheduledFor && (
              <s-button onClick={() => tools.beginPublication(id)}>{t("managePublication")}</s-button>
            )}
            {!stale && !remote?.scheduledFor && !waiting && head.approved && features.handoff !== false && (
              <div className="bw-list">
                {!features.write ? (
                  <s-button
                    onClick={async () => {
                      try {
                        await api.scopes?.request(["write_online_store_pages"])
                        await call()
                      } catch {
                        setProblem(t("error.denied"))
                      }
                    }}
                  >
                    {t("grantWrite")}
                  </s-button>
                ) : (
                  <>
                    <s-text>
                      {remote?.url ??
                        [blogs.find((blog) => blog.id === doc.blog)?.title, doc.handle].filter(Boolean).join(" / ")}
                    </s-text>
                    <div className="bw-actions">
                      {[
                        ...(!remote?.published ? ["draft"] : []),
                        ...(features.publish && remote?.published && remote.revision !== base ? ["publish"] : []),
                        ...(features.publish && remote?.published && remote.revision === base ? ["unpublish"] : [])
                      ].map((mode) => (
                        <s-button key={mode} onClick={() => ask(mode)}>
                          {t(mode === "publish" && remote?.published ? "update" : mode)}
                        </s-button>
                      ))}
                    </div>
                    {confirm && (
                      <div className="bw-line">
                        <strong>
                          {t(confirm === "publish" && remote?.published ? "update" : confirm)} / {doc.title}
                        </strong>
                        <div className="bw-actions">
                          <s-button
                            variant="primary"
                            disabled={busy}
                            onClick={async () => {
                              await call({ action: "handoff", id, base, mode: confirm })
                              ask("")
                            }}
                          >
                            {t("confirm")}
                          </s-button>
                          <s-button onClick={() => ask("")}>{t("cancel")}</s-button>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        </s-section>
      )}
    </>
  )
}
