import { findByText, findByRole, waitFor } from "@testing-library/dom"
import type { Workspace, DocBody } from "../../../shared/blogWriter"
import { fixture, namedButton } from "./BlogWriterPage.stories"
import { emptyDoc, emptyIdea } from "./workspace"

export default { title: "Merchant Kit/Blog writer/Publishing", excludeStories: ["publishingFixture"] }
export function publishingFixture(
  published = false,
  approved = false,
  sync?: "importing" | "counting" | "retrying" | "failed" | "preparing" | "ready" | "daily" | "access" | "empty"
) {
  const doc: DocBody = {
    ...emptyDoc,
    title: "Choosing a grinder for filter coffee",
    body: "<p>Start with the smallest batch you brew at home.</p>",
    handle: "coffee-grinder",
    blog: "gid://shopify/Blog/1",
    author: "Jamie"
  }
  const live = {
    gid: "gid://shopify/Article/1",
    blog: doc.blog,
    handle: doc.handle,
    hash: "hash",
    url: "https://example.test/blogs/journal/coffee-grinder",
    at: Date.now(),
    revision: "rev",
    published: false
  }
  const space: Workspace = {
    version: 1,
    shopifySync: true,
    features: {
      owner: true,
      read: true,
      products: true,
      feeds: true,
      ai: true,
      write: true,
      publish: true,
      handoff: true
    },
    settings: {
      voice: "",
      style: "",
      author: doc.author,
      blog: doc.blog,
      language: "English",
      zone: "America/Los_Angeles",
      automation: true,
      sync: true,
      dailyLimit: 20
    },
    jobs: [],
    sources: [],
    articles: [
      { id: "article", history: [{ id: "rev", title: doc.title, writer: "writer", at: Date.now(), bytes: 40 }] }
    ],
    ideas: [{ ...emptyIdea, id: "one", title: "Is a hand grinder practical for two people?" }],
    competitors: ["roaster.example"],
    keywords: ["filter coffee"]
  }
  if (published) {
    space.articles[0].history[0].approved = "writer"
    space.articles[0].remote = { ...live, published: true, publishedAt: Date.parse("2026-11-01T17:00Z") }
    space.ideas[0] = {
      ...emptyIdea,
      id: "one",
      title: "Does batch size change your grind?",
      brief: "The guide covers small batches. Explain when brewing more coffee calls for a coarser grind.",
      question: "How does batch size affect grind?",
      overlap: "Start with the smallest batch you brew at home.",
      origin: "search",
      keywords: ["filter coffee"],
      update: { articleId: "article", revision: "rev", term: "filter coffee" }
    }
  } else if (approved) {
    space.articles[0].history[0].approved = "writer"
  }
  const examples = [
    {
      title: "How to clean a burr grinder",
      handle: "clean-burr-grinder",
      impressions: 1240,
      clicks: 83,
      position: 4.9,
      visits: 91,
      products: 28,
      orders: 6,
      net: 282
    },
    {
      title: "Coffee ratios for a two-cup pour-over",
      handle: "coffee-ratios",
      impressions: 870,
      clicks: 51,
      position: 5.4,
      visits: 63,
      products: 14,
      orders: 4,
      net: 168
    },
    {
      title: "What changes when you switch to decaf?",
      handle: "switch-decaf",
      impressions: 362,
      clicks: 11,
      position: 11.2,
      visits: 15,
      products: 2,
      orders: 0,
      net: 0
    },
    {
      title: "Storing whole beans at home",
      handle: "storing-beans",
      impressions: 159,
      clicks: 7,
      position: 12.6,
      visits: 9,
      products: 1,
      orders: 1,
      net: 23
    }
  ].map((example) => ({ ...example, url: "https://example.test/blogs/journal/" + example.handle }))
  if (published) {
    for (const [index, example] of examples.entries()) {
      space.articles.push({
        id: example.handle,
        history: [{ ...space.articles[0].history[0], id: example.handle, title: example.title }],
        remote: {
          ...live,
          revision: example.handle,
          url: example.url,
          gid: "gid://shopify/Article/" + (index + 2),
          handle: example.handle,
          published: true
        }
      })
    }
    space.sources = (["products", "pages", "articles"] as const).map((kind, index) => ({
      kind,
      id: kind,
      cadence: "daily",
      count: [92, 12, 5][index],
      bytes: 13500,
      completed: Date.now() - 3000000,
      limit: 1000,
      paused: false,
      skipped: 0,
      url: "",
      exclude: ""
    }))
  }
  if (sync) {
    space.checkedAt = Date.now()
    space.features.read = sync !== "access"
    for (const [i, s] of space.sources.entries()) {
      s.count = sync === "empty" ? 0 : [10000, 48, 126][i]
      if (sync === "access" || sync === "ready" || sync === "empty") {
        continue
      }
      const delta = ["daily", "retrying", "failed"].includes(sync)
      if (!delta) {
        s.completed = undefined
      }
      const total = delta ? [50, 2, 8][i] : s.count
      const counting = sync === "counting"
      const finished = sync === "preparing" || (!counting && i > 0)
      const completeStage = sync === "preparing" ? "preparing" : "ready"
      const activeStage = counting ? "counting" : "importing"
      const imported = delta ? 32 : 6124
      const progress = counting ? 0 : imported
      const queued = sync === "failed" ? "failed" : "queued"
      s.progress = {
        stage: finished ? completeStage : activeStage,
        processed: finished ? total : progress,
        total: counting ? undefined : total,
        delta
      }
      space.jobs.push({
        kind: "refresh",
        id: "refresh" + i,
        title: s.kind,
        target: s.id,
        created: Date.now(),
        due: space.checkedAt + 120000,
        state: finished ? "done" : queued,
        attempts: counting && i > 0 ? 0 : 1,
        reason: sync === "retrying" && !finished ? "unavailable" : undefined
      })
    }
    for (const [index, domain] of [
      "brewguide.example",
      "coffeeroasters.example",
      "thegrind.example",
      "filtercoffee.example"
    ].entries()) {
      space.sources.push({
        id: domain,
        kind: "feed",
        url: "https://" + domain + "/journal/feed",
        cadence: "weekly",
        paused: false,
        limit: 50,
        exclude: "",
        skipped: 0,
        bytes: 32020,
        count: [148, 81, 58, 32][index],
        completed: Date.now() - 300000 * index
      })
    }
  }
  const traffic = { clicks: 18, impressions: 410, position: 7.8 }
  return fixture("ready", async (action) => {
    const article = space.articles[0]
    if (action?.action === "open") {
      return {
        workspace: structuredClone(space),
        document: { ...doc, title: space.articles.find((a) => a.id === action.id)?.history[0].title ?? doc.title },
        revisionId: String(action.revision),
        articleId: String(action.id)
      }
    }
    if (
      action?.action === "idea" &&
      action.idea &&
      typeof action.idea === "object" &&
      "title" in action.idea &&
      typeof action.idea.title === "string"
    ) {
      const row = action.idea
      const item = {
        ...emptyIdea,
        ...row,
        id: "id" in row && typeof row.id === "string" && row.id ? row.id : "new",
        title: action.idea.title
      }
      space.ideas = [item, ...space.ideas.filter((i) => i.id !== item.id)]
    }
    if (action?.action === "save") {
      article.history.unshift({ id: "edited", title: doc.title, writer: "writer", at: Date.now(), bytes: 44 })
      space.version++
      return { workspace: structuredClone(space), articleId: article.id, revisionId: "edited" }
    }
    if (action?.action === "handoff" && action.mode === "publish") {
      if (!article.history[0].approved || action.base !== article.history[0].id || action.date) {
        throw new Error("Expected the approved version without a date")
      }
      article.remote = { ...live, revision: article.history[0].id, published: true, publishedAt: Date.now() }
    }
    if (action?.action === "approve") {
      article.history[0].approved = "writer"
    }
    if (action?.action === "handoff" && action.mode === "schedule") {
      const date = action.date
      if (
        !article.history[0].approved ||
        !date ||
        typeof date !== "object" ||
        !("at" in date) ||
        typeof date.at !== "number"
      ) {
        throw new Error("Expected an approved version and time")
      }
      article.remote = { ...live, scheduledFor: date.at }
    }
    if (action?.mode === "cancelPublication") {
      article.remote = { ...live }
    }
    if (action?.action === "syncStore") {
      space.features.read = true
      space.jobs = space.jobs.filter((j) => j.kind !== "refresh")
      for (const source of space.sources) {
        source.progress = undefined
      }
      if (typeof action.enabled === "boolean") {
        space.shopifySync = action.enabled
      }
      if (space.shopifySync) {
        for (const source of space.sources) {
          if (source.kind !== "feed") {
            source.completed = Date.now()
          }
        }
      }
    }
    if (action?.action === "report") {
      return {
        workspace: structuredClone(space),
        report: {
          ...(published
            ? {
                currency: "USD",
                sales: [
                  { path: new URL(live.url).pathname, orders: 3, net: 140 },
                  ...examples.map((e) => ({ path: new URL(e.url).pathname, orders: e.orders, net: e.net }))
                ],
                visits: [
                  { path: new URL(live.url).pathname, source: "Organic search", visits: 20, products: 7 },
                  ...examples.map((e) => ({
                    path: new URL(e.url).pathname,
                    visits: e.visits,
                    products: e.products,
                    source: "Organic search"
                  }))
                ],
                search: [
                  { ...traffic, keys: [action.kind === "performance" ? live.url : "filter coffee"] },
                  ...examples.map((e) => ({
                    keys: [e.url],
                    clicks: e.clicks,
                    impressions: e.impressions,
                    position: e.position
                  }))
                ],
                queries: [
                  { ...traffic, keys: action.kind === "performance" ? ["filter coffee"] : ["filter coffee", live.url] }
                ]
              }
            : {}),
          market: "US",
          checked: Date.parse("2026-12-14T18:00:00Z"),
          start: "2026-11-17",
          end: "2026-12-14",
          terms: [
            {
              term: "filter coffee",
              volume: 120,
              rankings: [
                { domain: "", position: 8, title: "Our guide" },
                { domain: "roaster.example", position: 3, title: "Their guide" }
              ]
            }
          ]
        }
      }
    }
    if (action) {
      space.version++
    }
    return { workspace: structuredClone(space) }
  })
}
export const Schedule = {
  render: () => publishingFixture(),
  play: async ({ canvasElement: root }: { canvasElement: HTMLElement }) => {
    const click = async (label: string) => (await namedButton(root, label)).click()
    await click("Articles")
    await click("Open article")
    ;(await findByRole(root, "button", { name: "Preview and approve" })).click()
    await click("Approve this version")
    await namedButton(root, "Publish now")
    const choices = root.querySelector('s-choice-list[name="publicationTiming"]')
    if (!choices) {
      throw new Error("Missing publishing options")
    }
    Object.assign(choices, { values: ["schedule"] })
    choices.dispatchEvent(new Event("change", { bubbles: true }))
    await namedButton(root, "Schedule publication")
    const date = root.querySelector("s-date-field")
    const time = root.querySelector<HTMLInputElement>('input[type="time"]')
    if (!date || !time) {
      throw new Error("Missing publication controls")
    }
    Object.assign(date, { value: "2099-12-21" })
    date.dispatchEvent(new Event("change", { bubbles: true }))
    await waitFor(() => {
      if (date.getAttribute("value") !== "2099-12-21" && date.value !== "2099-12-21") {
        throw new Error("Date missing")
      }
    })
    time.value = "09:30"
    time.dispatchEvent(new Event("input", { bubbles: true }))
    await new Promise<void>((done) => queueMicrotask(done))
    await waitFor(async () => {
      const button = await namedButton(root, "Schedule publication")
      if (button.hasAttribute("disabled")) {
        throw new Error("Schedule not ready")
      }
    })
    await click("Schedule publication")
    await namedButton(root, "View calendar")
    await click("View calendar")
    await click("Manage schedule")
    await click("Cancel publication")
    await findByText(root, "Cancel publication?")
    await click("Cancel publication")
    await namedButton(root, "View calendar")
  }
}

export const Immediately = {
  render: () => publishingFixture(false, true),
  play: async ({ canvasElement: root }: { canvasElement: HTMLElement }) => {
    const click = async (label: string) => (await namedButton(root, label)).click()
    await click("Articles")
    await click("Publish…")
    await findByText(root, "Journal")
    await click("Publish now")
    await waitFor(() => {
      if (!root.querySelector('s-banner[heading="Published on Shopify"]')) {
        throw new Error("Publication was not confirmed")
      }
    })
  }
}
export const AfterEdit = {
  render: () => publishingFixture(false, true),
  play: async ({ canvasElement: root }: { canvasElement: HTMLElement }) => {
    const click = async (label: string) => (await namedButton(root, label)).click()
    await click("Articles")
    await click("Open article")
    await namedButton(root, "Publish now")
    const field = root.querySelector('s-text-field[label="Article title"]')
    if (!field) {
      throw new Error("Article title missing")
    }
    Object.assign(field, { value: "Revised grinder guide" })
    field.dispatchEvent(new Event("input", { bubbles: true }))
    await waitFor(() => {
      if (Array.from(root.querySelectorAll("s-button")).some((b) => b.textContent === "Publish now")) {
        throw new Error("Publishing an unapproved edit")
      }
    })
    await click("Save draft")
    await findByText(root, "Needs approval")
    await findByText(root, "Review revision 2")
  }
}
