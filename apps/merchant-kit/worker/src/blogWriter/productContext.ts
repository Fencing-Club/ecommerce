import type { DocBody, Finding, Grade } from "../../../shared/blogWriter"
import { isRecord } from "../../../shared/valueGuards"
import { escaped } from "./content"
import { placementIndex } from "./linkPlacement"
import { type linkOptions } from "./links"
import type { Work } from "./storage"

export const proposeContext = "recommendations/product-context"
export const verifyContext = "review/product-context"

type Options = ReturnType<typeof linkOptions>
export type ProductEdit = {
  candidateId: string
  before: string
  after: string
  heading: string
  evidence: string
  finding: Finding
}

export function coverageScore(scores?: Grade[]) {
  return scores?.find((s) => s.name === "bw-links-product-coverage" && s.scale === "1-10")?.value
}

export function protectedLinks(job: Work, findings: Finding[]) {
  return findings.filter((f) => f.evaluation && job.reviewedLinks?.includes(f.evaluation))
}

export function unusedProducts(options: Options, kept: Finding[]) {
  return options.filter((o) => o.kind === "products" && !kept.some((f) => f.target?.url === o.pin.url))
}

export function auditCandidates(options: Options, kept: Finding[], scores?: Grade[]) {
  const feedback =
    scores
      ?.filter((s) => s.name === "bw-links-product-coverage" || s.name === "bw-links-opportunities")
      .map((s) => s.comment) ?? []
  const mentions = new Set(feedback.join(" ").match(/\bR\d+\b/gu))
  const available = unusedProducts(options, kept)
  const named = available.filter((o) => mentions.has(o.id))
  return { choices: named.length ? named : available, feedback }
}

const text = (v: unknown, max: number, min = 1): v is string =>
  typeof v === "string" && v.length <= max && v.trim().length >= min && v.trim() === v

/** Only edit one plain text run per change. The model cannot submit HTML, a URL or a new destination. */
export function productEdits(doc: DocBody, options: Options, kept: Finding[], output: Record<string, unknown>) {
  if (!Array.isArray(output.edits) || output.edits.length > 2) {
    return []
  }
  const locate = placementIndex(doc.body)
  const used = new Set(kept.map((f) => locate(f.excerpt, f.linkContext, f.linkHeading)?.start))
  const edits: ProductEdit[] = []
  const choices = unusedProducts(options, kept)
  for (const raw of output.edits) {
    if (!isRecord(raw)) {
      continue
    }
    const { candidateId, heading, before, after, evidence, anchor, benefit } = raw
    const option = choices.find((o) => o.id === candidateId)
    if (
      !option ||
      edits.some((edit) => edit.candidateId === candidateId) ||
      !text(before, 300, 8) ||
      !text(after, Math.min(320, before.length + 180), 8) ||
      !text(heading, 250, 0) ||
      !text(evidence, 350, 5) ||
      !text(anchor, 80, 2) ||
      !text(benefit, 600) ||
      before === after ||
      !after.includes(anchor) ||
      after.indexOf(anchor) !== after.lastIndexOf(anchor) ||
      /[<>\r\n]|\b(?:https?:|www\.)|\]\(/iu.test(after) ||
      !(option.title.includes(evidence) || option.description?.includes(evidence))
    ) {
      continue
    }
    const position = locate(before, before, heading || undefined)
    if (!position || position.heading !== heading || used.has(position.start)) {
      continue
    }
    const words = (s: string) => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
    const original = words(before)
    const replacement = new Set(words(after))
    if (original.length >= 4 && original.filter((w) => replacement.has(w)).length * 2 < original.length) {
      continue
    }
    const numeric = after.match(/\d+(?:[.,]\d+)?/gu) ?? []
    const support = new Set((before + " " + evidence).match(/\d+(?:[.,]\d+)?/gu))
    if (numeric.some((n) => !support.has(n))) {
      continue
    }
    used.add(position.start)
    edits.push({
      candidateId: option.id,
      heading,
      before,
      after,
      evidence,
      finding: {
        type: "link",
        excerpt: anchor,
        linkContext: after,
        linkHeading: heading || undefined,
        issue: benefit,
        action: option.title,
        target: option.pin
      }
    })
  }
  return edits
}

export function approvedEdits(edits: ProductEdit[], decisions: unknown) {
  if (!Array.isArray(decisions)) {
    return []
  }
  return edits.filter((edit) => {
    const matches = decisions.filter((item) => isRecord(item) && item.candidateId === edit.candidateId)
    const decision: unknown = matches[0]
    return matches.length === 1 && isRecord(decision) && decision.approve === true && text(decision.reason, 1000)
  })
}

/** Apply edits against the frozen source, then re-resolve the exact anchor contexts. */
export function editedBody(body: string, edits: ProductEdit[]) {
  const locate = placementIndex(body)
  const replacements = edits.map((edit) => {
    const node = locate(edit.before, edit.before, edit.heading || undefined)
    if (!node) {
      return
    }
    return {
      start: node.start,
      end: node.end,
      text: escaped(node.text.slice(0, node.at) + edit.after + node.text.slice(node.until))
    }
  })
  if (new Set(replacements.map((r) => r?.start)).size !== edits.length) {
    return
  }
  let updated = body
  for (const r of replacements.sort((a, b) => (b?.start ?? 0) - (a?.start ?? 0))) {
    if (!r) {
      return
    }
    updated = updated.slice(0, r.start) + r.text + updated.slice(r.end)
  }
  const check = placementIndex(updated)
  if (updated.length > 120000 || edits.some(({ finding: f }) => !check(f.excerpt, f.linkContext, f.linkHeading))) {
    return
  }
  return updated
}
