import { request, type AdminQuery } from "./adminApi"
import { isRecord } from "./valueGuards"

export type ThemeFile = { filename: string; content: string }
type ThemePage = {
  id: string
  name: string
  role: string
  processing: boolean
  processingFailed: boolean
  updatedAt: string
  files: {
    nodes: { filename: string; body: { content?: string } | null }[]
    pageInfo: { hasNextPage: boolean; endCursor: string | null }
  }
}

const themeQuery = `#graphql
  query ThemeFiles($filenames: [String!]!, $after: String) {
    themes(first: 1, roles: [MAIN]) {
      nodes {
        id name role processing processingFailed updatedAt
        files(filenames: $filenames, first: 50, after: $after) {
          nodes { filename body { ... on OnlineStoreThemeFileBodyText { content } } }
          pageInfo { hasNextPage endCursor }
        }
      }
    }
  }
`

/** Never combine different themes or revisions. Callers can bind a follow-up read to the first one. */
export async function liveThemeFiles(
  query: AdminQuery,
  filenames: string[],
  expected?: { id: string; updatedAt: string }
) {
  const files: ThemeFile[] = []
  const seen = new Set<string>()
  let after: string | null = null
  let revision = expected
  for (;;) {
    const result: { themes: { nodes: ThemePage[] } } = await request(query, themeQuery, { filenames, after })
    const theme: ThemePage | undefined = result.themes.nodes.at(0)
    if (
      !theme?.id ||
      !theme.updatedAt ||
      theme.role !== "MAIN" ||
      theme.processing !== false ||
      theme.processingFailed !== false ||
      (revision && (theme.id !== revision.id || theme.updatedAt !== revision.updatedAt))
    ) {
      throw new Error("Published theme unavailable or changed")
    }
    revision = theme
    for (const { filename, body } of theme.files.nodes) {
      if (typeof body?.content !== "string") {
        throw new Error("Unreadable theme file")
      }
      files.push({ filename, content: body.content })
    }
    const page = theme.files.pageInfo
    if (page.hasNextPage === false) {
      return { id: theme.id, updatedAt: theme.updatedAt, name: theme.name, files }
    }
    after = page.endCursor
    if (!after || seen.has(after)) {
      throw new Error("Incomplete theme file list")
    }
    seen.add(after)
  }
}

/** Shopify JSON may include comments and trailing commas. Preserve quoted URLs and comment-like strings. */
export function parseThemeJson(content: string): unknown {
  try {
    const clean = content.replace(/"(?:[^"\\]|\\.)*"|\/\*[\s\S]*?\*\/|\/\/[^\r\n]*/g, (part) =>
      part.startsWith('"') ? part : " "
    )
    return JSON.parse(clean.replace(/"(?:[^"\\]|\\.)*"|,(?=\s*[}\]])/g, (part) => (part === "," ? "" : part)))
  } catch {
    return undefined
  }
}

/** Dynamic children follow the saved order. Static theme blocks do not appear in block_order. */
export function activeThemeChildren(parent: Record<string, unknown>, key: "sections" | "blocks") {
  const children = parent[key]
  if (children === undefined && key === "blocks") {
    return []
  }
  if (!isRecord(children)) {
    throw new Error("Invalid theme tree")
  }
  const order = parent[key === "sections" ? "order" : "block_order"]
  if (
    order !== undefined &&
    (!Array.isArray(order) || order.some((id) => typeof id !== "string" || !Object.hasOwn(children, id)))
  ) {
    throw new Error("Invalid theme order")
  }
  return Object.entries(children).flatMap(([id, node]) => {
    if (
      !isRecord(node) ||
      typeof node.type !== "string" ||
      (node.disabled !== undefined && typeof node.disabled !== "boolean")
    ) {
      throw new Error("Unreadable theme block")
    }
    if (node.disabled || (Array.isArray(order) && !order.includes(id) && !(key === "blocks" && node.static === true))) {
      return []
    }
    return [{ id, type: node.type, node }]
  })
}

export function activeThemeBlocks(parent: Record<string, unknown>): Record<string, unknown>[] {
  return activeThemeChildren(parent, "blocks").flatMap(({ node }) => [node, ...activeThemeBlocks(node)])
}

/** Only the public registration embedded by the Worker identifies this listing. */
export function listingHandle() {
  const handle =
    typeof document === "undefined" ? null : document.querySelector('meta[name="app-handle"]')?.getAttribute("content")
  return handle ?? "merchant-kit"
}

export function merchantKitBlock(type: unknown, handle: string, listing = listingHandle()) {
  if (typeof type !== "string") {
    return false
  }
  const prefix = "shopify://apps/" + listing + "/blocks/" + handle + "/"
  return type.startsWith(prefix) && /^[a-zA-Z0-9_-]+$/.test(type.slice(prefix.length))
}
