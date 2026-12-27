import { Parser } from "htmlparser2"
import { record } from "./generation.ts"

type Row = Record<string, unknown>
type Source = { archive?: boolean; id: string; kind: "store" | "evidence" | "background"; text: string }
type Candidate = { id: string; title: string; description: string }
type Plan = {
  brief: Row
  idea: Row
  outline: Row | null
  sources: Source[]
  products: Candidate[]
  articles: Candidate[]
}
type Step = (name: string, input: Row) => Promise<Row>
export const articleTags = ["p", "h2", "h3", "ul", "ol", "li", "em", "strong", "blockquote"]
const tags = new Set(articleTags)

export class CopiedPassage extends Error {
  readonly sourceId: string
  constructor(id: string) {
    super("Copied background passage")
    this.sourceId = id
  }
}

function matchesClaim(visible: string, excerpt: string) {
  const text = excerpt.trim().replace(/\s+/gu, " ")
  if (!text) {
    return false
  }
  if (visible.includes(text)) {
    return true
  }
  // A quoted clause may be capitalized as a sentence in the claim map.
  // Preserve acronyms, units and every character after the first letter.
  return /^\p{Lu}\p{Ll}+ /u.test(text) && visible.includes(" " + text.replace(/^./u, (letter) => letter.toLowerCase()))
}

export function checkCandidate(article: Row, sources: Source[]) {
  if (
    typeof article.title !== "string" ||
    !article.title.trim() ||
    typeof article.excerpt !== "string" ||
    article.excerpt.length > 240 ||
    typeof article.bodyHtml !== "string" ||
    !Array.isArray(article.claims) ||
    !Array.isArray(article.openQuestions)
  ) {
    throw new Error("Incomplete article")
  }
  const eligible = new Set(
    sources.filter((item) => item.kind === "store" || item.kind === "evidence").map((item) => item.id)
  )
  let text = ""
  const parser = new Parser({
    onopentag(tag, attrs) {
      if (!tags.has(tag) || Object.keys(attrs).length) {
        throw new Error("Unexpected markup")
      }
    },
    onclosetag(tag) {
      if (!["em", "strong"].includes(tag)) {
        text += " "
      }
    },
    ontext(value) {
      text += value
    }
  })
  parser.end(article.bodyHtml)
  const visible = text.trim().replace(/\s+/gu, " ")
  if (!visible) {
    throw new Error("More evidence needed")
  }
  const normalized = (value: string) =>
    value
      .normalize("NFKC")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim()
  const draft = normalized([article.title, visible, article.excerpt].join(" "))
  for (const source of sources) {
    if (source.kind === "store") {
      continue
    }
    const original = normalized(source.text)
    const words = original.split(" ")
    for (let i = 0; i + 12 <= words.length; i++) {
      const phrase = words.slice(i, i + 12).join(" ")
      if (phrase.length >= 48 && draft.includes(phrase)) {
        throw new CopiedPassage(source.id)
      }
    }
    for (const run of original.matchAll(/[\p{L}\p{N}]{36,}/gu)) {
      for (let i = 0; i + 36 <= run[0].length; i++) {
        if (draft.includes(run[0].slice(i, i + 36))) {
          throw new CopiedPassage(source.id)
        }
      }
    }
  }
  for (const claim of article.claims) {
    if (
      !record(claim) ||
      typeof claim.excerpt !== "string" ||
      !matchesClaim(visible, claim.excerpt) ||
      !Array.isArray(claim.sourceIds) ||
      !claim.sourceIds.length ||
      !claim.sourceIds.every((id) => eligible.has(id))
    ) {
      throw new Error("Unresolved claim reference")
    }
  }
  return {
    words: visible.split(" ").length,
    claims: article.claims.length,
    openQuestions: article.openQuestions.length
  }
}

/** Each named operation must be checkpointed by its caller. Recommendations never mutate the article. */
export async function writeRevision(plan: Plan, step: Step) {
  const { brief, idea, outline, sources, products, articles } = plan
  const article = await step("draft", { brief, idea, outline, sources })
  const checks = checkCandidate(article, sources)
  const review = { brief, article, sources }
  async function suggest(name: string, candidates: Candidate[]) {
    if (!candidates.length) {
      return []
    }
    const limit = name === "commercial-crosslinks" ? candidates.length : 2
    const result = await step("recommendations/" + name, { brief, article, candidates, limit })
    if (!Array.isArray(result.recommendations) || result.recommendations.length > limit) {
      throw new Error("Unexpected recommendations")
    }
    const ids = new Set(candidates.map((item) => item.id))
    for (const item of result.recommendations) {
      if (
        !record(item) ||
        typeof item.candidateId !== "string" ||
        !ids.delete(item.candidateId) ||
        typeof item.anchor !== "string" ||
        !item.anchor.trim() ||
        typeof article.bodyHtml !== "string" ||
        !article.bodyHtml.includes(item.anchor)
      ) {
        throw new Error("Unresolved link")
      }
    }
    return result.recommendations
  }
  const [facts, style, commercial, reading] = await Promise.all([
    step("review/claims", review),
    step("review/writing", review),
    suggest("commercial-crosslinks", products),
    suggest("further-reading", articles)
  ])
  if (!Array.isArray(facts.findings) || !Array.isArray(style.findings)) {
    throw new Error("Review unavailable")
  }
  return { article, checks, facts: facts.findings, style: style.findings, commercial, reading }
}
