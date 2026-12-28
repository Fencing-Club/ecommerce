import { DomUtils, parseDocument } from "htmlparser2"
import { tokens } from "./inspiration"
import type { Entry } from "./sources"

function terms(text: string) {
  return new Set(
    [...tokens(text.normalize("NFD").replace(/\p{M}/gu, ""))].map((word) => word.replace(/([^s])s$/u, "$1"))
  )
}
type Section = { heading: Set<string>; items: Set<string>[] }

/** Keep the nearest heading for disambiguation. Never search for placements in existing anchors. */
export function productSections(body: string) {
  const root = parseDocument(body)
  for (const node of DomUtils.findAll((n) => ["a", "code", "pre"].includes(n.name), root.children)) {
    DomUtils.removeElement(node)
  }
  const sections: Section[] = []
  let current: Section = { heading: new Set(), items: [] }
  for (const node of DomUtils.findAll((n) => ["h2", "h3", "p", "li"].includes(n.name), root.children)) {
    const text = DomUtils.textContent(node)
    if (node.name === "h2" || node.name === "h3") {
      current = { heading: terms(text), items: [] }
      continue
    }
    if (node.name === "li" && DomUtils.findOne((n) => n.name === "p", node.children)) {
      continue
    }
    for (const part of text.split(/[.!?。！？]\s*/u)) {
      const item = terms(part)
      if (!item.size) {
        continue
      }
      if (!current.items.length) {
        sections.push(current)
      }
      current.items.push(item)
    }
  }
  return sections
}

/** Use the headings and short item names first when the catalog exceeds one search page. */
export function sectionQueries(sections: Section[]) {
  return sections.map((s) => [
    ...new Set([...s.heading, ...s.items.toSorted((a, b) => a.size - b.size).flatMap((item) => [...item])])
  ])
}

/** Rank against each local need. Round-robin across sections before filling in alternatives. */
export function sectionProducts(sections: Section[], rows: Entry[], limit: number) {
  const index = new Map<string, number[]>()
  const titles = rows.map((row, i) => {
    const words = terms(row.title)
    for (const word of words) {
      const posting = index.get(word) ?? []
      posting.push(i)
      index.set(word, posting)
    }
    return words
  })
  const descriptions = rows.map((row) => terms(row.text.slice(0, 350)))
  const queues = sections.map(({ heading, items }) => {
    const best = new Map<number, number>()
    for (const item of items) {
      const hits = new Map<number, number>()
      for (const word of item) {
        const matching = index.get(word)
        if (!matching) {
          continue
        }
        const weight = Math.log(1 + rows.length / matching.length)
        for (const i of matching) {
          hits.set(i, (hits.get(i) ?? 0) + weight)
        }
      }
      const ranked = [...hits]
        .flatMap(([i, score]) => {
          const title = titles[i]
          const matches = [...title].filter((w) => item.has(w))
          const context = [...title].filter((w) => heading.has(w) && !item.has(w)).length
          if (matches.length < 2 && !context && score < Math.log(5) && rows.length >= 5) {
            return []
          }
          // Reward specific local matches over incidental mentions of a category or part.
          const details = [...item].filter((w) => !title.has(w) && descriptions[i].has(w)).length
          const specificity = matches.length + Math.min(context, 1)
          return [{ i, score: ((score + context * 2 + Math.min(details, 3)) * specificity) / Math.sqrt(title.size) }]
        })
        .sort((a, b) => b.score - a.score)
      for (const [rank, hit] of ranked.slice(0, 3).entries()) {
        best.set(hit.i, Math.max(best.get(hit.i) ?? 0, hit.score / (1 + rank)))
      }
    }
    return [...best].sort((a, b) => b[1] - a[1]).map(([i]) => rows[i])
  })
  const chosen = new Set<Entry>()
  for (let pass = 0; pass < limit && chosen.size < limit; pass++) {
    let added = false
    for (const queue of queues) {
      const row = queue.find((r) => !chosen.has(r))
      if (!row) {
        continue
      }
      chosen.add(row)
      added = true
      if (chosen.size === limit) {
        break
      }
    }
    if (!added) {
      break
    }
  }
  // Compare a few specific variants with their base listing before asking the
  // reviewer to select a size, pack or specification. Never infer equivalence.
  const alternatives = new Set<Entry>()
  const candidates = [...chosen].filter((row) => terms(row.title).size >= 2)
  for (const row of candidates) {
    const variant = rows.find((other) => !chosen.has(other) && other.title.startsWith(row.title + " "))
    if (variant) {
      alternatives.add(variant)
    }
    if (alternatives.size >= 6) {
      break
    }
  }
  return [...chosen, ...alternatives]
}
