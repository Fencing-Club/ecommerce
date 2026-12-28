import { request, type AdminQuery } from "../../../shared/adminApi"
import {
  activeJob,
  storeKinds,
  instants,
  type BlogFeatures,
  type DocBody,
  type Idea,
  type WorkspaceResponse,
  type Workspace,
  type Job
} from "../../../shared/blogWriter"
import { isRecord } from "../../../shared/valueGuards"
import { database } from "../db"
import { blogWorkspaces } from "../db/schema"
import { adminQuery, type Env, signHex } from "../shopify"
import { exchangeStaffToken } from "../staffSession"
import { assessment } from "./answer"
import { inspectArchive } from "./archiveStore"
import { aiReady, type Instruction } from "./assistant"
import { documentInput, plain, str, web } from "./content"
import { topicKey } from "./coverage"
import { formatChoice } from "./formats"
import { checkPublication, handoff, importArticle } from "./handoff"
import { rankIdeas, type Scorecard } from "./ideaRanking"
import { domain, marketConfig, tracking, discoveryInput } from "./marketResearch"
import { approvedSeed, fetchPublic, locations, permittedPath, policy } from "./publication"
import { blogReport } from "./reports"
import { research } from "./research"
import { fetchFeed, permitted, search } from "./sources"
import {
  articleHead,
  commit,
  type Context,
  end,
  enqueue,
  ensure,
  initialSpace,
  shopifySyncEnabled,
  storeReady,
  inheritBrief,
  put,
  read,
  Rejected,
  revise,
  uid,
  workspace,
  type Source,
  type Work
} from "./storage"
import { queueStore, startStore } from "./storeSync"
import { freezeStrategy, resolveStrategy, writingStrategy } from "./strategy"
import { articleTimings } from "./timing"
import { updateCandidate } from "./updateIdeas"

type Staff = { actor: string; query: AdminQuery; features: BlogFeatures }
type Row = Record<string, unknown>
type Extra = Partial<Omit<WorkspaceResponse, "workspace">>
function integer(n: unknown, min: number, max: number) {
  ensure(typeof n === "number" && Number.isSafeInteger(n) && n >= min && n <= max)
  return n
}
function dueTime(value: unknown, zone: string) {
  ensure(
    isRecord(value) &&
      typeof value.local === "string" &&
      typeof value.at === "number" &&
      instants(value.local, zone).includes(value.at) &&
      value.at > Date.now(),
    "time"
  )
  return value.at
}
function view(ctx: Context, features: BlogFeatures): Workspace {
  const { settings, ideas, articles, jobs, sources } = ctx.row.manifest
  const timings = articleTimings(jobs)
  return {
    settings,
    shopifySync: shopifySyncEnabled(ctx.row.manifest),
    checkedAt: Date.now(),
    storeSetupNeeded:
      features.owner &&
      features.products &&
      features.read &&
      shopifySyncEnabled(ctx.row.manifest) &&
      !storeReady(ctx.row.manifest),
    competitors: tracking(ctx),
    keywords: ctx.row.manifest.keywords,
    ideas,
    articles,
    features,
    version: ctx.row.version,
    jobs: jobs.map(
      ({
        id,
        kind,
        target,
        title,
        due,
        created,
        state,
        attempts,
        finished,
        reason,
        revision,
        article,
        proposal,
        scores,
        scope,
        parent,
        link,
        cost,
        model,
        inspiration,
        recommendation,
        searchReview,
        library,
        editorial,
        draftStage,
        comparison,
        research: webResearch,
        stage
      }): Job => ({
        timing: kind === "draft" ? timings.get(id) : undefined,
        id,
        kind,
        target,
        title,
        due,
        created,
        state,
        attempts,
        finished,
        reason,
        revision,
        article,
        proposal,
        scores,
        scope,
        parent,
        link,
        cost,
        model,
        inspiration,
        recommendation,
        searchReview,
        library,
        editorial,
        draftStage,
        comparison,
        research: webResearch,
        stage
      })
    ),
    sources: sources.map(
      ({
        id,
        kind,
        url,
        archive,
        cadence,
        paused,
        limit,
        exclude,
        progress,
        unchanged,
        count,
        bytes,
        skipped,
        attempted,
        fetched,
        changed,
        completed,
        unavailable
      }) => ({
        id,
        kind,
        url,
        archive,
        cadence,
        paused,
        limit,
        exclude,
        progress,
        unchanged,
        count,
        bytes,
        skipped,
        attempted,
        fetched,
        changed,
        completed,
        unavailable
      })
    )
  }
}
function stop(job: Work) {
  ensure(activeJob(job) && job.kind !== "scores", "changed")
  end(job, "canceled")
}
function scheduleAI(ctx: Context, job: Work, features: BlogFeatures, idea?: Idea, override?: unknown) {
  const m = ctx.row.manifest
  ensure(aiReady(ctx) && m.settings.automation, "paused")
  job.storeSources = m.sources
    .filter((s) => s.kind !== "feed" && permitted(s, features.products, features.read))
    .map((s) => s.id)
  job.idea = idea
  freezeStrategy(job, m.settings, override)
  job.sources = idea?.pins.map((p) => p.source) ?? []
}
async function sources(ctx: Context, input: Row, staff: Staff): Promise<Extra> {
  ensure(staff.features.owner, "denied")
  const m = ctx.row.manifest
  const kind = input.kind
  if (input.action === "connect" || input.action === "preview") {
    ensure(kind === "feed" && staff.features.feeds, "denied")
    const url = web(input.url)
    const cadence = input.cadence === "daily" ? "daily" : "weekly"
    const source: Source = {
      kind,
      url,
      cadence,
      limit: !input.archive ? integer(input.limit, 1, 50) : 1000,
      exclude: str(input.exclude ?? "", 80),
      id: uid(),
      count: 0,
      bytes: 0,
      skipped: 0,
      paused: false
    }
    if (input.archive === true) {
      ensure(staff.features.archive, "disabled")
      const prefix = str(input.prefix ?? "", 240) || "/"
      ensure(/^\/(?!\/)[^\s\\?#]*$/u.test(prefix) && new URL(prefix, url).pathname === prefix, "invalid")
      const cleanup = input.cleanup === true
      ensure(!cleanup || (staff.features.ai && m.settings.automation), "paused")
      const seed = approvedSeed(ctx.env, url)
      source.owner = staff.actor
      source.archive = { prefix, cleanup }
      if (input.action === "preview") {
        const { rules, delay } = await policy(ctx.env, url)
        ensure(delay <= 15, "feed")
        if (delay) {
          await new Promise((resolve) => setTimeout(resolve, delay * 1000))
        }
        const { items } = locations((await fetchPublic(seed, seed, "map")).text, seed, prefix, source.exclude)
        const allowed = items.filter((item) => permittedPath(new URL(item.url), rules))
        ensure(allowed.length, "feed")
        return {
          feed: url,
          results: allowed.slice(0, 4).map((item) => ({
            kind,
            id: item.url,
            url: item.url,
            title: item.url,
            excerpt: item.modified ?? "",
            source: "",
            version: ""
          }))
        }
      }
      ensure(input.rights === true, "denied")
    } else {
      const { items } = await fetchFeed(ctx, url, source.limit, source.exclude)
      if (input.action === "preview") {
        return {
          feed: url,
          results: items.slice(0, 4).map((item) => ({
            kind,
            id: item.url,
            url: item.url,
            title: item.title,
            excerpt: item.text.slice(0, 200),
            source: "",
            version: ""
          }))
        }
      }
      ensure(input.rights === true, "denied")
    }
    ensure(
      m.settings.sync && m.sources.length < 64 && !m.sources.some((s) => s.kind === kind && s.url === url),
      "duplicate"
    )
    m.sources.push(source)
    enqueue(m, "refresh", source.id, url || kind, staff.actor)
    return {}
  }
  const s = m.sources.find((item) => item.id === input.id)
  ensure(s)
  if (input.action === "inspect") {
    ensure(s.archive && s.owner, "denied")
    return {
      inspection: await inspectArchive(
        ctx,
        s,
        str(input.after ?? "", 64),
        str(input.filter ?? "", 18),
        str(input.sample ?? "", 64)
      )
    }
  }
  ensure(s.kind === "feed", "denied")
  const current = m.jobs.filter((j) => j.target === s.id && activeJob(j))
  if (input.action === "refresh") {
    ensure(!current.length && !s.paused && m.settings.sync, "paused")
    enqueue(m, "refresh", s.id, s.url || s.kind, staff.actor)
  } else {
    for (const job of current) {
      stop(job)
    }
    if (input.action === "pause") {
      s.paused = !s.paused
    } else {
      ensure(input.action === "disconnect")
      m.sources = m.sources.filter((item) => item !== s)
      m.purge.push(s.id)
      for (const idea of m.ideas) {
        idea.pins = idea.pins.filter((pin) => pin.source !== s.id)
        idea.linkUses = idea.linkUses?.filter((link) => link.source !== s.id)
      }
      for (const job of m.jobs) {
        if (job.sources?.includes(s.id)) {
          if (activeJob(job)) {
            end(job, "canceled", "stale")
          }
          job.inspiration = undefined
          job.recommendation = undefined
          job.library = undefined
          job.comparison = undefined
          job.searchReview = undefined
          job.searchDemand = undefined
          job.storePlanKey = undefined
          job.searchKey = undefined
          job.destinationsKey = undefined
          job.productEditsKey = undefined
          job.libraryKey = undefined
          job.editorial = undefined
          job.research = undefined
          job.researchKey = undefined
          job.idea = undefined
          job.input = undefined
          job.intermediate = undefined
          job.result = undefined
          job.snapshots = undefined
        }
      }
    }
  }
  return {}
}
async function command(ctx: Context, input: Row, staff: Staff): Promise<Extra> {
  const m = ctx.row.manifest
  const { query, features: f, actor } = staff
  const action = str(input.action, 50, true)
  const pins = (values: unknown, live = false) =>
    search(ctx, "", f.products, f.read, values ?? [], live ? query : undefined)
  switch (action) {
    case "syncStore": {
      ensure(f.owner && input.kind === undefined && input.id === undefined, "denied")
      const automatic = input.automatic === true
      if (input.enabled !== undefined) {
        ensure(!automatic && typeof input.enabled === "boolean")
        m.shopifySync = input.enabled
        if (!m.shopifySync) {
          for (const s of m.sources) {
            if (s.kind !== "feed") {
              s.transfer = undefined
              s.progress = undefined
            }
          }
          for (const job of m.jobs) {
            if (
              job.kind === "refresh" &&
              activeJob(job) &&
              m.sources.some((s) => s.id === job.target && s.kind !== "feed")
            ) {
              stop(job)
            }
          }
          return {}
        }
      }
      ensure(shopifySyncEnabled(m), "paused")
      ensure(f.products && f.read, "denied")
      if (automatic && storeReady(m)) {
        return {}
      }
      const missing = storeKinds.filter((kind) => !m.sources.some((s) => s.kind === kind))
      ensure(m.sources.length + missing.length <= 64, "capacity")
      for (const kind of storeKinds) {
        let source = m.sources.find((s) => s.kind === kind)
        if (!source) {
          source = {
            kind,
            id: uid(),
            url: "",
            cadence: "daily",
            limit: 0,
            exclude: "",
            count: 0,
            bytes: 0,
            skipped: 0,
            paused: false
          }
          if (kind === "articles" && f.archive) {
            source.owner = actor
            source.archive = { prefix: "/", cleanup: false }
          }
          m.sources.push(source)
        }
        source.paused = false
        source.cadence = "daily"
      }
      startStore(m, actor, Date.now())
      return {}
    }
    case "report": {
      ensure(f.read, "denied")
      return { report: await blogReport(ctx, query, input.kind === "performance", input.id, f.owner) }
    }
    case "track": {
      ensure(f.owner, "denied")
      const value = str(input.value, 120, true).trim().toLowerCase()
      const site = input.kind === "competitor"
      ensure(site || input.kind === "keyword")
      const list = site ? tracking(ctx) : (m.keywords ?? [])
      const item = site
        ? value
            .replace(/^https?:\/\//u, "")
            .replace(/^www\./u, "")
            .replace(/\/$/u, "")
        : value
      if (site) {
        const market = marketConfig(ctx)
        ensure(domain.test(item) && item !== ctx.row.shop && (!isRecord(market) || market.domain !== item))
      }
      ensure(item && (input.remove === true || !list.includes(item)), "duplicate")
      const next = input.remove === true ? list.filter((v) => v !== item) : [...list, item]
      ensure(next.length <= (site ? 7 : 100), "capacity")
      if (site) {
        m.competitors = next
      } else {
        m.keywords = next
      }
      return {}
    }
    case "settings": {
      ensure(f.owner && isRecord(input.settings), "denied")
      const v = input.settings
      const zone = str(v.zone, 80, true)
      ensure(Intl.supportedValuesOf("timeZone").includes(zone) || zone === "UTC", "time")
      const automation = v.automation === true
      ensure(!automation || f.ai, "paused")
      const autoResearch = automation && v.autoResearch === true
      ensure(!autoResearch || f.research, "denied")
      const model = (key: string) => {
        const name = v[key]
        if (!name) {
          return undefined
        }
        ensure(typeof name === "string" && f.models?.includes(name), "denied")
        return name
      }
      m.shopifySync = shopifySyncEnabled(m)
      m.settings = {
        strategy: resolveStrategy(v.strategy, m.settings.strategy),
        writer: model("writer"),
        editor: model("editor"),
        reviewer: model("reviewer"),
        zone,
        automation,
        autoResearch,
        sync: v.sync === true,
        voice: str(v.voice, 1500),
        style: str(v.style, 1000),
        author: str(v.author, 150),
        language: str(v.language, 60, true),
        blog: str(v.blog),
        dailyLimit: integer(v.dailyLimit, 1, 100)
      }
      for (const job of m.jobs) {
        if (
          activeJob(job) &&
          (job.kind === "refresh"
            ? !m.settings.sync && m.sources.some((s) => s.id === job.target && s.kind === "feed")
            : (!!job.settings || job.kind === "scores") && !automation)
        ) {
          end(job, "blocked", "paused")
        }
      }
      return {}
    }
    case "probe":
      ensure(f.owner, "denied")
      enqueue(m, "probe", "storage", "R2", actor)
      return {}
    case "inspect":
    case "preview":
    case "connect":
    case "pause":
    case "refresh":
    case "disconnect":
      return sources(ctx, input, staff)
    case "research":
      ensure(f.research, "denied")
      return research(ctx, input.queries)
    case "search":
      return {
        results: await search(
          ctx,
          str(input.term, 200),
          f.products,
          f.read,
          undefined,
          undefined,
          input.related === true
        )
      }
    case "idea":
    case "importIdeas": {
      const rows = action === "idea" ? [input.idea] : input.rows
      ensure(Array.isArray(rows) && rows.length > 0 && rows.length <= 50)
      for (const row of rows) {
        ensure(isRecord(row))
        const current = action === "idea" && row.id ? m.ideas.find((i) => i.id === row.id) : undefined
        ensure(!row.id || current, "changed")
        const title = str(row.title, 250, true).trim()
        ensure(!m.ideas.some((i) => i !== current && topicKey(i.title) === topicKey(title)), "duplicate")
        const status = row.status
        ensure(status === "proposed" || status === "approved" || status === "deferred" || status === "archived")
        if (current) {
          ensure(!m.jobs.some((j) => activeJob(j) && j.target === current.id), "scheduled")
        }
        const keywords = row.keywords ?? []
        ensure(Array.isArray(keywords) && keywords.length <= 8)
        const terms = [...new Set(keywords.map((k) => str(k, 120, true).trim().toLowerCase()))]
        const idea: Idea = {
          writing: writingStrategy(row.writing, current?.writing ?? m.settings.strategy?.writing),
          origin: current?.origin ?? (current?.pins.length ? "library" : "merchant"),
          reader: str(row.reader ?? "", 250).trim(),
          keywords: terms,
          ...formatChoice(row),
          id: current?.id ?? uid(),
          title,
          brief: str(row.brief, 2000),
          outline: str(row.outline, 4000),
          question: str(row.question, 500),
          status,
          pins: action === "idea" ? await pins(row.pins) : [],
          overlap: current?.title === title && current.question === row.question ? current.overlap : undefined
        }
        if (current) {
          if (
            current.title !== idea.title ||
            current.question !== idea.question ||
            current.brief !== idea.brief ||
            current.reader !== idea.reader ||
            JSON.stringify(current.keywords) !== JSON.stringify(terms) ||
            JSON.stringify(current.pins) !== JSON.stringify(idea.pins)
          ) {
            for (const job of m.jobs) {
              if (job.recommendation?.id === current.id) {
                job.recommendation = undefined
              }
            }
            current.linkUses = undefined
          }
          Object.assign(current, idea)
        } else {
          m.ideas.unshift(idea)
        }
        if (action === "idea" && input.next) {
          ensure(input.next === "outline" || input.next === "draft" || input.next === "manual")
          const saved = current ?? idea
          ensure(saved.status === "approved")
          const due = input.date ? dueTime(input.date, m.settings.zone) : Date.now()
          const job = enqueue(m, input.next, saved.id, saved.title, actor, due)
          if (input.next !== "manual") {
            scheduleAI(ctx, job, f, saved, input.strategy)
          }
        }
      }
      return {}
    }
    case "discover": {
      const strategy = resolveStrategy(input.strategy, m.settings.strategy)
      ensure(!m.jobs.some((j) => j.kind === "ideas" && !j.title && activeJob(j)), "scheduled")
      const archive =
        f.archive && m.sources.some((s) => s.kind === "feed" && s.archive && !s.unavailable && s.count > 0)
      // Only the owner can use Search Console. Persist the public keyword and article identity, never query history.
      const report =
        strategy.ideas.weights.searchOpportunity &&
        f.owner &&
        f.read &&
        (m.marketResearch?.key || m.articles.some((a) => a.remote?.published))
          ? await blogReport(ctx, query, false, undefined, true, true).catch(() => undefined)
          : undefined
      const target = report && updateCandidate(m, report)
      if (target) {
        const suggestion = enqueue(m, "ideas", uid(), target.term, actor)
        scheduleAI(ctx, suggestion, f, undefined, strategy)
        suggestion.update = target
      }
      if (!archive) {
        ensure(target, "noSuggestions")
        return {}
      }
      const job = enqueue(m, "ideas", uid(), "", actor)
      scheduleAI(ctx, job, f, undefined, strategy)
      await discoveryInput(ctx, job, report)
      return {}
    }
    case "ideas": {
      const title = str(input.title, 250, true)
      const idea: Idea = {
        ...formatChoice(input),
        title,
        question: str(input.question, 500),
        reader: str(input.reader ?? "", 250),
        brief: str(input.brief, 2000),
        id: uid(),
        status: "proposed",
        outline: "",
        pins: await pins(input.pins)
      }
      const job = enqueue(m, "ideas", idea.id, title, actor)
      scheduleAI(ctx, job, f, idea, input.strategy)
      job.input = (await put(ctx, { count: integer(input.count, 1, 10), instruction: "", passage: "" })).key
      return {}
    }
    case "plan": {
      ensure(Array.isArray(input.items) && input.items.length && input.items.length <= 10)
      for (const item of input.items) {
        ensure(isRecord(item))
        const idea = m.ideas.find((i) => i.id === item.id)
        const kind = item.kind
        ensure(
          idea &&
            idea.status === "approved" &&
            (kind === "draft" || kind === "manual" || kind === "reminder" || kind === "outline")
        )
        ensure(
          !m.jobs.some(
            (j) => j.target === idea.id && activeJob(j) && (j.kind === "reminder") === (kind === "reminder")
          ),
          "scheduled"
        )
        const due = item.date ? dueTime(item.date, m.settings.zone) : Date.now()
        const job = enqueue(m, kind, idea.id, idea.title, actor, due)
        if (kind === "outline" || kind === "draft") {
          scheduleAI(ctx, job, f, idea, item.strategy)
        }
      }
      return {}
    }
    case "cancel":
    case "reschedule":
    case "retry":
    case "replay": {
      const job = m.jobs.find((j) => j.id === input.id)
      ensure(job)
      if (action === "replay") {
        ensure(f.owner, "denied")
        const snapshots = []
        for (const key of new Set([
          job.input,
          job.answerKey,
          job.storePlanKey,
          job.searchKey,
          job.destinationsKey,
          job.productEditsKey,
          job.libraryKey,
          job.researchKey,
          job.result,
          ...(job.snapshots ?? [])
        ])) {
          if (key) {
            snapshots.push(await read(ctx, key))
          }
        }
        let ranking
        if (input.strategy !== undefined) {
          ensure(job.kind === "ideas" && job.result)
          const result = await read<{ assessment?: { rubric: number; cards: Scorecard[] } }>(ctx, job.result)
          ensure(result.assessment?.rubric === 1, "stale")
          ranking = rankIdeas(
            result.assessment.cards,
            resolveStrategy(input.strategy, job.settings?.strategy).ideas.weights
          )
        }
        return { replay: { job, timing: articleTimings(m.jobs).get(job.id), snapshots, ranking } }
      }
      if (job.kind === "refresh") {
        ensure(f.owner && m.sources.some((s) => s.id === job.target && s.kind === "feed"), "denied")
      }
      if (action === "cancel") {
        stop(job)
      } else if (action === "reschedule") {
        ensure(job.state === "waiting" && ["manual", "draft", "reminder"].includes(job.kind))
        job.due = dueTime(input.date, m.settings.zone)
      } else {
        ensure(
          ["failed", "missed", "blocked"].includes(job.state) && !job.charged && !(job.kind === "draft" && job.result),
          "uncertain"
        )
        ensure(
          !m.jobs.some((j) => activeJob(j) && j.target === job.target && j.kind === job.kind && job.kind !== "scores"),
          "scheduled"
        )
        if (job.kind === "refresh" || job.kind === "scores") {
          ensure(f.owner, "denied")
        }
        job.state = "waiting"
        if (job.kind === "refresh") {
          job.stage = undefined
        }
        job.attempts = 0
        job.finished = undefined
        job.reason = undefined
        job.due = Date.now()
      }
      return {}
    }
    case "evaluations": {
      ensure(f.owner, "denied")
      const after = integer(input.after, 0, m.jobs.length)
      const scores = m.jobs
        .filter((j) => j.kind === "scores")
        .toReversed()
        .slice(after, after + 8)
      const timings = articleTimings(m.jobs)
      const replay = []
      for (const job of scores) {
        const reviewedRevision =
          m.articles.find((a) => a.id === (job.article ?? job.target))?.history.find((h) => h.id === job.revision)
            ?.linkedFrom ?? job.revision
        const run = job.input ? await read(ctx, job.input) : undefined
        const feedback = job.result ? await read(ctx, job.result) : undefined
        replay.push({
          id: job.id,
          scope: job.scope,
          timing: timings.get(job.id),
          link: job.link,
          trace: job.trace,
          span: job.span,
          parent: job.parent,
          draftStage: job.draftStage,
          linkAudit:
            job.revision &&
            m.jobs.find((j) => j.kind === "review" && j.revision === reviewedRevision && j.scores?.length)?.scores,
          comparison:
            job.revision &&
            m.jobs.find((j) => j.kind === "review" && j.revision === reviewedRevision && j.comparison)?.comparison,
          library: m.jobs.find((task) => task.id === job.parent)?.library,
          editorial: m.jobs.find((task) => task.id === job.parent)?.editorial,
          research: m.jobs.find((task) => task.id === job.parent)?.research,
          article: job.article ?? job.target,
          revision: job.revision,
          state: job.state,
          assessment: assessment(job),
          answerReview: job.answerKey ? await read(ctx, job.answerKey) : undefined,
          rejectedCopy: job.rejectedCopy,
          assessed: job.scores,
          run,
          priorFeedback: await Promise.all((job.snapshots ?? []).map((key) => read(ctx, key))),
          feedback
        })
      }
      return { replay }
    }
    case "save": {
      ensure(isRecord(input.doc))
      const doc = documentInput(input.doc, await pins(input.doc.pins))
      const id = input.id ? str(input.id) : undefined
      const current = m.articles.find((a) => a.id === id)
      const head = current?.history[0]
      // An editor typing on the original draft takes precedence over automatic link edits.
      const base =
        head?.linkedFrom && head.linkedFrom === input.base && !head.approved && !current?.remote ? head.id : input.base
      return revise(ctx, doc, actor, id, base)
    }
    case "open":
    case "restore": {
      const article = m.articles.find((a) => a.id === input.id)
      const revision = article?.history.find((r) => r.id === input.revision)
      ensure(article && revision, "changed")
      const { doc } = await read<{ doc: DocBody }>(ctx, revision.id)
      if (action === "restore") {
        const ids = await revise(ctx, { ...doc, pins: await pins(doc.pins) }, actor, article.id, input.base)
        return { ...ids, document: doc }
      }
      return { articleId: article.id, revisionId: revision.id, document: doc }
    }
    case "import":
      ensure(f.read, "denied")
      return importArticle(ctx, query, str(input.gid), actor)
    case "assist": {
      const article = articleHead(m, str(input.id), input.base)
      const kind = input.kind
      ensure(kind === "review" || kind === "title" || kind === "passage" || kind === "polish")
      const rev = article.history[0]
      ensure(
        !article.pending &&
          !article.remote?.scheduledFor &&
          !m.jobs.some((j) => j.revision === rev.id && activeJob(j) && j.kind === kind),
        "scheduled"
      )
      const { doc } = await read<{ doc: DocBody }>(ctx, rev.id)
      const instruction: Instruction = {
        instruction: str(input.instruction, 1500),
        passage: str(input.passage, 5000),
        count: 1
      }
      if (kind === "passage") {
        ensure(instruction.passage.trim() && plain(doc.body).includes(instruction.passage), "anchor")
      }
      if (kind === "review") {
        rev.approved = undefined
      }
      const job = enqueue(m, kind, article.id, doc.title, actor)
      scheduleAI(ctx, job, f)
      inheritBrief(m, job, article.id)
      job.sources = doc.pins.map((p) => p.source)
      job.revision = rev.id
      job.input = (await put(ctx, instruction)).key
      return {}
    }
    case "proposal": {
      const job = m.jobs.find((j) => j.id === input.id)
      ensure(job?.proposal && job.proposal.accepted === undefined && job.result && job.state === "done")
      articleHead(m, job.target, job.revision)
      const { output } = await read<{ output: Record<string, unknown> }>(ctx, job.result)
      if (typeof input.accept === "boolean") {
        job.proposal.accepted = input.accept
      }
      return { comparison: job.kind === "polish" ? str(output.bodyHtml, 120000) : job.proposal.after }
    }
    case "links": {
      const article = articleHead(m, str(input.id), input.base)
      ensure(
        !article.pending &&
          Array.isArray(input.evaluations) &&
          input.evaluations.length > 0 &&
          input.evaluations.length <= (article.history[0].review?.length ?? 0)
      )
      const ids = new Set(input.evaluations)
      const targets =
        article.history[0].review?.flatMap((item) =>
          item.target && !item.decision && item.evaluation && ids.has(item.evaluation) ? [item.target] : []
        ) ?? []
      ensure(targets.length === input.evaluations.length, "changed")
      for (let offset = 0; offset < targets.length; offset += 8) {
        await pins(targets.slice(offset, offset + 8), true)
      }
      return {}
    }
    case "publicationStatus": {
      ensure(f.read, "denied")
      await checkPublication(ctx, articleHead(m, str(input.id), input.base), query)
      return {}
    }
    case "finding":
    case "approve":
    case "handoff": {
      const article = articleHead(m, str(input.id), input.base)
      const rev = article.history[0]
      if (action === "handoff") {
        const mode = str(input.mode)
        ensure(f.write && (mode === "draft" || mode === "reconcile" || f.publish), "denied")
        await handoff(
          ctx,
          article,
          query,
          mode,
          actor,
          input.gid ? str(input.gid) : undefined,
          mode === "schedule" ? dueTime(input.date, m.settings.zone) : undefined
        )
      } else if (article.remote?.scheduledFor || article.pending) {
        throw new Rejected("changed")
      } else if (action === "finding") {
        const item = rev.review?.[integer(input.index, 0, 100)]
        ensure(item && item.decision !== "inserted" && (input.decision === "dismiss" || input.decision === "resolved"))
        if (item.target && input.decision === "resolved") {
          await pins([item.target], true)
        }
        item.decision = input.decision
        rev.approved = undefined
      } else {
        ensure(
          !article.pending && !rev.review?.some((item) => !item.decision && ["question", "claim"].includes(item.type)),
          "review"
        )
        ensure(
          !m.jobs.some((j) => j.kind === "review" && j.revision === rev.id && activeJob(j)) &&
            !["failed", "blocked"].includes(
              m.jobs.find((j) => j.kind === "review" && j.revision === rev.id)?.state ?? ""
            ),
          "review"
        )
        const { doc } = await read<{ doc: DocBody }>(ctx, rev.id)
        await pins(doc.pins, true)
        rev.approved = actor
      }
      return {}
    }
    default:
      throw new Rejected("invalid")
  }
}
const json = (value: unknown, status = 200) =>
  Response.json(value, { status, headers: { "cache-control": "private, no-store" } })
/** Called only after requestShop verifies this exact signed ID token. */
export async function blogRoute(req: Request, env: Env, caller: { shop: string; idToken: string }) {
  try {
    const { shop, idToken } = caller
    const bucket = env.BLOG_CONTENT
    ensure(bucket && env.BLOG_SHOPS?.split(",").includes(shop), "disabled")
    const session = await exchangeStaffToken(env, caller)
    ensure(session.status === "ok" && session.user && session.scopes, "denied")
    const owner = session.user.owner
    const can = (...items: string[]) => items.some((item) => session.scopes?.has(item))
    const write = can("write_content", "write_online_store_pages")
    const products = can("read_products", "write_products")
    ensure(owner || (write && products), "denied")
    const claims: unknown = JSON.parse(atob(idToken.split(".")[1].replaceAll("-", "+").replaceAll("_", "/")))
    ensure(isRecord(claims) && typeof claims.sub === "string" && /^\d+$/u.test(claims.sub), "denied")
    const actor = (await signHex(env.SHOPIFY_CLIENT_SECRET, shop + "/" + claims.sub)).slice(0, 16)
    const query = adminQuery(shop, session.token)
    let row = await workspace(env, shop)
    if (!row) {
      ensure(owner, "denied")
      const result = await request<{ shop: { ianaTimezone: string } }>(
        query,
        "query WriterZone{ shop { ianaTimezone } }"
      )
      const created = initialSpace(shop, result.shop.ianaTimezone)
      await database(env).insert(blogWorkspaces).values(created).onConflictDoNothing()
      row = await workspace(env, shop)
    }
    ensure(row && !row.paused, "paused")
    const ctx = { env, row, bucket }
    const features: BlogFeatures = {
      research: Boolean(env.FIRECRAWL_API_KEY),
      owner,
      products,
      read: write || can("read_online_store_pages", "read_content"),
      models: env.BLOG_MODEL_OPTIONS?.split(",").filter((name) => /^[\w.-]+\/[\w.-]+$/u.test(name)),
      handoff: env.BLOG_WRITES === "draft" || env.BLOG_WRITES === "publish",
      write: write && (env.BLOG_WRITES === "draft" || env.BLOG_WRITES === "publish"),
      publish: write && env.BLOG_WRITES === "publish",
      archive: !!(env.BLOG_AI && env.BLOG_FETCH && env.BLOG_CLEAN && env.BLOG_EMBED),
      feeds: !!env.BLOG_FEEDS?.length,
      ai: aiReady(ctx)
    }
    let extra: Extra = {}
    if (req.method !== "GET") {
      ensure(req.method === "POST" && req.headers.get("content-type")?.startsWith("application/json"))
      ensure(Number(req.headers.get("content-length")) <= 6000000, "capacity")
      const input: unknown = await req.json()
      ensure(isRecord(input) && typeof input.action === "string")
      const readonly = ["report", "inspect", "search", "links", "open", "preview", "replay", "evaluations"].includes(
        input.action
      )
      // The article head is a more precise guard than the whole workspace during autosave.
      if (!readonly && !(input.action === "save" && input.id)) {
        ensure(
          typeof input.version === "number" &&
            Number.isSafeInteger(input.version) &&
            input.version <= row.version &&
            input.version >= (row.manifest.editorVersion ?? row.version),
          "changed"
        )
      }
      extra = await command(ctx, input, { actor, query, features })
      // Research reserves its search allowance before any paid request.
      if (!readonly && input.action !== "research") {
        const queue = env.BLOG_JOBS
        const batch =
          input.action === "syncStore" && queue?.sendBatch ? queueStore(row.manifest, row.installation, Date.now()) : []
        await commit(ctx)
        // The cron recovers the persisted lease if delivery to Queues is interrupted.
        if (batch.length) {
          await queue?.sendBatch?.(batch).catch(() => undefined)
        }
      }
    }
    return json({ workspace: view(ctx, features), ...extra })
  } catch (error) {
    if (error instanceof Rejected) {
      return json(
        { error: error.message },
        new Map([
          ["denied", 403],
          ["disabled", 404]
        ]).get(error.message) ?? 409
      )
    }
    return json({ error: "unavailable" }, 503)
  }
}
