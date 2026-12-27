// The live theme's JSON-LD scripts, read from its files with the Admin API, which a check matches the page's own scripts
// to. See docs/structured-data-issues.md#theme-files.
import type { AdminQuery } from "../../shared/adminApi"
import { liveThemeFiles } from "../../shared/themeFiles"
import { type LiquidScript, liquidScripts, sectionTypes, themeScriptFiles } from "../../shared/themeScripts"

/** A theme's JSON-LD scripts, and the section types each section key has in its JSON templates and groups. */
export type ThemeScripts = { scripts: LiquidScript[]; sections: Map<string, Set<string>> }

/** A partial list cannot establish a unique match. The storefront can lag behind a publish. */
export async function themeScripts(admin: AdminQuery, themeId: string): Promise<ThemeScripts | undefined> {
  const published = await liveThemeFiles(admin, themeScriptFiles).catch(() => undefined)
  if (!published || published.id !== "gid://shopify/OnlineStoreTheme/" + themeId) {
    return undefined
  }
  return { scripts: published.files.flatMap(liquidScripts), sections: sectionTypes(published.files) }
}
