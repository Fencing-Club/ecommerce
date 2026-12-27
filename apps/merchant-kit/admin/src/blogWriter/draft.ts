import type { Editor } from "@tiptap/core"
import { referenceAttributes } from "../../../shared/blogLinks"
import { type Reference, safeUrl, sourceKind } from "./references"

export type Draft = { title: string; body: string; references: Reference[] }
export const blank: Draft = { title: "", body: "<p></p>", references: [] }

/** Draft files are private. Public exports include only the title and editor content. */
export function draftFile(draft: Draft) {
  return JSON.stringify({ format: "blog-writer-draft", ...draft })
}
export function readDraft(value: string): Draft {
  const draft: unknown = JSON.parse(value)
  if (
    !draft ||
    typeof draft !== "object" ||
    !("format" in draft) ||
    (draft.format !== "blog-writer-draft" && draft.format !== "merchant-kit-draft") ||
    !("title" in draft) ||
    typeof draft.title !== "string" ||
    !("body" in draft) ||
    typeof draft.body !== "string" ||
    !("references" in draft) ||
    !Array.isArray(draft.references)
  ) {
    throw new Error("Invalid draft")
  }
  const references: Reference[] = []
  for (const source of draft.references) {
    if (
      !source ||
      typeof source.title !== "string" ||
      !source.title.trim() ||
      typeof source.url !== "string" ||
      !(source.kind === "url" || sourceKind(source.kind))
    ) {
      throw new Error("Invalid reference")
    }
    const url = safeUrl(source.url)
    if (!url) {
      throw new Error("Invalid URL")
    }
    const id =
      source.kind !== "url" && typeof source.id === "string" && referenceAttributes(url, source.id)
        ? source.id
        : undefined
    references.push({ id, title: source.title, url, kind: source.kind })
  }
  return { title: draft.title, body: draft.body, references }
}

export function articleFile(title: string, editor: Editor) {
  const heading = document.createElement("h1")
  heading.textContent = title.trim()
  return (
    '<!doctype html><html><head><meta charset="UTF-8"><title>' +
    heading.innerHTML +
    "</title></head><body><article>" +
    (heading.textContent ? heading.outerHTML : "") +
    editor.getHTML() +
    "</article></body></html>"
  )
}

export function download(file: string, body: string, type: string) {
  const url = URL.createObjectURL(new Blob([body], { type }))
  const link = document.createElement("a")
  link.href = url
  link.download = file
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
