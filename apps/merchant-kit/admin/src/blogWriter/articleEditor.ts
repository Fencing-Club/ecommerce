import { type Editor, Extension } from "@tiptap/core"
import { Image } from "@tiptap/extension-image"
import { TableKit } from "@tiptap/extension-table"
import { Markdown } from "@tiptap/markdown"
import { DOMParser as DocumentParser, type Node as ArticleNode } from "@tiptap/pm/model"
import { Transform } from "@tiptap/pm/transform"
import { StarterKit } from "@tiptap/starter-kit"
import { referenceAttributes, referenceId } from "../../../shared/blogLinks"
import { safeUrl } from "./references"

export type Format = "markdown" | "html"
export const maxDraftBytes = 5_000_000
const imageTypes = ["image/jpeg", "image/png", "image/webp", "image/gif"]
export const imageAccept = imageTypes.join(",")

export function imageUrl(value: string) {
  const url = safeUrl(value)
  if (url?.startsWith("https://")) {
    return url
  }
  if (/^data:image\/(?:jpeg|png|webp|gif);base64,[a-zA-Z0-9+/]+=*$/u.test(value)) {
    return value
  }
  return undefined
}

export async function readImage(file: File) {
  if (!imageTypes.includes(file.type) || file.size > 2_000_000) {
    throw new Error("Invalid image")
  }
  const source = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () =>
      typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("Invalid image"))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
  const preview = document.createElement("img")
  preview.src = source
  await preview.decode()
  return source
}

const ArticleImage = Image.extend({
  parseHTML() {
    return [{ tag: "img[src]", getAttrs: (element) => (imageUrl(element.getAttribute("src") ?? "") ? {} : false) }]
  },
  // The Markdown and HTML views validate images before inserting them.
  addInputRules() {
    return []
  }
})

const StoreLinks = Extension.create({
  name: "storeLinks",
  addGlobalAttributes() {
    return [
      {
        types: ["link"],
        attributes: {
          shopifyGid: {
            default: null,
            parseHTML: (element) =>
              referenceId(element.getAttribute("href") ?? "", (key) => element.getAttribute(key)) ?? null,
            renderHTML: ({ href, shopifyGid }) => referenceAttributes(href, shopifyGid) ?? {}
          }
        }
      }
    ]
  }
})

export const articleExtensions = [
  StarterKit.configure({
    link: {
      openOnClick: false,
      autolink: false,
      linkOnPaste: false,
      isAllowedUri: (url) => Boolean(safeUrl(url))
    }
  }),
  ArticleImage.configure({ allowBase64: true }),
  StoreLinks,
  TableKit,
  Markdown.configure({ markedOptions: { gfm: true } })
]

const supportedTags = new Set(
  "p br h1 h2 h3 h4 h5 h6 strong b i em u s del strike code pre blockquote ul ol li a img hr table thead tbody tr td th colgroup col".split(
    " "
  )
)

function parseHtml(editor: Editor, text: string) {
  const fragment = document.createElement("template")
  fragment.innerHTML = text
  const root = fragment.content
  for (const element of root.querySelectorAll("*")) {
    if (!supportedTags.has(element.localName) || element.namespaceURI !== "http://www.w3.org/1999/xhtml") {
      throw new Error("Unsupported element")
    }
    for (const attribute of element.getAttributeNames()) {
      if (/^on/i.test(attribute) || attribute === "srcset") {
        throw new Error("Unsupported attribute")
      }
    }
    if (element.localName === "a" && !safeUrl(element.getAttribute("href") ?? "")) {
      throw new Error("Invalid link")
    }
    if (element.localName === "img" && !imageUrl(element.getAttribute("src") ?? "")) {
      throw new Error("Invalid image")
    }
  }
  return DocumentParser.fromSchema(editor.schema).parse(root)
}

/** Parse offscreen. An invalid edit must leave the active article and undo history untouched. */
export function parseSource(editor: Editor, format: Format, text: string): ArticleNode {
  if (new Blob([text]).size > maxDraftBytes) {
    throw new Error("File too large")
  }
  let doc: ArticleNode
  if (format === "markdown") {
    if (!editor.markdown) {
      throw new Error("Missing Markdown extension")
    }
    const json = editor.markdown.parse(text)
    doc = editor.schema.nodeFromJSON(json)
  } else {
    doc = parseHtml(editor, text)
  }
  doc.check()
  doc.descendants((node) => {
    if (node.type.name === "image" && !imageUrl(node.attrs.src)) {
      throw new Error("Invalid image")
    }
    if (node.marks.some((mark) => mark.type.name === "link" && !safeUrl(mark.attrs.href))) {
      throw new Error("Invalid link")
    }
  })
  // Markdown cannot express Shopify metadata. Restore it only for unchanged destinations.
  const known = new Map<string, string>()
  editor.state.doc.descendants((node) => {
    for (const mark of node.marks) {
      if (mark.type.name === "link" && mark.attrs.shopifyGid) {
        known.set(mark.attrs.href, mark.attrs.shopifyGid)
      }
    }
  })
  const updated = new Transform(doc)
  doc.descendants((node, pos) => {
    if (!node.isInline) {
      return
    }
    for (const mark of node.marks) {
      if (mark.type.name !== "link") {
        continue
      }
      const id =
        known.get(mark.attrs.href) ??
        (Array.from(known.values()).includes(mark.attrs.shopifyGid) ? null : mark.attrs.shopifyGid)
      if (id !== mark.attrs.shopifyGid || mark.attrs.class) {
        updated.addMark(pos, pos + node.nodeSize, mark.type.create({ ...mark.attrs, class: null, shopifyGid: id }))
      }
    }
  })
  return updated.doc
}

export function linkAttributes(href: string, id?: string) {
  return { href, class: null, shopifyGid: referenceAttributes(href, id) ? id : null }
}
export function insertLink(editor: Editor, url: string, title: string, id?: string) {
  const action = editor.chain().focus()
  const attrs = linkAttributes(url, id)
  if (editor.state.selection.empty) {
    action
      .insertContent({ type: "text", text: title || url, marks: [{ type: "link", attrs }] })
      .unsetMark("link")
      .run()
  } else {
    action.setLink(attrs).run()
  }
}
