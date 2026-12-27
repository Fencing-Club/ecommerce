import { request, type AdminQuery } from "../../../shared/adminApi"
import { isRecord } from "../../../shared/valueGuards"
import { fields, type StoreNode } from "./sources"
import { ensure, type Source } from "./storage"

type Kind = keyof typeof fields
type Batch = { nodes: StoreNode[]; more: boolean }
type ExportStatus = { status: string; rootObjectCount: string; url: string | null; errorCode?: string }
const maxPage = 250
// Page and article bodies can be much larger than product descriptions.
const pageSize = { products: maxPage, pages: 100, articles: 100 }
const paginationLimit = 25000

function parseNode(raw: string): StoreNode {
  const row: unknown = JSON.parse(raw)
  ensure(isRecord(row) && typeof row.id === "string" && typeof row.title === "string", "invalidExport")
  const { id, title, body, onlineStoreUrl, handle, isPublished, publishedAt, blog } = row
  return {
    id,
    title,
    body: typeof body === "string" ? body : undefined,
    onlineStoreUrl: typeof onlineStoreUrl === "string" ? onlineStoreUrl : undefined,
    handle: typeof handle === "string" ? handle : undefined,
    isPublished: isPublished === true,
    publishedAt: typeof publishedAt === "string" ? publishedAt : undefined,
    blog: isRecord(blog) && typeof blog.handle === "string" ? { handle: blog.handle } : undefined
  }
}

/** Checkpoint a byte offset only at a complete JSONL line, including for multibyte UTF-8.
 * Never store, log, or pass a signed download URL or Shopify token to a queue. */
export async function exportBatch(url: string, offset: number, limit: number) {
  const address = new URL(url)
  ensure(address.protocol === "https:" && !address.username && !address.password, "invalidExport")
  const response = await fetch(address.href, {
    redirect: "manual",
    headers: { Range: "bytes=" + offset + "-", "Accept-Encoding": "identity" },
    signal: AbortSignal.timeout(45000)
  })
  if (response.status === 403 || response.status === 404) {
    throw new Error("Expired export")
  }
  if (!response.ok || !response.body) {
    throw new Error("Export unavailable")
  }
  ensure(
    response.status === 206
      ? response.headers.get("content-range")?.startsWith("bytes " + offset + "-")
      : response.status === 200 && !offset,
    "invalidRange"
  )
  const reader = response.body.getReader()
  const decoder = new TextDecoder("utf-8", { fatal: true })
  const nodes: StoreNode[] = []
  let line = "",
    bytes = 0,
    next = offset
  try {
    for (;;) {
      const part = await reader.read()
      if (part.done) {
        line += decoder.decode()
        if (line.trim()) {
          nodes.push(parseNode(line))
        }
        return { nodes, offset: next + bytes, eof: true }
      }
      let start = 0
      while (start < part.value.byteLength) {
        const nl = part.value.indexOf(10, start)
        const chunk = part.value.subarray(start, nl < 0 ? undefined : nl)
        bytes += chunk.length
        ensure(bytes <= 8_000_000, "invalidExport")
        line += decoder.decode(chunk, { stream: nl < 0 })
        if (nl < 0) {
          break
        }
        if (line.trim()) {
          nodes.push(parseNode(line))
        }
        line = ""
        next += bytes + 1
        bytes = 0
        if (nodes.length >= limit || next - offset >= 4_000_000) {
          return { nodes, offset: next, eof: false }
        }
        start = nl + 1
      }
    }
  } finally {
    await reader.cancel()
  }
}

async function poll(query: AdminQuery, s: Source): Promise<Batch | undefined> {
  const { transfer: t, progress: p } = s
  ensure(t?.bulk && p)
  const { bulkOperation: op } = await request<{ bulkOperation: ExportStatus | null }>(
    query,
    "query WriterExportStatus($id:ID!){bulkOperation(id:$id){status rootObjectCount url errorCode}}",
    { id: t.bulk }
  )
  if (!op || !["CREATED", "RUNNING", "COMPLETED"].includes(op.status)) {
    if (op?.errorCode === "ACCESS_DENIED") {
      ensure(false, "denied")
    }
    throw new Error("Expired export")
  }
  if (op.status !== "COMPLETED") {
    return
  }
  const total = Number(op.rootObjectCount)
  ensure(Number.isSafeInteger(total) && total >= 0 && total >= p.processed, "invalidExport")
  p.total = total
  if (!total) {
    return { nodes: [], more: false }
  }
  if (!op.url) {
    throw new Error("Expired export")
  }
  const batch = await exportBatch(op.url, t.offset, s.archive ? 40 : 400)
  const end = p.processed + batch.nodes.length
  ensure(end <= total && (!batch.eof || end === total) && batch.nodes.length, "invalidExport")
  t.offset = batch.offset
  return { nodes: batch.nodes, more: end < total }
}

async function launch(query: AdminQuery, kind: Kind, filter: string | null) {
  const args = filter ? "(query:" + JSON.stringify(filter) + ")" : ""
  const result = await request<{
    bulkOperationRunQuery: { bulkOperation: { id: string } | null; userErrors: { message: string }[] }
  }>(
    query,
    "mutation WriterExport($query:String!){bulkOperationRunQuery(query:$query){bulkOperation{id} userErrors{message}}}",
    { query: "{" + kind + args + "{edges{node{" + fields[kind] + "}}}}" }
  )
  const { bulkOperation, userErrors } = result.bulkOperationRunQuery
  if (!bulkOperation || userErrors.length) {
    throw new Error(userErrors[0]?.message ?? "Export unavailable")
  }
  return bulkOperation.id
}

/** Check just the next page boundary. A small tail is cheaper to finish by cursor,
 * and a large result can switch to one complete export before staging any rows. */
async function exportIfLarge(query: AdminQuery, kind: Kind, after: string, filter: string | null) {
  const { items } = await request<{ items: { pageInfo: { hasNextPage: boolean } } }>(
    query,
    `query WriterLookahead($after:String!,$filter:String){ items:${kind}(first:${maxPage},after:$after,query:$filter){pageInfo{hasNextPage}} }`,
    { after, filter }
  )
  if (!items.pageInfo.hasNextPage) {
    return
  }
  try {
    return await launch(query, kind, filter)
  } catch (error) {
    // Shopify can disable the app's bulk queries after inactivity. The first page
    // already succeeded, so keep it and continue with the same read permissions.
    if (!(error instanceof Error && /^Access denied for bulkOperationRunQuery field\b/iu.test(error.message))) {
      throw error
    }
  }
}

export async function storeBatch(query: AdminQuery, s: Source): Promise<Batch | undefined> {
  const { transfer: t, progress: p, kind } = s
  ensure(t && p && kind !== "feed")
  if (t.bulk) {
    return poll(query, s)
  }
  const filter = p.delta && s.watermark ? "updated_at:>='" + new Date(s.watermark - 60000).toISOString() + "'" : null
  const data = await request<{
    shop: { primaryDomain: { url: string } }
    items: { nodes: StoreNode[]; pageInfo: { hasNextPage: boolean; endCursor?: string } }
  }>(
    query,
    `query WriterScan($after:String,$filter:String){ shop { primaryDomain { url } } items:${kind}(first:${pageSize[kind]},after:$after,query:$filter){nodes{${fields[kind]}} pageInfo{hasNextPage endCursor}}}`,
    { after: t.cursor ?? null, filter }
  )
  t.base = data.shop.primaryDomain.url
  const { nodes, pageInfo } = data.items
  ensure(Array.isArray(nodes) && typeof pageInfo?.hasNextPage === "boolean", "invalidExport")
  // Shopify can truncate deep pagination. Never publish a partial replacement.
  ensure(p.processed + nodes.length < paginationLimit, "paginationLimit")
  if (pageInfo.hasNextPage) {
    ensure(pageInfo.endCursor && t.cursor !== pageInfo.endCursor, "cursor")
    if (!t.cursor) {
      t.bulk = await exportIfLarge(query, kind, pageInfo.endCursor, filter)
      if (t.bulk) {
        return
      }
    }
    t.cursor = pageInfo.endCursor
  } else {
    t.cursor = undefined
    p.total = p.processed + nodes.length
  }
  return { nodes, more: pageInfo.hasNextPage }
}
