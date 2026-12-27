import { DomUtils, parseDocument } from "htmlparser2"

/** A suggestion may name a heading to distinguish identical checklist items.
 * Resolve against decoded text, but preserve offsets in the original HTML. */
export function placementIndex(html: string) {
  const root = parseDocument(html, { withStartIndices: true, withEndIndices: true })
  const runs: { text: string; heading: string; start: number; end: number }[] = []
  let heading = ""
  function visit(nodes: typeof root.children, allowed: boolean) {
    for (const n of nodes) {
      if (n.type === "text" && allowed && n.startIndex !== null && n.endIndex !== null) {
        runs.push({ text: n.data, heading, start: n.startIndex, end: n.endIndex + 1 })
      }
      if (n.type !== "tag") {
        continue
      }
      if (/^h[1-6]$/u.test(n.name)) {
        heading = DomUtils.textContent(n).trim()
      } else if (!["a", "code", "pre", "th", "thead"].includes(n.name)) {
        visit(n.children, allowed || n.name === "p" || n.name === "li" || n.name === "td")
      }
    }
  }
  visit(root.children, false)
  return (anchor: string, context = anchor, section?: string) => {
    const offset = context.indexOf(anchor)
    if (!anchor || offset < 0 || offset !== context.lastIndexOf(anchor)) {
      return
    }
    const matches = runs.filter((run) => (!section || run.heading === section) && run.text.includes(context))
    const match = matches[0]
    if (!match || matches.length !== 1 || match.text.indexOf(context) !== match.text.lastIndexOf(context)) {
      return
    }
    const at = match.text.indexOf(context) + offset
    return { ...match, at, until: at + anchor.length }
  }
}
