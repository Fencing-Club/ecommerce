// The live theme's JSON-LD scripts, read from its files with the Admin API, which a check matches the page's own scripts
// to. See docs/structured-data-issues.md#theme-files.
import { type AdminQuery, request } from "../../shared/adminApi"
import type { ThemeFile } from "../../shared/themeFiles"
import { type LiquidScript, liquidScripts, sectionTypes, themeScriptFiles } from "../../shared/themeScripts"

/** A theme's JSON-LD scripts, and the section types each section key has in its JSON templates and groups. */
export type ThemeScripts = { scripts: LiquidScript[]; sections: Map<string, Set<string>> }

type FilesPage = {
  theme: {
    files: {
      nodes: { filename: string; body: { content?: string } }[]
      pageInfo: { hasNextPage: boolean; endCursor: string | null }
    }
  } | null
}

const filesQuery = `#graphql
  query CheckThemeFiles($id: ID!, $filenames: [String!]!, $after: String) {
    theme(id: $id) {
      files(filenames: $filenames, first: 50, after: $after) {
        nodes {
          filename
          body { ... on OnlineStoreThemeFileBodyText { content } }
        }
        pageInfo { hasNextPage endCursor }
      }
    }
  }
`

/** A theme's JSON-LD scripts, by its ID as `Shopify.theme` gives it, read a page of files at a time. */
export async function themeScripts(admin: AdminQuery, themeId: string): Promise<ThemeScripts> {
  const files: ThemeFile[] = []
  let after: string | null = null
  do {
    const data: FilesPage = await request<FilesPage>(admin, filesQuery, {
      id: `gid://shopify/OnlineStoreTheme/${themeId}`,
      filenames: themeScriptFiles,
      after
    })
    const page: NonNullable<FilesPage["theme"]>["files"] | undefined = data.theme?.files
    if (!page) {
      break
    }
    for (const { filename, body } of page.nodes) {
      const content = body.content ?? ""
      // Only what matters is kept: Liquid that writes JSON-LD, and the JSON that names sections.
      if (filename.endsWith(".json") || content.includes("ld+json")) {
        files.push({ filename, content })
      }
    }
    after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null
  } while (after)
  return { scripts: files.flatMap(liquidScripts), sections: sectionTypes(files) }
}
