import { researchSource, type Evidence, type WorkspaceResponse } from "../../../shared/blogWriter"
import { isRecord, isStringList } from "../../../shared/valueGuards"
import { isSignedHex, signHex } from "../shopify"
import { plain, str, web } from "./content"
import { passage, tokens } from "./inspiration"
import { commit, type Context, digest, ensure, put, read, type Work } from "./storage"

type Excerpt = Pick<Evidence, "title" | "url" | "excerpt">
const excerptLimit = 1800

// A signature binds a manual or automated selection to the returned text and this installation.
// A saved revision can be replayed without a second search or access to another shop's results.
function payload(ctx: Context, item: Excerpt) {
  return JSON.stringify([researchSource, ctx.row.installation, item.url, item.title, item.excerpt])
}
async function evidence(item: Excerpt, version: string): Promise<Evidence> {
  return { ...item, kind: "feed", source: researchSource, id: await digest(item.url), version }
}
export async function verifyResearch(ctx: Context, pin: Record<string, unknown>) {
  const item = { url: web(pin.url), title: str(pin.title, 250, true), excerpt: str(pin.excerpt, excerptLimit, true) }
  const signature = str(pin.version, 64, true)
  ensure(await isSignedHex(ctx.env.SHOPIFY_CLIENT_SECRET, payload(ctx, item), signature), "stale")
  const match = await evidence(item, signature)
  ensure(match.id === pin.id && pin.kind === match.kind, "stale")
  return match
}

function cells(line: string) {
  return line
    .replace(/^\||\|$/gu, "")
    .split("|")
    .map((cell) => cell.trim())
}

// Two matches can bracket a size, price tier or age group the query didn't name.
// A reader needs to know whether the selected rows really are consecutive.
function tableExcerpt(lines: string[], matches: number[], labels: string[]) {
  const selected: string[] = []
  for (const [index, line] of matches.entries()) {
    if (index && line > matches[index - 1] + 1) {
      selected.push("[rows omitted]")
    }
    selected.push(lines[line])
  }
  const first = matches[0]
  const last = matches[matches.length - 1]
  const compact = [...labels, ...selected].join("\n")
  const full = last - first < 4 ? [...labels, ...lines.slice(first, last + 1)].join("\n") : compact
  return { compact: full.length <= compact.length ? full : compact, full }
}

/** Short prices and dates often live in Markdown tables. Keep a matching row
 * with its column labels and nearby caption, even for multiple time periods. */
function researchPassage(lines: string[], terms: Set<string>) {
  const prose: string[] = []
  const tables: ReturnType<typeof tableExcerpt>[] = []
  for (let i = 0; i < lines.length; i++) {
    const header = lines[i]
    const divider = lines[i + 1]
    if (header.includes("|") && divider?.includes("|")) {
      const columns = cells(header).length
      const rules = cells(divider)
      if (columns > 1 && rules.length === columns && rules.every((s) => /^:?-{3,}:?$/u.test(s))) {
        const captions: string[] = []
        // A note between a date range and a table can qualify both. Keep them together.
        for (let k = i - 1; k >= Math.max(0, i - 2); k--) {
          if (lines[k].length > 200 || lines[k].includes("|")) {
            break
          }
          captions.unshift(lines[k])
        }
        const matches: number[] = []
        i++
        while (lines[i + 1]?.includes("|") && cells(lines[i + 1]).length === columns) {
          const row = lines[++i]
          if (matches.length < 4 && [...tokens(row)].some((word) => terms.has(word))) {
            matches.push(i)
          }
        }
        if (matches.length) {
          tables.push(tableExcerpt(lines, matches, [...captions, header]))
        }
        continue
      }
    }
    if (header.length >= 35) {
      prose.push(header)
    }
  }
  const selection = passage(prose.join("\n"), terms)
  const stop = selection.match(/[.!?。！？](?=\s|$)[^.!?。！？]*$/u)?.index
  const excerpt = stop && stop >= 300 ? selection.slice(0, stop + 1) : selection
  // Reserve space for later captions and dates before filling short gaps.
  const included = []
  let remaining = excerptLimit - excerpt.length
  for (const table of tables) {
    const size = table.compact.length + (excerpt || included.length ? 2 : 0)
    if (size <= remaining) {
      included.push(table)
      remaining -= size
    }
  }
  if (!included.length) {
    return excerpt.length >= 100 ? excerpt : undefined
  }
  const sections = included.map(({ compact, full }) => {
    const extra = full.length - compact.length
    if (extra > remaining) {
      return compact
    }
    remaining -= extra
    return full
  })
  return [excerpt, ...sections].filter(Boolean).join("\n\n")
}

function result(item: unknown, terms: Set<string>) {
  if (!isRecord(item) || typeof item.markdown !== "string" || typeof item.url !== "string" || !URL.canParse(item.url)) {
    return
  }
  const metadata = isRecord(item.metadata) ? item.metadata : {}
  const url = new URL(item.url)
  if (
    url.protocol !== "https:" ||
    url.port ||
    url.username ||
    url.password ||
    url.href.length > 2048 ||
    !/^[a-z0-9.-]+\.[a-z]{2,}$/iu.test(url.hostname) ||
    /\.(?:localhost|internal|local)$/iu.test(url.hostname) ||
    (metadata.statusCode !== undefined && metadata.statusCode !== 200) ||
    (typeof metadata.robots === "string" && /\b(?:noai|noindex|nosnippet|none)\b/iu.test(metadata.robots))
  ) {
    return
  }
  url.hash = ""
  for (const key of new Set(url.searchParams.keys())) {
    if (/^(?:utm_.+|gclid|fbclid)$/iu.test(key)) {
      url.searchParams.delete(key)
    }
  }
  const heading = item.title || metadata.title
  const title = typeof heading === "string" ? plain(heading).slice(0, 250) : ""
  const text = item.markdown
    .slice(0, 60000)
    .replaceAll(/^[ \t]*[-*]?\s*\[[^\]]{1,1500}\]\([^\n)]*\)\s*$/gmu, "")
    .replaceAll(/!\[[^\]\n]*\]\([^\n)]*\)/gu, "")
    .replaceAll(/\[([^\]\n]+)\]\([^\n)]*\)/gu, "$1")
    .split("\n")
    .map((line) => plain(line.replace(/^#+\s*/u, "")))
    .filter(Boolean)
  const excerpt = researchPassage(text, terms)
  if (!title || !excerpt) {
    return
  }
  return { url: url.href, title, excerpt }
}

async function searchWeb(key: string, query: string) {
  const response = await fetch("https://api.firecrawl.dev/v2/search", {
    method: "POST",
    headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
    redirect: "manual",
    signal: AbortSignal.timeout(35000),
    body: JSON.stringify({
      query,
      sources: ["web"],
      safe: true,
      limit: 4,
      timeout: 30000,
      scrapeOptions: { formats: ["markdown"], onlyMainContent: true }
    })
  })
  ensure(response.ok)
  const body: unknown = await response.json()
  ensure(isRecord(body) && body.success === true && isRecord(body.data) && Array.isArray(body.data.web))
  const terms = tokens(query)
  return body.data.web.slice(0, 4).map((row: unknown) => result(row, terms))
}

function allowance(ctx: Context) {
  const day = new Date().toISOString().slice(0, 10)
  const prior = ctx.row.manifest.researchBudget
  return { day, calls: prior?.day === day ? prior.calls : 0 }
}

export async function research(
  ctx: Context,
  input: unknown,
  checkpoint: () => Promise<void> = () => commit(ctx),
  excluded: ReadonlySet<string> = new Set()
): Promise<Pick<WorkspaceResponse, "results" | "researchWarning">> {
  const key = ctx.env.FIRECRAWL_API_KEY
  ensure(key, "denied")
  ensure(Array.isArray(input) && input.length >= 1 && input.length <= 2)
  const queries = [...new Set(input.map((q: unknown) => str(q, 200, true).trim()))]
  const budget = allowance(ctx)
  budget.calls += queries.length
  ensure(budget.calls <= 10, "researchLimit")
  ctx.row.manifest.researchBudget = budget
  await checkpoint()
  const pages = await Promise.allSettled(queries.map((query) => searchWeb(key, query)))
  const sets = pages.flatMap((page) => (page.status === "fulfilled" ? [page.value] : []))
  const results: Evidence[] = []
  const seen = new Set(excluded)
  // An authority can have a different page for each question. Enforce publisher
  // diversity within a question and deduplicate exact pages across the whole run.
  const questions = sets.map((items) => ({ items, domains: new Set<string>() }))
  // Interleave search ranks so a second question can contribute even when the first fills every slot.
  for (let index = 0; index < 4; index++) {
    for (const { items, domains } of questions) {
      const item = items[index]
      if (!item || seen.has(item.url)) {
        continue
      }
      const domain = new URL(item.url).hostname.replace(/^www\./u, "")
      if (domains.has(domain)) {
        continue
      }
      domains.add(domain)
      seen.add(item.url)
      const signature = await signHex(ctx.env.SHOPIFY_CLIENT_SECRET, payload(ctx, item))
      results.push(await evidence(item, signature))
    }
  }
  if (!sets.length) {
    return { results, researchWarning: "failed" }
  }
  return { results, researchWarning: sets.length < queries.length ? "partial" : undefined }
}

// Only public search text may leave the model pipeline. Drop contact details, URLs,
// control characters and identifiers even when the model ignores its instructions.
function publicQuestion(text: string) {
  return (
    text.length >= 8 &&
    text.length <= 200 &&
    !/[@:/\\#%<>{}=\p{Cc}\p{Cf}]|(?:\d[\s().-]*){7}|[\p{L}\d-]+\.[\p{L}]{2,}|\b[\w-]{32,}\b/iu.test(text)
  )
}

export function canResearch(ctx: Context, job: Work, free: number, needed: number) {
  const { settings, budget } = ctx.row.manifest
  const today = allowance(ctx)
  const remaining = settings.dailyLimit - (budget.day === today.day ? budget.calls : 0)
  if (!job.settings?.autoResearch || job.settings.strategy?.writing.research === "existing") {
    return false
  }
  if (!free || !settings.autoResearch || !ctx.env.FIRECRAWL_API_KEY) {
    job.research ??= { questions: [], references: [], warning: "skipped" }
    return false
  }
  if (remaining < needed || today.calls >= 10) {
    job.research ??= { questions: [], references: [], warning: "limit" }
    return false
  }
  return true
}

export async function investigate(
  ctx: Context,
  job: Work,
  proposed: unknown,
  pins: Evidence[],
  checkpoint: () => Promise<void>
) {
  if (job.settings?.strategy?.writing.research === "existing") {
    return false
  }
  ensure(isStringList(proposed))
  const previous = job.research
  const questions = [
    ...new Set(
      proposed
        .map((value) => value.trim())
        .filter((q) => publicQuestion(q) && !previous?.questions.some((x) => x.toLowerCase() === q.toLowerCase()))
    )
  ].slice(0, Math.max(0, Math.min(2, 10 - allowance(ctx).calls)))
  if (!questions.length || !ctx.row.manifest.settings.autoResearch || !ctx.env.FIRECRAWL_API_KEY) {
    job.research ??= { questions: [], references: [], warning: allowance(ctx).calls >= 10 ? "limit" : "skipped" }
    return false
  }
  const earlier = await researchCandidates(ctx, job)
  const excluded = new Set([
    ...earlier.map((p) => p.url),
    ...pins.map((p) => p.url),
    ...(job.inspiration ?? []).map((source) => source.url)
  ])
  job.charged = Date.now()
  const { results: candidates = [], researchWarning } = await research(ctx, questions, checkpoint, excluded)
  if (candidates.length) {
    job.additionalFrom = earlier.length
    job.researchKey = (await put(ctx, [...earlier, ...candidates])).key
  }
  job.charged = undefined
  const warning = researchWarning ?? (candidates.length ? undefined : "empty")
  job.research = {
    questions: [...(previous?.questions ?? []), ...questions],
    references: previous?.references ?? [],
    warning: previous?.references.length && warning ? "partial" : warning
  }
  return !!candidates.length
}

export async function researchCandidates(ctx: Context, job: Work) {
  return job.researchKey ? read<Evidence[]>(ctx, job.researchKey) : []
}

export function selectReferences(job: Work, candidates: Evidence[], selections: unknown, free: number) {
  ensure(job.research && Array.isArray(selections))
  const references = job.research.references
  const limit = references.length + Math.min(job.additionalFrom ? 1 : 3, free)
  for (const selection of selections) {
    if (!isRecord(selection) || references.length >= limit) {
      continue
    }
    const item = candidates.find((_, i) => "W" + (i + 1) === selection.id)
    const { quote, use } = selection
    if (
      !item ||
      typeof quote !== "string" ||
      typeof use !== "string" ||
      !use.trim() ||
      use.length > 280 ||
      quote.trim().length < 5 ||
      quote.length > 160 ||
      !item.excerpt.includes(quote.trim()) ||
      references.some((r) => r.url === item.url)
    ) {
      continue
    }
    references.push({ url: item.url, title: item.title, use: use.trim() })
  }
  if (!references.length) {
    job.research.warning ??= "empty"
  }
}

export async function selectedReferences(ctx: Context, job: Work) {
  if (!job.research?.references.length) {
    return []
  }
  const candidates = await researchCandidates(ctx, job)
  return job.research.references.map((ref) => {
    const candidate = candidates.find(({ url }) => url === ref.url)
    ensure(candidate, "stale")
    return candidate
  })
}
