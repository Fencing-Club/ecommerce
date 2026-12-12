// What the editor's preview needs beyond the Worker's rendering.
import type { EmailTemplate } from "./emailsApi"

const base = '<base target="_blank">'

/**
 * An email's HTML for the preview's frame, with its links opening in a new tab rather than inside the frame. The
 * `base` element goes in the head, after the doctype, so the email keeps its standards mode.
 */
export function previewDocument(html: string) {
  const head = /<head(\s[^>]*)?>/i.exec(html)
  if (head) {
    const end = head.index + head[0].length
    return html.slice(0, end) + base + html.slice(end)
  }
  const doctype = /^\s*<!doctype[^>]*>/i.exec(html)
  if (doctype) {
    return doctype[0] + base + html.slice(doctype[0].length)
  }
  return base + html
}

export const sameTemplate = (a: EmailTemplate, b: EmailTemplate) => a.subject === b.subject && a.html === b.html
