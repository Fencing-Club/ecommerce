import type { Editor } from "@tiptap/core"
import { redoDepth, undoDepth } from "@tiptap/pm/history"
import { useEffect, useRef, useState } from "preact/hooks"
import type { AdminApi } from "../adminApi"
import { imageAccept, imageUrl, insertLink, linkAttributes, readImage } from "./articleEditor"
import { safeUrl } from "./references"

const groups = [
  ["bold", "italic", "underline"],
  ["bulletList", "orderedList", "blockquote"],
  ["link", "image", "table", "horizontalRule", "code", "more"],
  ["undo", "redo"]
] as const
const extra = ["strike", "codeBlock", "indent", "outdent", "clear"] as const
const tableActions = ["addRow", "addColumn", "removeRow", "removeColumn", "removeTable"] as const
type Tool = (typeof groups)[number][number]
type Action = Tool | (typeof extra)[number] | (typeof tableActions)[number]
const icons = {
  bold: "text-bold",
  italic: "text-italic",
  underline: "text-underline",
  bulletList: "list-bulleted",
  orderedList: "list-numbered",
  blockquote: "text-quote",
  link: "link",
  image: "image",
  table: "table",
  horizontalRule: "minus",
  code: "code",
  more: "menu-horizontal",
  undo: "undo",
  redo: "redo"
} as const
const headingLevels = [1, 2, 3, 4, 5, 6] as const

export function apply(editor: Editor, key: Action) {
  const action = editor.chain().focus()
  switch (key) {
    case "bold":
      return action.toggleBold().run()
    case "italic":
      return action.toggleItalic().run()
    case "underline":
      return action.toggleUnderline().run()
    case "strike":
      return action.toggleStrike().run()
    case "bulletList":
      return action.toggleBulletList().run()
    case "orderedList":
      return action.toggleOrderedList().run()
    case "blockquote":
      return action.toggleBlockquote().run()
    case "indent":
      return action.sinkListItem("listItem").run()
    case "outdent":
      return action.liftListItem("listItem").run()
    case "code":
      return action.toggleCode().run()
    case "codeBlock":
      return action.toggleCodeBlock().run()
    case "horizontalRule":
      return action.setHorizontalRule().run()
    case "clear":
      return action.unsetAllMarks().clearNodes().run()
    case "undo":
      return action.undo().run()
    case "redo":
      return action.redo().run()
    case "table":
      return action.insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
    case "addRow":
      return action.addRowAfter().run()
    case "addColumn":
      return action.addColumnAfter().run()
    case "removeRow":
      return action.deleteRow().run()
    case "removeColumn":
      return action.deleteColumn().run()
    case "removeTable":
      return action.deleteTable().run()
    default:
      return false
  }
}

type Props = { editor: Editor; api: AdminApi; pendingImage?: File; onClose: () => void }

export function EditorToolbar({ editor, api, pendingImage, onClose }: Props) {
  const t = (key: string) => api.i18n.translate("blogWriter.tools." + key)
  const [panel, setPanel] = useState<"image" | "link">()
  const [address, setAddress] = useState("")
  const [description, setDescription] = useState("")
  const [decorative, setDecorative] = useState(false)
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(false)
  const [selection, setSelection] = useState(editor.state)
  const input = useRef<HTMLInputElement>(null)
  const requestRef = useRef(0)
  const image = panel === "image"
  const embedded = image && address.startsWith("data:")
  const editing = !!panel && editor.isActive(panel)
  const editLabel = image ? "editImage" : "editLink"
  const table = editor.isActive("table")
  const level = headingLevels.find((value) => editor.isActive("heading", { level: value }))
  useEffect(() => {
    const update = () => setSelection(editor.state)
    editor.on("transaction", update)
    return () => {
      editor.off("transaction", update)
    }
  }, [editor])

  const panelRef = useRef<HTMLFormElement>(null)
  useEffect(() => {
    if (!panel) {
      return undefined
    }
    const target = panelRef.current
    editor.setEditable(false, false)
    target?.querySelector("s-text-field")?.focus()
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault()
        target?.reset()
      }
    }
    target?.addEventListener("keydown", escape)
    return () => {
      target?.removeEventListener("keydown", escape)
      if (!editor.isDestroyed) {
        editor.setEditable(true, false)
      }
    }
  }, [panel, editor])
  function close() {
    requestRef.current++
    setPanel(undefined)
    setError("")
    setLoading(false)
    onClose()
    editor.setEditable(true, false)
    editor.commands.focus()
  }
  async function load(file: File) {
    const id = ++requestRef.current
    setError("")
    setLoading(true)
    try {
      const data = await readImage(file)
      if (requestRef.current === id) {
        setAddress(data)
      }
    } catch {
      if (requestRef.current === id) {
        setError("imageFileError")
      }
    } finally {
      if (requestRef.current === id) {
        setLoading(false)
      }
    }
  }
  useEffect(() => {
    if (pendingImage) {
      setPanel("image")
      setAddress("")
      setDescription("")
      setDecorative(false)
      void load(pendingImage)
    }
  }, [pendingImage])

  function choose(key: Action) {
    if (key === "link" || key === "image") {
      const attrs = editor.getAttributes(key)
      setAddress(key === "image" ? (attrs.src ?? "") : (attrs.href ?? ""))
      setDescription(key === "image" ? (attrs.alt ?? "") : "")
      setDecorative(key === "image" && attrs.alt === "")
      setPanel(key)
      setError("")
    } else if (key !== "more") {
      apply(editor, key)
    }
  }
  function confirm() {
    if (image) {
      const src = imageUrl(address.trim())
      if (!src) {
        setError("imageUrlError")
        return
      }
      if (!decorative && !description.trim()) {
        setError("altError")
        return
      }
      const attrs = { src, alt: decorative ? "" : description.trim() }
      if (editing) {
        editor.chain().focus().updateAttributes("image", attrs).run()
      } else {
        editor.chain().focus().setImage(attrs).run()
      }
    } else {
      const href = safeUrl(address.trim())
      if (!href) {
        setError("linkError")
        return
      }
      if (editing) {
        const current = editor.getAttributes("link")
        editor
          .chain()
          .focus()
          .extendMarkRange("link")
          .setLink(linkAttributes(href, current.href === href ? current.shopifyGid : undefined))
          .run()
      } else {
        insertLink(editor, href, description.trim())
      }
    }
    close()
  }
  function disabled(key: Action) {
    if (key === "undo") {
      return !undoDepth(selection)
    }
    if (key === "redo") {
      return !redoDepth(selection)
    }
    if (key === "indent") {
      return !editor.can().sinkListItem("listItem")
    }
    if (key === "outdent") {
      return !editor.can().liftListItem("listItem")
    }
    if (key === "table") {
      return table
    }
    if (key === "image" || key === "link") {
      return editor.isActive("codeBlock")
    }
    return false
  }
  return (
    <>
      <fieldset className="bw-toolbar" aria-label={t("toolbar")} disabled={!!panel}>
        <div className="bw-style">
          <s-select
            label={t("block")}
            labelAccessibilityVisibility="exclusive"
            value={String(level ?? 0)}
            disabled={!!panel}
            onChange={(event) => {
              const selected = headingLevels.find((value) => String(value) === event.currentTarget.value)
              if (selected) {
                editor.chain().focus().setHeading({ level: selected }).run()
              } else {
                editor.chain().focus().setParagraph().run()
              }
            }}
          >
            <s-option value="0">{t("paragraph")}</s-option>
            {headingLevels.map((value) => (
              <s-option key={value} value={String(value)}>
                {t("heading") + " " + value}
              </s-option>
            ))}
          </s-select>
        </div>
        {groups.map((group) => (
          <div key={group[0]} className="bw-group">
            {group.map((key) => {
              const active = editor.isActive(key)
              let label: string = key
              if (active && key === "image") {
                label = "editImage"
              }
              if (active && key === "link") {
                label = "editLink"
              }
              return (
                <span key={key}>
                  <s-button
                    disabled={!!panel || disabled(key)}
                    variant={active ? "secondary" : "tertiary"}
                    icon={icons[key]}
                    commandFor={key === "more" ? "bw-more" : undefined}
                    interestFor={"bw-tip-" + key}
                    accessibilityLabel={t(label)}
                    aria-pressed={
                      ["undo", "redo", "horizontalRule", "more", "link", "image", "table"].includes(key)
                        ? undefined
                        : active
                    }
                    onClick={() => choose(key)}
                  />
                  <s-tooltip id={"bw-tip-" + key}>{t(label)}</s-tooltip>
                </span>
              )
            })}
          </div>
        ))}
        <s-menu id="bw-more" accessibilityLabel={t("more")}>
          {extra.map((key) => (
            <s-button key={key} disabled={disabled(key)} onClick={() => choose(key)}>
              {t(key)}
            </s-button>
          ))}
        </s-menu>
      </fieldset>
      {table && !panel && (
        <div className="bw-context">
          {tableActions.map((key) => (
            <s-button
              key={key}
              variant="tertiary"
              tone={key === "removeTable" ? "critical" : "auto"}
              onClick={() => choose(key)}
            >
              {t(key)}
            </s-button>
          ))}
        </div>
      )}
      {panel && (
        <form
          className="bw-panel"
          onReset={close}
          onSubmit={(e) => {
            e.preventDefault()
            confirm()
          }}
          ref={panelRef}
        >
          <s-heading>{t(editing ? editLabel : panel)}</s-heading>
          {image && (
            <div className="bw-context">
              <input
                ref={input}
                hidden
                type="file"
                accept={imageAccept}
                onChange={(e) => {
                  const file = e.currentTarget.files?.[0]
                  e.currentTarget.value = ""
                  if (file) {
                    void load(file)
                  }
                }}
              />
              {embedded && <img className="bw-thumbnail" alt="" src={address} />}
              <s-button icon="upload" loading={loading} onClick={() => input.current?.click()}>
                {t(embedded ? "replaceFile" : "chooseFile")}
              </s-button>
              {embedded && (
                <s-button variant="tertiary" onClick={() => setAddress("")}>
                  {t("useUrl")}
                </s-button>
              )}
              <s-text color="subdued">{t("fileHint")}</s-text>
            </div>
          )}
          {!embedded && (
            <s-text-field
              label={t(image ? "imageUrl" : "linkUrl")}
              placeholder="https://"
              value={address}
              onInput={(e) => {
                setAddress(e.currentTarget.value)
                setError("")
              }}
            />
          )}
          {(image || (!editing && selection.selection.empty)) && (
            <s-text-field
              label={t(image ? "alt" : "linkLabel")}
              disabled={image && decorative}
              value={description}
              onInput={(e) => {
                setDescription(e.currentTarget.value)
                setError("")
              }}
            />
          )}
          {image && (
            <s-checkbox
              label={t("decorative")}
              checked={decorative}
              onChange={(e) => {
                setDecorative(e.currentTarget.checked)
                setError("")
              }}
            />
          )}
          {error && (
            <div role="alert">
              <s-text tone="critical">{t(error)}</s-text>
            </div>
          )}
          <div className="bw-context">
            <s-button variant="primary" disabled={loading} type="submit">
              {t(editing ? "update" : panel)}
            </s-button>
            <s-button onClick={close}>{t("cancel")}</s-button>
            {editing && (
              <s-button
                tone="critical"
                variant="tertiary"
                onClick={() => {
                  if (image) {
                    editor.chain().focus().deleteSelection().run()
                  } else {
                    editor.chain().focus().extendMarkRange("link").unsetLink().run()
                  }
                  close()
                }}
              >
                {t(image ? "deleteImage" : "unlink")}
              </s-button>
            )}
          </div>
        </form>
      )}
    </>
  )
}
