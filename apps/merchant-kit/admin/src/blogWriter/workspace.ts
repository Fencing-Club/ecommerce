import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks"
import {
  activeJob,
  articleChecks,
  linkChecks,
  isPostFormat,
  type Grade,
  type DocBody,
  type Idea,
  type Workspace,
  type WorkspaceResponse
} from "../../../shared/blogWriter"
import type { AdminApi } from "../adminApi"
import { sendJson, workerJson, WorkerError } from "../workerApi"
import { blank } from "./draft"

export type Action = Record<string, unknown>
export type Client = (action?: Action) => Promise<WorkspaceResponse>
export const tabs = ["home", "articles", "schedule", "performance", "keywords", "competitors", "sources"] as const
export type Tab = (typeof tabs)[number] | "write" | "ideas" | "activity" | "publication"
export function destination(tab: Tab) {
  if (tab === "write" || tab === "ideas") {
    return "articles"
  }
  if (tab === "activity") {
    return "sources"
  }
  if (tab === "publication") {
    return "schedule"
  }
  return tab
}
export const emptyIdea: Idea = { title: "", question: "", brief: "", outline: "", pins: [], id: "", status: "proposed" }
export const emptyDoc: DocBody = {
  ...blank,
  excerpt: "",
  author: "",
  blog: "",
  tags: "",
  handle: "",
  note: "",
  pins: []
}
export function useWorkspace(api: AdminApi, fixture?: Client) {
  const [space, setSpace] = useState<Workspace>()
  const [problem, setProblem] = useState("")
  const [busy, setBusy] = useState(false)
  const [view, navigate] = useState<Tab>()
  const tab = view ?? (space ? "home" : "write")
  const [calendarDate, focusDate] = useState<number>()
  const [publicationOrigin, setPublicationOrigin] = useState<"schedule" | "articles">("articles")
  const [publishing, selectPublication] = useState("")
  const [reportId, setReportId] = useState("")
  const [competitor, compareWith] = useState("")
  const [keyword, setKeyword] = useState("")
  const [brief, setBrief] = useState<string>()
  function setTab(target: Tab, date?: number) {
    focusDate(date)
    setReportId("")
    setKeyword("")
    compareWith("")
    setBrief(undefined)
    navigate(target)
  }
  const [publicationResult, setPublicationResult] = useState("")
  function beginPublication(id = "", result = "") {
    setPublicationResult(result)
    setPublicationOrigin(tab === "schedule" || !id ? "schedule" : "articles")
    selectPublication(id)
    navigate("publication")
  }
  function performance(id: string) {
    setReportId(id)
    navigate("performance")
  }
  function compare(domain: string, term = "") {
    setKeyword(term)
    compareWith(domain)
    navigate("keywords")
  }
  function startIdea(term = "") {
    setBrief(term)
    navigate("ideas")
  }
  const lockRef = useRef(false)
  const versionRef = useRef(0)
  const t = (key: string, args?: Record<string, string | number>) =>
    api.i18n.translate("blogWriter.workspace." + key, args)
  function client(action?: Action) {
    return fixture
      ? fixture(action)
      : workerJson<WorkspaceResponse>(api, "/api/blog-writer", action ? sendJson("POST", action) : undefined)
  }
  function accept(result: WorkspaceResponse) {
    if (result.workspace.version >= versionRef.current) {
      versionRef.current = result.workspace.version
      setSpace(result.workspace)
    }
  }
  async function call(action?: Action) {
    if (lockRef.current) {
      return
    }
    lockRef.current = true
    setBusy(true)
    setProblem("")
    try {
      const result = await client(action ? { ...action, version: versionRef.current } : undefined)
      accept(result)
      return result
    } catch (error) {
      const key = error instanceof WorkerError ? error.code : "unavailable"
      if (key === "changed" || action?.action === "handoff") {
        await client()
          .then(accept)
          .catch(() => undefined)
      }
      const message = t("error." + key)
      setProblem(message.startsWith("blogWriter.") ? t("error.unavailable") : message)
    } finally {
      lockRef.current = false
      setBusy(false)
    }
  }
  const working = space?.jobs.some(activeJob)
  const syncing = working && space?.sources.some((s) => s.progress)
  useEffect(() => {
    let current = true
    function refresh() {
      if (!lockRef.current) {
        void (fixture ? fixture() : workerJson<WorkspaceResponse>(api, "/api/blog-writer"))
          .then((r) => {
            if (current && !lockRef.current) {
              accept(r)
            }
          })
          .catch((error: unknown) => {
            if (current && error instanceof WorkerError && error.status === 403) {
              setProblem(api.i18n.translate("blogWriter.workspace.error.denied"))
            }
          })
      }
    }
    if (!space) {
      refresh()
    }
    const timer = working ? setInterval(refresh, syncing ? 3000 : 12000) : undefined
    return () => {
      current = false
      clearInterval(timer)
    }
  }, [api, working, syncing, fixture, space])
  const currentCallRef = useRef(call)
  useLayoutEffect(() => {
    currentCallRef.current = call
  })
  const syncingRef = useRef(false)
  useEffect(() => {
    if (!space?.storeSetupNeeded) {
      syncingRef.current = false
      return
    }
    if (!busy && !syncingRef.current) {
      syncingRef.current = true
      void currentCallRef.current({ action: "syncStore", automatic: true })
    }
  }, [busy, space?.storeSetupNeeded])
  const checked = useRef(new Map<string, number>())
  useEffect(() => {
    if (!space?.features.read || busy) {
      return
    }
    const sync = () => {
      const now = Date.now()
      const due = space.articles.find(
        (a) =>
          a.remote?.scheduledFor &&
          a.remote.scheduledFor <= now &&
          !a.pending &&
          (checked.current.get(a.id) ?? 0) < now - 60000
      )
      if (due && !lockRef.current) {
        checked.current.set(due.id, now)
        void currentCallRef.current({ action: "publicationStatus", id: due.id, base: due.history[0].id })
      }
    }
    if (!space.articles.some((a) => a.remote?.scheduledFor)) {
      return
    }
    const initial = setTimeout(sync, 50)
    const timer = setInterval(sync, 15000)
    window.addEventListener("focus", sync)
    return () => {
      clearInterval(timer)
      clearTimeout(initial)
      window.removeEventListener("focus", sync)
    }
  }, [space, busy])
  return {
    api,
    space,
    call,
    currentCallRef,
    problem,
    setProblem,
    busy,
    t,
    tab,
    setTab,
    calendarDate,
    beginPublication,
    publishing,
    publicationOrigin,
    publicationResult,
    performance,
    reportId,
    compare,
    competitor,
    keyword,
    brief,
    startIdea,
    setBrief
  }
}
export type Tools = ReturnType<typeof useWorkspace> & { space: Workspace }
export function needsContentAccess(space: Workspace) {
  return space.features.owner && space.shopifySync && (!space.features.read || !space.features.products)
}
export function when(timestamp: number | undefined, zone: string) {
  return timestamp
    ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short", timeZone: zone }).format(timestamp)
    : "—"
}
export function parseIdeas(csv: string, ideas: Idea[]) {
  const seen = new Set(ideas.map((i) => i.title.trim().toLowerCase()))
  const rows: Idea[] = []
  const invalid: number[] = []
  const lines = csv.trim().split(/\r?\n/u)
  if (lines.length > 51 || csv.length > 90000) {
    return { rows, invalid: [1] }
  }
  for (const [i, line] of lines.entries()) {
    if (i === 0 && /^title,question,brief$/iu.test(line)) {
      continue
    }
    const cells: string[] = []
    let field = ""
    let quoted = false
    for (let pos = 0; pos < line.length; pos++) {
      if (line[pos] === '"') {
        if (quoted && line[pos + 1] === '"') {
          field += '"'
          pos++
        } else {
          quoted = !quoted
        }
      } else if (line[pos] === "," && !quoted) {
        cells.push(field.trim())
        field = ""
      } else {
        field += line[pos]
      }
    }
    cells.push(field.trim())
    const [title, question = "", brief = "", type] = cells
    const format = type?.toLowerCase().replaceAll(" ", "-") || "any"
    const key = title.toLowerCase()
    if (
      quoted ||
      !title ||
      seen.has(key) ||
      title.length > 250 ||
      question.length > 500 ||
      brief.length > 2000 ||
      cells.length > 4 ||
      !isPostFormat(format) ||
      format === "custom" ||
      rows.length === 50
    ) {
      invalid.push(i + 1)
    } else {
      seen.add(key)
      rows.push({ ...emptyIdea, title, question, brief, format })
    }
  }
  return { rows, invalid }
}
/** Older grades keep their original five levels. Never stretch them to ten. */
export function scoreLabel(score: Omit<Grade, "comment">, t: Tools["t"]) {
  if ((!articleChecks.includes(score.name) && !linkChecks.includes(score.name)) || !Number.isInteger(score.value)) {
    return String(score.value)
  }
  const current = score.scale === "1-10"
  const value = current ? score.value : score.value + 1
  const max = current ? 10 : 5
  return value >= 1 && value <= max ? t("outOf", { value, max }) : String(score.value)
}
