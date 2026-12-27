import { request, type AdminQuery } from "../../../shared/adminApi"
import { activeJob, type Article, type DocBody, type Remote } from "../../../shared/blogWriter"
import { clean, plain, web } from "./content"
import { search, storeItem, type StoreNode } from "./sources"
import { commit, type Context, digest, ensure, read, revise } from "./storage"

type Post = {
  id: string
  title: string
  body: string
  summary: string | null
  tags: string[]
  author: { name: string } | null
  blog: { id: string; handle: string }
  handle: string
  isPublished: boolean
  publishedAt: string | null
  updatedAt: string | null
}
const fields = "id title body summary tags author{name} blog{id handle} handle isPublished publishedAt updatedAt"
async function fetchPost(query: AdminQuery, gid: string) {
  ensure(/^gid:\/\/shopify\/Article\/\d+$/u.test(gid))
  const { article, shop } = await request<{ article: Post | null; shop: { primaryDomain: { url: string } } }>(
    query,
    "query WriterArticle($id:ID!){shop{primaryDomain{url}} article(id:$id){" + fields + "}}",
    { id: gid }
  )
  ensure(article && article.id === gid, "remote")
  const date = article.publishedAt ? Date.parse(article.publishedAt) : undefined
  ensure(typeof article.isPublished === "boolean" && (date === undefined || Number.isFinite(date)), "remote")
  const remote: Remote = {
    gid: article.id,
    hash: await digest(JSON.stringify(article)),
    handle: article.handle,
    blog: article.blog.id,
    published: article.isPublished,
    publishedAt: article.isPublished ? date : undefined,
    scheduledFor: !article.isPublished && date && date > Date.now() ? date : undefined,
    at: Date.now(),
    url: web(
      shop.primaryDomain.url +
        "/blogs/" +
        encodeURIComponent(article.blog.handle) +
        "/" +
        encodeURIComponent(article.handle)
    ),
    revision: ""
  }
  return { remote, article }
}
export async function importArticle(ctx: Context, query: AdminQuery, gid: string, actor: string) {
  ensure(!ctx.row.manifest.articles.some((a) => a.remote?.gid === gid || a.pending?.gid === gid), "duplicate")
  const { article, remote } = await fetchPost(query, gid)
  ensure(!remote.scheduledFor, "scheduledPost")
  const doc: DocBody = {
    title: article.title,
    body: clean(article.body).body,
    excerpt: plain(article.summary ?? ""),
    tags: article.tags.join(", "),
    blog: article.blog.id,
    author: article.author?.name ?? "",
    handle: article.handle,
    pins: [],
    references: [],
    note: ""
  }
  const ids = await revise(ctx, doc, actor, undefined, undefined, false, article)
  ctx.row.manifest.articles[0].remote = { ...remote, revision: ids.revisionId }
  return { ...ids, document: doc }
}
const create =
  "mutation WriterCreate($input:ArticleCreateInput!){result:articleCreate(article:$input){article{id} userErrors{message}}}"
const update =
  "mutation WriterUpdate($id:ID!,$input:ArticleUpdateInput!){result:articleUpdate(id:$id,article:$input){article{id} userErrors{message}}}"
function same(post: Post, doc: DocBody, published: boolean) {
  return (
    post.title === doc.title &&
    post.handle === doc.handle &&
    post.blog.id === doc.blog &&
    post.isPublished === published &&
    clean(post.body).body === clean(doc.body).body &&
    plain(post.summary ?? "") === doc.excerpt.trim().replace(/\s+/gu, " ") &&
    post.author?.name === doc.author &&
    post.tags.toSorted().join(",") ===
      doc.tags
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .toSorted()
        .join(",")
  )
}
async function confirm(query: AdminQuery, article: Article, doc: DocBody, gid: string) {
  const lock = article.pending
  ensure(lock && (!lock.gid || lock.gid === gid), "uncertain")
  const found = await fetchPost(query, gid)
  const { remote } = found
  if (lock.action === "schedule") {
    ensure(
      lock.scheduledFor &&
        (remote.scheduledFor === lock.scheduledFor ||
          (remote.published && remote.publishedAt === lock.scheduledFor && lock.scheduledFor <= Date.now())),
      "uncertain"
    )
    ensure(same(found.article, doc, remote.published), "uncertain")
  } else {
    ensure(
      !remote.scheduledFor &&
        (lock.action !== "cancelPublication" || !found.article.publishedAt) &&
        (lock.action === "unpublish"
          ? !remote.published && remote.gid === article.remote?.gid
          : same(found.article, doc, lock.action === "publish")),
      "uncertain"
    )
  }
  article.remote = { ...found.remote, revision: lock.revision }
  article.pending = undefined
}
/** A date passing never constitutes evidence of publication. */
export async function checkPublication(ctx: Context, article: Article, query: AdminQuery) {
  const prior = article.remote
  ensure(prior?.scheduledFor && !article.pending, "changed")
  const { doc } = await read<{ doc: DocBody }>(ctx, prior.revision)
  const found = await fetchPost(query, prior.gid)
  ensure(same(found.article, doc, found.remote.published), "remote")
  ensure(found.remote.published || found.remote.scheduledFor || !found.article.publishedAt, "uncertain")
  article.remote = { ...found.remote, revision: prior.revision }
}

// HTML can come from a file or source editing. Only publish widget IDs that this store still serves at that URL.
async function verifyReferences(query: AdminQuery, references: Map<string, string>) {
  const ids = [...references.keys()]
  for (let start = 0; start < ids.length; start += 50) {
    const batch = ids.slice(start, start + 50)
    const { shop, nodes } = await request<{ shop: { primaryDomain: { url: string } }; nodes: (StoreNode | null)[] }>(
      query,
      `query WriterLinkTargets($ids:[ID!]!){shop{primaryDomain{url}} nodes(ids:$ids){
        id
        ... on Product { title handle onlineStoreUrl publishedAt }
        ... on Page { title handle isPublished publishedAt }
        ... on Article { title handle isPublished publishedAt blog {handle} }
      }}`,
      { ids: batch }
    )
    for (const id of batch) {
      const node = nodes.find((n) => n?.id === id)
      let kind: "products" | "articles" | "pages" = "articles"
      if (id.startsWith("gid://shopify/Product/")) {
        kind = "products"
      } else if (id.startsWith("gid://shopify/Page/")) {
        kind = "pages"
      }
      ensure(node && storeItem(kind, shop.primaryDomain.url, node)?.url === references.get(id), "stale")
    }
  }
}

/** Online staff command only. Nothing in the cron or consumer has access to a caller's token. */
export async function handoff(
  ctx: Context,
  article: Article,
  query: AdminQuery,
  action: string,
  actor: string,
  match?: string,
  scheduledFor?: number
) {
  const head = article.history[0]
  const { doc } = await read<{ doc: DocBody }>(ctx, head.id)
  const remote = article.remote
  if (action === "reconcile") {
    ensure(
      match &&
        article.pending &&
        !ctx.row.manifest.articles.some((a) => a.id !== article.id && a.remote?.gid === match),
      "uncertain"
    )
    return confirm(query, article, doc, match)
  }
  ensure(!article.pending, "uncertain")
  const scheduling = action === "schedule"
  const canceling = action === "cancelPublication"
  const scheduled = remote?.scheduledFor
  ensure(!scheduled || scheduling || canceling, "scheduledPost")
  ensure(!scheduled || (scheduled > Date.now() && remote.revision === head.id), "changed")
  if (canceling) {
    ensure(scheduled, "visibility")
  } else if (scheduling || action === "draft") {
    ensure(!remote?.published, "visibility")
  } else {
    ensure(action === "publish" || (action === "unpublish" && remote?.published), "visibility")
  }
  if (!canceling) {
    ensure(
      head.approved &&
        !ctx.row.manifest.jobs.some((j) => j.kind === "review" && j.revision === head.id && activeJob(j)),
      "review"
    )
  }
  // Cancel even if a cited source was removed after scheduling. Never rewrite content to change a date.
  if (scheduled && remote) {
    const latest = await fetchPost(query, remote.gid)
    ensure(latest.remote.hash === remote.hash && latest.remote.scheduledFor === scheduled, "remote")
    return send({ isPublished: false, publishDate: canceling ? null : publicationDate() })
  }
  ensure(
    doc.author.trim() &&
      /^gid:\/\/shopify\/Blog\/\d+$/u.test(doc.blog) &&
      /^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(doc.handle) &&
      plain(doc.body),
    "metadata"
  )
  const { body, links, references } = clean(doc.body, true)
  ensure(!remote || remote.blog === doc.blog, "remote")
  await verifyReferences(query, references)
  await search(ctx, "", true, true, doc.pins, query)
  ensure(
    links.every(
      (link) =>
        !doc.pins.some((pin) => pin.url === link && pin.kind === "feed") || doc.references.some((r) => r.url === link)
    ),
    "stale"
  )
  if (remote) {
    const latest = await fetchPost(query, remote.gid)
    ensure(latest.remote.hash === remote.hash, "remote")
    if (action === "unpublish") {
      ensure(remote.revision === head.id, "changed")
    }
  }
  function publicationDate() {
    ensure(scheduledFor && scheduledFor > Date.now(), "time")
    return new Date(scheduledFor).toISOString()
  }
  const input =
    action === "unpublish"
      ? { isPublished: false }
      : {
          title: doc.title,
          body,
          blogId: doc.blog,
          handle: doc.handle,
          author: { name: doc.author },
          summary: doc.excerpt.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;"),
          tags: doc.tags
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean),
          isPublished: action === "publish",
          ...(scheduling ? { publishDate: publicationDate() } : {})
        }
  return send(input)
  async function send(payload: Record<string, unknown>) {
    article.pending = {
      revision: head.id,
      scheduledFor,
      blog: doc.blog,
      handle: doc.handle,
      action,
      actor,
      gid: remote?.gid
    }
    await commit(ctx)
    if ((scheduled && scheduled <= Date.now()) || (scheduledFor && scheduledFor <= Date.now())) {
      article.pending = undefined
      await commit(ctx)
      ensure(false, "time")
    }
    const { result } = await request<{ result: { article: { id: string } | null; userErrors: { message: string }[] } }>(
      query,
      remote ? update : create,
      remote ? { input: payload, id: remote.gid } : { input: payload }
    )
    if (result.userErrors.length && !result.article) {
      article.pending = undefined
      await commit(ctx)
      ensure(false, "shopify")
    }
    ensure(result.article?.id, "uncertain")
    if (!remote) {
      article.pending.gid = result.article.id
      await commit(ctx)
    }
    await confirm(query, article, doc, result.article.id)
  }
}
