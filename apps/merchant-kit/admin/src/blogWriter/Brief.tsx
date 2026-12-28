import { Editor } from "@tiptap/core"
import { Markdown } from "@tiptap/markdown"
import { StarterKit } from "@tiptap/starter-kit"
import { useEffect, useState, useRef } from "preact/hooks"
import { instants, type Idea, type BlogReport } from "../../../shared/blogWriter"
import { Accordion } from "./Accordion"
import { ArticleType } from "./ArticleType"
import { apply } from "./EditorToolbar"
import { EvidencePicker } from "./EvidencePicker"
import { IdeaEvidence } from "./IdeaEvidence"
import { safeUrl } from "./references"
import type { Tools } from "./workspace"

const actions = {
  bold: "text-bold",
  italic: "text-italic",
  bulletList: "list-bulleted",
  orderedList: "list-numbered",
  undo: "undo",
  redo: "redo"
} as const
type BriefProps = {
  tools: Tools
  initial: Idea
  close: () => void
  schedule: (id: string) => void
  locked: boolean
  report?: BlogReport
}
export function Brief({ tools, initial, close, schedule, locked, report }: BriefProps) {
  const { t, call, busy, space, setTab } = tools
  const { automation, zone } = space.settings
  const [idea, edit] = useState(initial)
  const [terms, enter] = useState(initial.keywords?.join("\n") ?? "")
  const [count, setCount] = useState("3")
  const [date, choose] = useState("")
  const [late, later] = useState(false)
  const [manual, setManual] = useState(!automation || !!initial.update)
  const [editor, mount] = useState<Editor>()
  const [plain, setPlain] = useState(initial.brief)
  const ref = useRef<HTMLDivElement>(null)
  const label = t(idea.update ? "updateNotes" : "newNotes")
  useEffect(() => {
    if (!ref.current) {
      return
    }
    const current = new Editor({
      element: ref.current,
      extensions: [
        StarterKit.configure({
          link: { openOnClick: false, autolink: false, linkOnPaste: false, isAllowedUri: (url) => !!safeUrl(url) }
        }),
        Markdown
      ],
      content: initial.brief,
      contentType: "markdown",
      editable: !locked,
      editorProps: { attributes: { role: "textbox", "aria-multiline": "true", "aria-label": label } },
      onUpdate: ({ editor: active }) => {
        const brief = active.getMarkdown()
        setPlain(active.getText())
        edit((old) => ({ ...old, brief }))
      }
    })
    mount(current)
    setPlain(current.getText())
    return () => current.destroy()
  }, [initial.brief, label, locked])
  const keywords = [
    ...new Set(
      terms
        .split("\n")
        .map((term) => term.trim().toLowerCase())
        .filter(Boolean)
    )
  ]
  const suggested = [...new Set([...(space.keywords ?? []), ...(report?.terms.map((k) => k.term) ?? [])])]
    .filter((k) => !keywords.includes(k.toLowerCase()))
    .slice(0, 8)
  const fallback = plain.trim().split("\n")[0].slice(0, 110).trim()
  const title = idea.title.trim() || fallback
  const times = instants(date, zone)
  const at = late ? times.at(-1) : times[0]
  const [now] = useState(Date.now)
  const badDate = date && (!at || at <= now)
  const invalid =
    busy ||
    locked ||
    !title ||
    idea.brief.length > 2000 ||
    keywords.length > 8 ||
    keywords.some((k) => k.length > 120) ||
    (idea.format === "custom" && !idea.customFormat?.trim())
  const picked = space.jobs.find((j) => j.recommendation?.id === idea.id)
  const evidence = !!idea.update || !!picked || !!idea.overlap || !!initial.pins.length
  const changed =
    idea.title !== initial.title ||
    idea.brief !== initial.brief ||
    terms !== (initial.keywords ?? []).join("\n") ||
    idea.reader !== initial.reader ||
    idea.format !== initial.format ||
    idea.customFormat !== initial.customFormat ||
    idea.pins !== initial.pins ||
    idea.question !== initial.question ||
    idea.outline !== initial.outline ||
    !!date
  const task = manual ? "manual" : "draft"
  const planned = date ? task : undefined
  const heading = idea.id ? "briefEditingTitle" : "newBrief"
  const origin = { library: "ideaLibrary", merchant: "ideaMerchant", search: "ideaSearch" }[idea.origin ?? "merchant"]
  const target = idea.update
  const outdated =
    target &&
    !space.articles.some(
      (a) =>
        a.id === target.articleId &&
        a.remote?.published &&
        a.remote.revision === target.revision &&
        a.history[0].id === target.revision
    )
  async function save(status: Idea["status"], next?: "draft" | "outline" | "manual") {
    if (invalid || (next && outdated) || (next && date && badDate)) {
      return
    }
    const scheduleDate = next && next !== "outline" && date ? { local: date, at } : undefined
    if (await call({ action: "idea", idea: { ...idea, title, status, keywords }, next, date: scheduleDate })) {
      close()
      if (scheduleDate) {
        setTab("schedule", at)
      } else if (next) {
        setTab("activity")
      }
    }
  }
  const update = <T extends keyof Idea>(key: T, value: Idea[T]) => edit((old) => ({ ...old, [key]: value }))
  return (
    <div className={evidence ? "bw-list" : "bw-list bw-brief"}>
      <div className="bw-between">
        <s-button variant="tertiary" icon="arrow-left" disabled={busy} onClick={close}>
          {t("backlog")}
        </s-button>
        <div className="bw-actions">
          <s-button disabled={busy} variant="tertiary" onClick={close}>
            {t("cancel")}
          </s-button>
          {!locked && (
            <s-button
              variant="primary"
              disabled={invalid || !!badDate || !!(date && outdated)}
              onClick={() => save("approved", planned)}
            >
              {t(date ? "saveDate" : "briefSaved")}
            </s-button>
          )}
        </div>
      </div>
      <div className={evidence ? "bw-workspace" : "bw-list"}>
        <div className="bw-list">
          {locked && (
            <s-banner heading={t("busyBrief")}>
              <s-button onClick={() => setTab("activity")}>{t("activity")}</s-button>
            </s-banner>
          )}
          <s-section>
            <div className="bw-list">
              <div className="bw-between">
                <s-heading>{t(target ? "briefUpdatingTitle" : heading)}</s-heading>
                <s-badge>{t(target ? "ideaReview" : origin)} </s-badge>
              </div>
              <s-text color="subdued">{t(target ? "briefUpdating" : "briefIntro")}</s-text>
              <div>
                <div className="bw-notes-label">{label}</div>
                <div className="bw-notes">
                  <div className="bw-actions">
                    {(["bold", "italic", "bulletList", "orderedList", "undo", "redo"] as const).map((key) => (
                      <s-button
                        key={key}
                        variant="tertiary"
                        icon={actions[key]}
                        accessibilityLabel={tools.api.i18n.translate("blogWriter.tools." + key)}
                        disabled={locked || !editor}
                        onClick={() => editor && apply(editor, key)}
                      />
                    ))}
                  </div>
                  <div ref={ref} />
                </div>
              </div>
              {idea.brief.length > 2000 && <s-text tone="critical">{t("briefLimit")}</s-text>}
              <s-text-field
                disabled={locked}
                label={t("briefTitle")}
                maxLength={250}
                value={idea.title}
                onInput={(e) => update("title", e.currentTarget.value)}
              />
              <div className="bw-compare">
                <div className="bw-list">
                  <ArticleType disabled={locked} t={t} value={idea} change={(choice) => edit({ ...idea, ...choice })} />
                </div>
                <s-text-field
                  disabled={locked}
                  label={t("readerField")}
                  maxLength={250}
                  value={idea.reader ?? ""}
                  onInput={(e) => update("reader", e.currentTarget.value)}
                />
              </div>
              {(initial.question || idea.id) && (
                <s-text-field
                  disabled={locked}
                  label={t("question")}
                  maxLength={500}
                  value={idea.question}
                  onInput={(e) => update("question", e.currentTarget.value)}
                />
              )}
              {initial.outline && (
                <s-text-area
                  disabled={locked}
                  label={t("outline")}
                  maxLength={4000}
                  value={idea.outline}
                  onInput={(e) => update("outline", e.currentTarget.value)}
                />
              )}
              {!locked && (
                <div className="bw-actions">
                  {automation && (
                    <s-button
                      icon="magic"
                      disabled={invalid || !!date || !!outdated}
                      onClick={() => save("approved", "outline")}
                    >
                      {t("briefOutline")}
                    </s-button>
                  )}
                  {automation && idea.status === "approved" && !date && !target && (
                    <s-button disabled={invalid} onClick={() => save("approved", "draft")}>
                      {t("startDraft")}
                    </s-button>
                  )}
                  {idea.status === "approved" && !changed && (
                    <s-button onClick={() => schedule(idea.id)}>{t("schedule")}</s-button>
                  )}
                </div>
              )}
            </div>
          </s-section>

          {!locked && (
            <s-section>
              <div className="bw-list">
                <div className="bw-actions">
                  <s-heading>{t("briefInputs")}</s-heading>
                  <s-badge>{t("briefOptional")}</s-badge>
                </div>
                <Accordion label={t("briefAdd")} value={idea.pins.length ? String(idea.pins.length) : undefined}>
                  <EvidencePicker
                    tools={tools}
                    topic={title}
                    pins={idea.pins}
                    change={(pins) => update("pins", pins)}
                  />
                </Accordion>
                <Accordion label={t("briefKeywords")} value={keywords.length ? String(keywords.length) : undefined}>
                  <div className="bw-list">
                    <s-text-area
                      label={t("briefKeywordsTitle")}
                      details={t("briefKeywordHelp")}
                      value={terms}
                      onInput={(e) => enter(e.currentTarget.value)}
                    />
                    <div className="bw-actions">
                      {suggested.map((k) => (
                        <s-button
                          key={k}
                          icon="plus"
                          disabled={keywords.length >= 8}
                          onClick={() => enter([...keywords, k].join("\n"))}
                        >
                          {k}
                        </s-button>
                      ))}
                    </div>
                  </div>
                </Accordion>
                <Accordion label={t("briefDate")} value={date.replace("T", " ")}>
                  <div className="bw-list">
                    <label className="bw-time">
                      {t("date")} ({zone})
                      <input
                        type="datetime-local"
                        className="bw-date"
                        value={date}
                        onInput={(e) => {
                          choose(e.currentTarget.value)
                          later(false)
                        }}
                      />
                    </label>
                    {times.length > 1 && (
                      <s-checkbox label={t("later")} checked={late} onChange={(e) => later(e.currentTarget.checked)} />
                    )}
                    {badDate && <s-text tone="critical">{t("error.time")}</s-text>}
                    {automation && !target && (
                      <s-checkbox
                        label={t("jobs.draft")}
                        checked={!manual}
                        onChange={(e) => setManual(!e.currentTarget.checked)}
                      />
                    )}
                    <s-text>{t(manual ? "willRemind" : "willDraft")}</s-text>
                    <s-text color="subdued">{t("briefDateHelp")}</s-text>
                  </div>
                </Accordion>
                <Accordion label={t("briefMore")}>
                  <div className="bw-list">
                    {!initial.question && !idea.id && (
                      <s-text-field
                        label={t("question")}
                        maxLength={500}
                        value={idea.question}
                        onInput={(e) => update("question", e.currentTarget.value)}
                      />
                    )}
                    {!initial.outline && (
                      <s-text-area
                        label={t("outline")}
                        maxLength={4000}
                        value={idea.outline}
                        onInput={(e) => update("outline", e.currentTarget.value)}
                      />
                    )}
                    {automation && !idea.id && (
                      <>
                        <s-select label={t("count")} value={count} onChange={(e) => setCount(e.currentTarget.value)}>
                          {Array.from({ length: 10 }, (_, i) => (
                            <s-option key={i} value={String(i + 1)}>
                              {i + 1}
                            </s-option>
                          ))}
                        </s-select>
                        <s-button
                          disabled={invalid}
                          onClick={async () => {
                            if (
                              await call({
                                action: "ideas",
                                count: Number(count),
                                title,
                                question: idea.question,
                                reader: idea.reader,
                                format: idea.format,
                                customFormat: idea.customFormat,
                                brief: idea.brief,
                                pins: idea.pins
                              })
                            ) {
                              setTab("activity")
                            }
                          }}
                        >
                          {t("briefNewIdea")}
                        </s-button>
                      </>
                    )}
                    {idea.id && (
                      <div className="bw-actions">
                        <s-button disabled={invalid} onClick={() => save("deferred")}>
                          {t("defer")}
                        </s-button>
                        <s-button disabled={invalid} onClick={() => save("archived")}>
                          {t("dismiss")}
                        </s-button>
                      </div>
                    )}
                  </div>
                </Accordion>
              </div>
            </s-section>
          )}
        </div>
        {evidence && (
          <s-section>
            <IdeaEvidence tools={tools} idea={initial} report={report} />
          </s-section>
        )}
      </div>
    </div>
  )
}
