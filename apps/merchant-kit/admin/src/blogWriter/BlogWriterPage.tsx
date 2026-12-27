import { Editor } from "@tiptap/core"
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks"
import type { DocBody, WorkspaceResponse } from "../../../shared/blogWriter"
import type { AdminApi } from "../adminApi"
import { SaveBar } from "../SaveBar"
import { SectionSwitcher } from "../SectionSwitcher"
import { articleExtensions, insertLink, maxDraftBytes, parseSource, type Format } from "./articleEditor"
import { articleFile, download, draftFile, readDraft } from "./draft"
import { apply, EditorToolbar } from "./EditorToolbar"
import { Library } from "./Library"
import { Operations } from "./Operations"
import { Planner } from "./Planner"
import { Publishing } from "./Publishing"
import { ReferencePanel } from "./ReferencePanel"
import { Overview, Reports } from "./Reports"
import { Review } from "./Review"
import { destination, emptyDoc, tabs, useWorkspace, type Client } from "./workspace"
import "./blogWriter.css"

const modes = ["rich", "markdown", "html"] as const
type Source = { format: Format; original: string; text: string }

export function BlogWriterPage({ api, client }: { api: AdminApi; client?: Client }) {
  const workspace = useWorkspace(api, client)
  const { space, tab, setTab, call, busy, setProblem, problem, t: w } = workspace

  const [id, setId] = useState<string>()
  const [base, setBase] = useState<string>()
  const [saving, setSaving] = useState(false)
  const [lastSave, setLastSave] = useState<DocBody>()
  const t = (key: string) => api.i18n.translate("blogWriter." + key)
  const [draft, setDraft] = useState<DocBody>(emptyDoc)
  const [saved, setSaved] = useState<DocBody>(emptyDoc)
  const [notice, setNotice] = useState("")
  const [error, setError] = useState("")
  const [initial, setInitial] = useState(emptyDoc)
  const [editor, setEditor] = useState<Editor>()
  const [count, setCount] = useState(0)
  const [pendingImage, setPendingImage] = useState<File>()
  const [commands, showCommands] = useState(false)
  const commandRef = useRef<HTMLFieldSetElement>(null)
  useEffect(() => {
    if (commands) {
      commandRef.current?.querySelector("s-button")?.focus()
    }
  }, [commands, editor])
  const [source, setSource] = useState<Source>()
  const sourceFile = useRef<HTMLInputElement>(null)
  const editingSource = !!source && source.original !== source.text
  const inputRef = useRef<HTMLInputElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const dirty = editingSource || draft !== saved
  const tools = space ? { ...workspace, space } : undefined
  const current = dirty ? "write" : tab
  const label = t("body")
  const placeholder = t("bodyPlaceholder")
  useEffect(() => {
    if (!bodyRef.current) {
      return
    }
    function update(current: Editor) {
      const text = current.getText().trim()
      setCount(text ? text.split(/\s+/u).length : 0)
    }
    function acceptImage(files?: FileList) {
      const file = files?.[0]
      if (!file?.type.startsWith("image/")) {
        return false
      }
      setPendingImage(file)
      return true
    }
    const current = new Editor({
      element: bodyRef.current,
      content: initial.body,
      editorProps: {
        handleKeyDown(view, event) {
          const position = view.state.selection.$from
          if (
            event.key === "/" &&
            !event.altKey &&
            !event.ctrlKey &&
            !event.metaKey &&
            position.parent.type.name === "paragraph" &&
            !position.parent.content.size
          ) {
            showCommands(true)
            return true
          }
          return false
        },
        handlePaste: (_, event) => acceptImage(event.clipboardData?.files),
        handleDrop: (view, event, __, moved) => {
          if (moved || !acceptImage(event.dataTransfer?.files)) {
            return false
          }
          const target = view.posAtCoords({ left: event.clientX, top: event.clientY })
          if (target) {
            current.commands.setTextSelection(target.pos)
          }
          return true
        },
        attributes: {
          role: "textbox",
          "aria-multiline": "true",
          "aria-label": label,
          "data-placeholder": placeholder,
          spellcheck: "true"
        }
      },
      extensions: articleExtensions,
      onUpdate: ({ editor }) => {
        update(editor)
        setDraft((old) => ({ ...old, body: editor.getHTML() }))
        setNotice("")
      }
    })
    setEditor(current)
    update(current)
    return () => {
      current.destroy()
    }
  }, [initial, label, placeholder])
  useEffect(() => {
    if (!dirty) {
      return
    }
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault()
    }
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [dirty])
  function open(result?: WorkspaceResponse) {
    if (dirty || busy) {
      return
    }
    const next = result?.document ?? {
      ...emptyDoc,
      author: space?.settings.author ?? "",
      blog: space?.settings.blog ?? ""
    }
    try {
      if (editor) {
        parseSource(editor, "html", next.body)
      }
      restore(next)
      setId(result?.articleId)
      setBase(result?.revisionId)
      setTab("write")
    } catch {
      setProblem(w("error.markup"))
    }
  }
  // Follow the generated link revision only while the original text is still untouched.
  const head = space?.articles.find((article) => article.id === id)?.history[0]
  const { currentCallRef } = workspace
  const linked = base && head?.linkedFrom === base ? head.id : undefined
  useEffect(() => {
    if (!linked || dirty || source || tab !== "write" || !editor) {
      return
    }
    let current = true
    const before = editor.state.doc
    void currentCallRef.current({ action: "open", id, revision: linked }).then((result) => {
      if (current && result?.document && !editor.isDestroyed && editor.state.doc === before) {
        restore(result.document)
        setBase(linked)
      }
    })
    return () => {
      current = false
    }
  }, [linked, dirty, source, tab, editor, id, currentCallRef])
  async function saveOnline() {
    if (!space || saving || busy || editingSource || !draft.title.trim()) {
      return
    }
    setSaving(true)
    setLastSave(draft)
    const result = await call({ action: "save", id, base, doc: draft })
    if (result?.revisionId) {
      setId(result.articleId)
      setBase(result.revisionId)
      setSaved(draft)
      setTab("write")
      setNotice("workspace.saved")
    }
    setSaving(false)
  }
  const autosaveRef = useRef(saveOnline)
  useLayoutEffect(() => {
    autosaveRef.current = saveOnline
  })
  useEffect(() => {
    if (!id || !dirty || source || saving || busy || problem || draft === lastSave || !draft.title.trim()) {
      return
    }
    const timer = setTimeout(() => {
      void autosaveRef.current()
    }, 6000)
    return () => clearTimeout(timer)
  }, [draft, dirty, id, base, source, busy, saving, problem, lastSave])
  function restore(next: DocBody) {
    setSource(undefined)
    setPendingImage(undefined)
    showCommands(false)
    setSaved(next)
    setDraft(next)
    setInitial({ ...next })
    setError("")
    setNotice("")
  }
  function save() {
    const content = draftFile({ title: draft.title, body: draft.body, references: draft.references })
    if (new Blob([content]).size > maxDraftBytes) {
      setError("largeDraft")
      return
    }
    download("article-draft.json", content, "application/json")
    if (!id) {
      setSaved(draft)
      setTab("write")
    }
    setError("")
    setNotice("savedDraft")
  }
  function switchMode(mode: (typeof modes)[number]) {
    if (!editor || editingSource) {
      return
    }
    setError("")
    setNotice("")
    setPendingImage(undefined)
    if (mode === "rich") {
      setSource(undefined)
      return
    }
    const text = mode === "html" ? editor.getHTML() : editor.getMarkdown()
    setSource({ format: mode, original: text, text })
  }
  function applySource() {
    if (!editor || !source) {
      return
    }
    try {
      const parsed = parseSource(editor, source.format, source.text)
      if (!editor.commands.setContent(parsed.toJSON(), { errorOnInvalidContent: true })) {
        throw new Error("Unsupported content")
      }
      setError("")
      setSource(undefined)
      editor.commands.focus("start")
    } catch {
      setError("sourceError")
    }
  }
  function downloadArticle(format: Format | "plain") {
    if (!editor || editingSource) {
      return
    }
    if (format === "html") {
      download("article.html", articleFile(draft.title, editor), "text/html")
    } else if (format === "markdown") {
      download("article.md", editor.getMarkdown(), "text/markdown")
    } else {
      download("article.txt", [draft.title.trim(), editor.getText()].filter(Boolean).join("\n\n"), "text/plain")
    }
    setNotice("downloaded")
    setError("")
  }
  async function copy(text: string, message: string) {
    try {
      await navigator.clipboard.writeText(text)
      setError("")
      setNotice(message)
    } catch {
      setError("copyError")
    }
  }
  const status = dirty ? "unsaved" : "saved"
  const ready = !!editor && !editor.isDestroyed && !editor.isEmpty && !editingSource
  return (
    <main className="bw-page">
      <SaveBar
        api={api}
        id="blog-writer-draft"
        dirty={dirty}
        saving={saving}
        disabled={editingSource || busy || (!!space && !draft.title.trim())}
        onSave={space ? saveOnline : save}
        onDiscard={() => restore(saved)}
        discardConfirmation
      />
      <header className="bw-header">
        <h1>{t("heading")}</h1>
        <div className="bw-actions" style={current !== "write" ? { display: "none" } : undefined}>
          {space && (
            <s-button disabled={dirty || busy} onClick={() => open()}>
              {w("new")}
            </s-button>
          )}
          <input
            ref={inputRef}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={async (e) => {
              const file = e.currentTarget.files?.[0]
              e.currentTarget.value = ""
              if (!file || dirty) {
                return
              }
              try {
                if (file.size > maxDraftBytes) {
                  throw new Error("File too large")
                }
                const data = readDraft(await file.text())
                if (editor) {
                  parseSource(editor, "html", data.body)
                }
                setBase(undefined)
                setId(undefined)
                restore({ ...emptyDoc, ...data })
                setTab("write")
              } catch {
                setError("fileError")
              }
            }}
          />
          <s-button disabled={dirty || busy} onClick={() => inputRef.current?.click()}>
            {t("open")}
          </s-button>
          <s-button disabled={!ready} onClick={() => editor && copy(editor.getHTML(), "copied")}>
            {t("copy")}
          </s-button>
          <s-button variant="primary" disabled={!ready} commandFor="bw-export">
            {t("download")}
          </s-button>
          <s-menu id="bw-export" accessibilityLabel={t("download")}>
            <s-button onClick={() => downloadArticle("html")}>{t("htmlFile")}</s-button>
            <s-button onClick={() => downloadArticle("markdown")}>{t("markdownFile")}</s-button>
            <s-button onClick={() => downloadArticle("plain")}>{t("plainFile")}</s-button>
          </s-menu>
        </div>
        {tools && current !== "write" && current !== "publication" && current !== "ideas" && (
          <div className="bw-actions">
            {current !== "activity" && (
              <s-button variant="tertiary" onClick={() => setTab("activity")}>
                {w("activity")}
              </s-button>
            )}
            {current === "schedule" && space?.features.publish && (
              <s-button onClick={() => workspace.beginPublication()}>{w("schedulePublication")}</s-button>
            )}
            <s-button onClick={() => workspace.startIdea()}>{w("newBrief")}</s-button>
            {(current === "home" || current === "articles") && (
              <s-button variant="primary" disabled={busy} onClick={() => open()}>
                {w("new")}
              </s-button>
            )}
          </div>
        )}
      </header>
      {tools && (
        <SectionSwitcher
          label={w("views")}
          options={tabs.map((id) => ({ id, label: w(id) }))}
          selected={current === "publication" ? workspace.publicationOrigin : destination(current)}
          disabled={dirty || busy}
          onSelect={setTab}
        />
      )}
      {tools && current === "write" && (
        <div>
          <s-button variant="tertiary" icon="arrow-left" disabled={dirty || busy} onClick={() => setTab("articles")}>
            {w("articles")}
          </s-button>
        </div>
      )}
      {problem && <s-banner tone="warning" heading={problem} onDismiss={() => setProblem("")} dismissible />}
      {tools && current === "home" && <Overview tools={tools} />}
      {tools && current === "publication" && <Publishing key={tools.publishing} tools={tools} open={open} />}
      {tools && (current === "performance" || current === "competitors" || current === "keywords") && (
        <Reports key={current} tools={tools} />
      )}
      {tools && !dirty && (tab === "ideas" || tab === "schedule") && <Planner tools={tools} />}
      {tools && current === "articles" && <Library tools={tools} open={open} dirty={dirty} />}
      {tools && !dirty && (tab === "sources" || tab === "activity") && <Operations tools={tools} />}
      <div hidden={current !== "write"} className="bw-editor-panel">
        {error && <s-banner tone="warning" heading={t(error)} onDismiss={() => setError("")} dismissible />}
        {notice && !error && (
          <output>
            <s-banner tone="success" heading={t(notice)} onDismiss={() => setNotice("")} dismissible />
          </output>
        )}
        <div className="bw-workspace">
          <div className="bw-writing">
            <s-section>
              <s-stack gap="base">
                <div className="bw-modes">
                  <s-heading>{t("draft")}</s-heading>
                  <fieldset aria-label={t("mode")}>
                    {modes.map((mode) => (
                      <s-button
                        key={mode}
                        variant={(source?.format ?? "rich") === mode ? "secondary" : "tertiary"}
                        aria-pressed={(source?.format ?? "rich") === mode}
                        disabled={!editor || editingSource}
                        onClick={() => switchMode(mode)}
                      >
                        {t(mode)}
                      </s-button>
                    ))}
                  </fieldset>
                </div>
                <s-text-field
                  label={t("title")}
                  labelAccessibilityVisibility="exclusive"
                  placeholder={t("title")}
                  value={draft.title}
                  onInput={(e) => {
                    const title = e.currentTarget.value
                    setDraft((old) => ({ ...old, title }))
                    setNotice("")
                  }}
                />
                <div className="bw-sheet">
                  {source && (
                    <div className="bw-source-view">
                      <div className="bw-context">
                        <input
                          hidden
                          ref={sourceFile}
                          type="file"
                          accept={source.format === "markdown" ? ".md,.markdown,text/markdown" : ".html,.htm,text/html"}
                          onChange={async (e) => {
                            const file = e.currentTarget.files?.[0]
                            e.currentTarget.value = ""
                            if (!file) {
                              return
                            }
                            try {
                              if (file.size > maxDraftBytes) {
                                throw new Error("File too large")
                              }
                              const text = await file.text()
                              setSource((current) => (current === source ? { ...current, text } : current))
                              setError("")
                            } catch {
                              setError("sourceError")
                            }
                          }}
                        />
                        <s-button
                          icon="upload"
                          variant="tertiary"
                          disabled={editingSource}
                          onClick={() => sourceFile.current?.click()}
                        >
                          {t("import")}
                        </s-button>
                        <s-button variant="tertiary" onClick={() => copy(source.text, "sourceCopied")}>
                          {t("copySource")}
                        </s-button>
                      </div>
                      <textarea
                        className="bw-code"
                        aria-label={t(source.format)}
                        {...{ spellcheck: false }}
                        value={source.text}
                        onInput={(e) => {
                          setSource({ ...source, text: e.currentTarget.value })
                          setError("")
                          setNotice("")
                        }}
                      />
                      <div className="bw-context">
                        <s-text color="subdued">{t("sourceHint")}</s-text>
                        <s-button
                          onClick={() => {
                            setSource(undefined)
                            setError("")
                          }}
                        >
                          {t("tools.cancel")}
                        </s-button>
                        <s-button variant="primary" disabled={!editingSource} onClick={applySource}>
                          {t("apply")}
                        </s-button>
                      </div>
                    </div>
                  )}
                  {!source && editor && !editor.isDestroyed && (
                    <EditorToolbar
                      editor={editor}
                      api={api}
                      pendingImage={pendingImage}
                      onClose={() => setPendingImage(undefined)}
                    />
                  )}
                  {commands && editor && !source && (
                    <fieldset className="bw-context" aria-label={w("commands")} ref={commandRef}>
                      {(
                        ["blockquote", "bulletList", "orderedList", "table", "horizontalRule", "codeBlock"] as const
                      ).map((key) => (
                        <s-button
                          key={key}
                          onClick={() => {
                            showCommands(false)
                            apply(editor, key)
                          }}
                        >
                          {t("tools." + key)}
                        </s-button>
                      ))}
                      <s-button
                        onClick={() => {
                          showCommands(false)
                          editor.commands.focus()
                        }}
                      >
                        {w("cancel")}
                      </s-button>
                    </fieldset>
                  )}
                  <div hidden={!!source} className="bw-body" ref={bodyRef} />
                  {!source && <div className="bw-count">{api.i18n.translate("blogWriter.words", { count })}</div>}
                </div>
                <div className="bw-foot bw-save">
                  <s-text color="subdued">{space ? w(id ? status : "firstSave") : t("help")}</s-text>
                  {space && (
                    <s-button
                      variant="primary"
                      loading={saving}
                      disabled={editingSource || busy || !draft.title.trim() || (!!id && !dirty)}
                      onClick={saveOnline}
                    >
                      {w("save")}
                    </s-button>
                  )}
                  <s-button disabled={editingSource || (!dirty && !ready)} onClick={save}>
                    {t("save")}
                  </s-button>
                </div>
              </s-stack>
            </s-section>
          </div>
          <div className="bw-side">
            {tools && editor && !source && !editor.isDestroyed && (
              <Review
                key={id ?? "new"}
                tools={tools}
                doc={draft}
                update={setDraft}
                editor={editor}
                id={id}
                base={base}
                dirty={dirty}
              />
            )}
            <ReferencePanel
              api={api}
              references={draft.references}
              onChange={(references) => {
                setDraft((old) => ({ ...old, references }))
                setNotice("")
              }}
              canInsert={!source}
              onInsert={(ref) => {
                if (editor && !source) {
                  insertLink(editor, ref.url, ref.title, ref.id)
                }
              }}
            />
          </div>
        </div>
      </div>
    </main>
  )
}
