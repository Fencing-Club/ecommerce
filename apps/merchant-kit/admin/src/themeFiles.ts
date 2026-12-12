// The live theme's files, which pages read to tell what the theme shows: its own code, the app's blocks in its
// templates and section groups, and its app embeds in its settings. See docs/trust-signals-page.md and
// docs/rewards-page.md.
import { type AdminQuery, request } from "../../shared/adminApi"

export type ThemeFile = { filename: string; content: string }

type ThemeFiles = {
  themes: {
    nodes: {
      name: string
      files: {
        nodes: { filename: string; body: { content?: string } }[]
        pageInfo: { hasNextPage: boolean; endCursor: string | null }
      }
    }[]
  }
}

const themeQuery = `#graphql
  query ThemeFiles($filenames: [String!]!, $after: String) {
    themes(first: 1, roles: [MAIN]) {
      nodes {
        name
        files(filenames: $filenames, first: 50, after: $after) {
          nodes {
            filename
            body { ... on OnlineStoreThemeFileBodyText { content } }
          }
          pageInfo { hasNextPage endCursor }
        }
      }
    }
  }
`

/** The live theme's name and every file matching the patterns, read a page at a time. */
export async function liveThemeFiles(
  query: AdminQuery,
  filenames: string[]
): Promise<{ name: string; files: ThemeFile[] }> {
  const files: ThemeFile[] = []
  let name = ""
  let after: string | null = null
  do {
    const result: ThemeFiles = await request<ThemeFiles>(query, themeQuery, { filenames, after })
    const theme: ThemeFiles["themes"]["nodes"][number] | undefined = result.themes.nodes[0]
    if (!theme) {
      break
    }
    name = theme.name
    files.push(...theme.files.nodes.map(({ filename, body }) => ({ filename, content: body.content ?? "" })))
    after = theme.files.pageInfo.hasNextPage ? theme.files.pageInfo.endCursor : null
  } while (after)
  return { name, files }
}

/** A theme's JSON file, or undefined when it isn't valid. Shopify writes a comment above the JSON of files it makes. */
export function parseThemeJson(content: string): unknown {
  try {
    return JSON.parse(content.replace(/^\s*\/\*[\s\S]*?\*\//, ""))
  } catch {
    return undefined
  }
}
