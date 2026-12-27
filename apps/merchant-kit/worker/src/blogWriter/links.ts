import { DomUtils, parseDocument } from "htmlparser2"
import type { DocBody, Evidence, Finding, LinkDecision } from "../../../shared/blogWriter"
import { isRecord } from "../../../shared/valueGuards"
import { plain, str } from "./content"
import { storeSimilarities } from "./coverage"
import { tokens, passage } from "./inspiration"
import { placementIndex } from "./linkPlacement"
import { storeEntries } from "./opportunities"
import { productSections, sectionProducts, sectionQueries } from "./productDiscovery"
import { search } from "./sources"
import { type Context, type Work, enqueue, ensure, put, read, uid } from "./storage"
import { linkPreference, ideaWeights } from "./strategy"

type Destination = { kind: LinkDecision["kind"]; title: string; description?: string }
type Option = Destination & { id: string; pin: Evidence }
type Decision = LinkDecision & { destination?: Destination; occurrences?: number; context?: string; heading?: string }
type LinkContext = { brief: Record<string, unknown>; article: Record<string, unknown> }

function destinationKey(url: string) {
  const parsed = new URL(url)
  return parsed.origin + parsed.pathname.replace(/\/$/u, "")
}
function anchors(body: string) {
  const root = parseDocument(body)
  return DomUtils.findAll(
    (node) => node.name === "a" && !!node.attribs.href && URL.canParse(node.attribs.href),
    root.children
  ).map((node) => ({
    key: destinationKey(node.attribs.href),
    anchor: DomUtils.textContent(node).trim(),
    passage: node.parent ? DomUtils.textContent(node.parent).trim().slice(0, 1400) : ""
  }))
}

/** Keep commercial choices separate from factual evidence, even with eight full pins. */
export async function storeDestinations(ctx: Context, job: Work, pins: Evidence[], doc?: DocBody, self?: string) {
  const question = [
    job.editorial?.focus,
    job.editorial?.promise,
    doc?.title ?? job.title,
    doc?.excerpt,
    job.idea?.question,
    job.idea?.keywords?.join(" "),
    job.idea?.outline?.slice(0, 1200),
    job.question,
    job.idea?.brief
  ]
    .filter(Boolean)
    .join(" ")
  const focus = tokens(question)
  const body = tokens(plain(doc?.body ?? ""))
  const seen = new Set([...pins.map((p) => destinationKey(p.url)), ...anchors(doc?.body ?? "").map((v) => v.key)])
  const kinds = (["products", "articles", "pages"] as const).filter((kind) => {
    if (job.kind !== "ideas") {
      return linkPreference(job, kind) !== "off"
    }
    const priorities = ideaWeights(job)
    return kind === "products" ? priorities.productRelevance > 0 : priorities.relatedReading > 0
  })
  const entries = (await Promise.all(kinds.map((kind) => storeEntries(ctx, job, kind, [...focus])))).flat()
  // A batch of pitches should not rebuild the same embedding cache for each question.
  const semantic =
    job.kind === "ideas"
      ? new Map<string, number>()
      : await storeSimilarities(ctx, entries, question).catch(() => new Map<string, number>())
  const selected: Evidence[] = []
  if (doc && kinds.includes("products")) {
    const sections = productSections(doc.body)
    const products = entries.filter((e) => e.kind === "products")
    const pool = new Map(products.map((e) => [e.id, e]))
    if (products.length >= 500) {
      for (const words of sectionQueries(sections).slice(0, 12)) {
        for (const row of await storeEntries(ctx, job, "products", words)) {
          pool.set(row.id, row)
        }
      }
    }
    const available = [...pool.values()].filter((row) => !seen.has(destinationKey(row.url)))
    const budget = linkPreference(job, "products") === "prioritize" ? 40 : 34
    for (const row of sectionProducts(sections, available, budget)) {
      const key = destinationKey(row.url)
      if (seen.has(key)) {
        continue
      }
      seen.add(key)
      const { text, ...metadata } = row
      selected.push({ ...metadata, excerpt: text.slice(0, 350) })
    }
  }
  for (const kind of kinds) {
    const rows = entries.filter((entry) => entry.kind === kind)
    const frequency = new Map<string, number>()
    const titles = rows.map((row) => {
      const terms = tokens(row.title)
      for (const term of terms) {
        frequency.set(term, (frequency.get(term) ?? 0) + 1)
      }
      return { row, terms }
    })
    const ranked = titles
      .flatMap(({ row, terms }) => {
        if (
          row.id === self ||
          seen.has(destinationKey(row.url)) ||
          (kind === "articles" && doc?.title.trim().toLowerCase() === row.title.trim().toLowerCase())
        ) {
          return []
        }
        let score = 0
        for (const term of terms) {
          // Rare title matches matter more than a store-wide category word.
          const weight = Math.log(1 + rows.length / (frequency.get(term) ?? 1))
          score += weight * (focus.has(term) ? 3 : Number(body.has(term)))
        }
        const shared = [...terms].filter((term) => focus.has(term))
        const overlap = [...tokens(row.text.slice(0, 500))].filter((term) => focus.has(term)).length
        const similarity = semantic.get(row.version) ?? 0
        // A store-wide noun by itself is weak evidence for a particular destination.
        const specific = shared.some((term) => (frequency.get(term) ?? 0) <= Math.max(1, rows.length * 0.25))
        if (rows.length >= 5 && !specific && shared.length < 2 && overlap < 2 && similarity < 0.6) {
          return []
        }
        if (score === 0 && overlap < 2 && similarity < 0.55) {
          return []
        }
        return [{ score: score / Math.sqrt(Math.max(1, terms.size)) + overlap + 5 * similarity, row }]
      })
      .sort((a, b) => b.score - a.score)
    let count = 0
    for (const { row } of ranked) {
      const key = destinationKey(row.url)
      if (seen.has(key)) {
        continue
      }
      seen.add(key)
      const { text, ...metadata } = row
      selected.push({ ...metadata, excerpt: passage(text, focus).slice(0, doc ? 350 : 800) })
      if (++count === (linkPreference(job, kind) === "prioritize" && job.kind !== "ideas" ? 6 : 4)) {
        break
      }
    }
  }
  if (job.kind === "ideas" || doc) {
    return selected
  }
  // Reserve a look at each enabled destination type. Keep relevance order within each list.
  const groups = kinds
    .toSorted(
      (a, b) => Number(linkPreference(job, b) === "prioritize") - Number(linkPreference(job, a) === "prioritize")
    )
    .map((kind) => selected.filter((p) => p.kind === kind))
  const result: Evidence[] = []
  while (result.length < 8 && groups.some((g) => g.length)) {
    for (const group of groups) {
      const next = group.shift()
      if (next) {
        result.push(next)
      }
    }
  }
  return result.slice(0, 8)
}

export async function reviewLinks(ctx: Context, job: Work, doc: DocBody, pins: Evidence[]) {
  const self = ctx.row.manifest.articles.find((a) => a.id === job.target)?.remote?.gid
  let candidates: Evidence[] = []
  if (job.destinationsKey) {
    const saved = await read<Evidence[]>(ctx, job.destinationsKey)
    // Revalidate the frozen IDs and versions without reordering candidate IDs across retries.
    for (let offset = 0; offset < saved.length; offset += 8) {
      await search(ctx, "", true, true, saved.slice(offset, offset + 8))
    }
    candidates = saved
  } else if (!job.workflow) {
    candidates = await storeDestinations(ctx, job, pins, doc, self)
    if (candidates.length) {
      job.destinationsKey = (await put(ctx, candidates)).key
      job.sources = [...new Set([...(job.sources ?? []), ...candidates.map((p) => p.source)])]
    }
  }
  return linkOptions([...pins, ...candidates], doc, self).filter((option) => linkPreference(job, option.kind) !== "off")
}

/** Only offer published destinations outside the current article. */
export function linkOptions(pins: Evidence[], doc: DocBody, self?: string) {
  const seen = new Set(anchors(doc.body).map((v) => v.key))
  const options: Option[] = []
  for (const [index, pin] of pins.entries()) {
    if (pin.kind === "feed" || pin.id === self) {
      continue
    }
    const key = destinationKey(pin.url)
    if (seen.has(key)) {
      continue
    }
    seen.add(key)
    options.push({
      id: "R" + (index + 1),
      kind: pin.kind,
      title: pin.title,
      description: pin.excerpt.slice(0, 350),
      pin
    })
  }
  return options
}
export function optionsFor(step: string, options: Option[]) {
  const reading = step.endsWith("further-reading")
  return options.filter((v) => (v.kind !== "products") === reading)
}
export function publicOptions(options: Option[]) {
  const redact = (value: string) => value.replace(/https?:\/\/[^\s]+/giu, "")
  return options.map(({ id, kind, title, description }) => ({
    id,
    kind,
    title: redact(title),
    description: description && redact(description)
  }))
}
export function suggestLinks(options: Option[], doc: DocBody, output: Record<string, unknown>, prior: Finding[]) {
  const productPass = options.some((option) => option.kind === "products")
  ensure(Array.isArray(output.recommendations) && (productPass || output.recommendations.length <= 2))
  const locate = placementIndex(doc.body)
  const used = new Set(prior.flatMap((f) => (f.target ? [f.target.url] : [])))
  const result: Finding[] = []
  for (const item of output.recommendations) {
    ensure(isRecord(item))
    const target = options.find((v) => v.id === item.candidateId)?.pin
    ensure(target)
    const phrase = str(item.anchor, 160, true).trim()
    let context = str(item.context || phrase, 320, true).trim()
    const benefit = str(item.benefit, 1000, true)
    const heading = typeof item.heading === "string" ? item.heading.trim() : ""
    // A unique surrounding phrase can locate a repeated name without linking nearby verbs.
    let anchor =
      target.kind === "products" && target.title.length >= 3 && phrase.includes(target.title) ? target.title : phrase
    // A model may quote a neighboring list item as context. A verbatim, unique
    // match in its named section is sufficient. Never guess between occurrences.
    let linkHeading = heading || undefined
    let position = locate(anchor, context, linkHeading)
    if (!position && linkHeading && target.kind === "products" && anchor === phrase) {
      position = locate(anchor, anchor, linkHeading)
      context = anchor
    }
    // For a valid paraphrase, prefer the unique full product name where the item is
    // introduced. Recover a missing phrase only within its specified section.
    if (
      target.kind === "products" &&
      anchor !== target.title &&
      target.title.length >= 3 &&
      target.title.length <= 160 &&
      (position ? /\S\s+\S/u.test(target.title) : linkHeading && anchor === phrase) &&
      !options.some((o) => o.pin.url !== target.url && o.pin.title.toLowerCase().includes(target.title.toLowerCase()))
    ) {
      const match = locate(target.title, target.title, position ? undefined : linkHeading)
      if (
        match &&
        !/[\p{L}\p{N}_]$/u.test(match.text.slice(0, match.at)) &&
        !/^[\p{L}\p{N}_]/u.test(match.text.slice(match.until))
      ) {
        position = match
        linkHeading = match.heading || undefined
        anchor = target.title
        context = anchor
      }
    }
    if (!position || used.has(target.url)) {
      continue
    }
    if (target.kind !== "products") {
      const terms = tokens(anchor)
      const title = tokens(target.title)
      // A concise paraphrase can work when it names the subject and the
      // claimed benefit is specific to the destination. Grade it independently.
      const titleMatches = [...terms].filter((term) => title.has(term)).length
      const details = tokens(target.title + " " + target.excerpt)
      const support = [...tokens(benefit)].filter((term) => !terms.has(term) && details.has(term)).length
      // A compound phrase can describe a task without repeating the destination's title.
      const compound = anchor.split(/[\s\p{Pd}]+/u).filter(Boolean).length >= 3
      const supported = terms.size >= 2 && ((titleMatches >= 1 && support >= 2) || (compound && support >= 3))
      if (
        anchor.split(/\s+/u).length < 3 &&
        /\s/u.test(target.title) &&
        !target.title.toLowerCase().includes(anchor.toLowerCase()) &&
        titleMatches < 2 &&
        !supported
      ) {
        continue
      }
    }
    const overlaps = [...prior, ...result].some((f) => {
      const other = f.target && locate(f.excerpt, f.linkContext, f.linkHeading)
      return other && other.start === position.start && other.at < position.until && position.at < other.until
    })
    if (overlaps) {
      continue
    }
    used.add(target.url)
    result.push({
      type: target.kind === "products" ? "link" : "reading",
      excerpt: anchor,
      linkHeading,
      linkContext: anchor === context ? undefined : context,
      issue: benefit,
      action: target.title,
      target
    })
  }
  return result
}

/** One independent score per destination. Never transmit an href, tracking arguments or private notes. */
async function queueLink(
  ctx: Context,
  parent: Work,
  context: LinkContext,
  decision: Decision,
  candidates: Destination[],
  revised = false
) {
  const { mode, kind, anchor, destination } = decision
  const article = parent.article ?? parent.target
  const title = destination?.title ?? parent.title
  const existing = ctx.row.manifest.jobs.find(
    (j) =>
      j.parent === parent.id &&
      j.link?.mode === mode &&
      j.link.kind === kind &&
      j.link.anchor === anchor &&
      j.title === title.slice(0, 180)
  )
  if (existing && !revised) {
    return existing.id
  }
  const start = Date.now()
  const observation = {
    name: "blog-writer/internal-link",
    version: 1,
    start,
    end: start + 1,
    settings: {},
    input: { ...context, candidates },
    output: decision
  }
  const saved = await put(ctx, observation)
  const job = enqueue(ctx.row.manifest, "scores", article, title, parent.actor)
  job.scope = "link"
  job.article = article
  job.parent = parent.id
  job.revision = parent.revision
  job.link = { mode, kind, anchor }
  job.trace = parent.trace
  job.span = uid().slice(0, 16)
  job.sources = parent.sources
  job.input = saved.key
  return job.id
}

export async function gradeSuggestions(
  ctx: Context,
  job: Work,
  context: LinkContext,
  options: Option[],
  findings: Finding[],
  revised = false
) {
  const candidates = publicOptions(options)
  if (!findings.length && candidates.length) {
    await queueLink(ctx, job, context, { mode: "skipped", kind: candidates[0].kind, anchor: "" }, candidates)
  }
  for (const finding of findings) {
    const option = options.find((o) => o.pin.id === finding.target?.id)
    const destination = candidates.find((v) => v.id === option?.id)
    ensure(destination)
    finding.evaluation = await queueLink(
      ctx,
      job,
      context,
      {
        mode: "suggested",
        kind: destination.kind,
        anchor: finding.excerpt,
        context: finding.linkContext,
        heading: finding.linkHeading,
        destination
      },
      [destination],
      revised
    )
  }
}

export async function gradeSavedLinks(ctx: Context, job: Work, context: LinkContext, doc: DocBody, pins: Evidence[]) {
  const links = anchors(doc.body)
  const article = ctx.row.manifest.articles.find((a) => a.id === job.target)
  const proposed =
    article?.history.flatMap(
      (revision) =>
        revision.review?.flatMap((finding) => {
          const target = finding.target
          return target && ctx.row.manifest.sources.some((s) => s.id === target.source && !s.unavailable)
            ? [target]
            : []
        }) ?? []
    ) ?? []
  const counts = new Map<string, number>()
  for (const link of links) {
    counts.set(link.key, (counts.get(link.key) ?? 0) + 1)
  }
  for (const link of links) {
    const occurrences = counts.get(link.key)
    if (!occurrences) {
      continue
    }
    counts.delete(link.key)
    const target =
      pins.find((p) => destinationKey(p.url) === link.key) ??
      proposed.find((p) => destinationKey(p.url) === link.key) ??
      doc.references.find((r) => destinationKey(r.url) === link.key)
    if (!target || target.kind === "feed" || target.kind === "url") {
      continue
    }
    if ("source" in target) {
      job.sources = [...new Set([...(job.sources ?? []), target.source])]
    }
    const { title, kind } = target
    const destination = { kind, title, description: "excerpt" in target ? target.excerpt.slice(0, 350) : undefined }
    await queueLink(
      ctx,
      job,
      { brief: context.brief, article: { ...context.article, passage: link.passage } },
      { mode: "saved", anchor: link.anchor.slice(0, 160), kind, destination, occurrences },
      [destination]
    )
  }
}
