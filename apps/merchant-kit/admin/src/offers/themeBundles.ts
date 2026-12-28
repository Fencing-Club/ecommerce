import { type AdminQuery, numericId } from "../../../shared/adminApi"
import type { Member } from "../../../shared/coverage"
import {
  activeThemeBlocks,
  activeThemeChildren,
  liveThemeFiles,
  merchantKitBlock,
  parseThemeJson,
  type ThemeFile
} from "../../../shared/themeFiles"
import { isRecord } from "../../../shared/valueGuards"

export type BundlePlacement = "app" | "native" | "missing" | "unsupported" | "unknown"
export type BundleTheme = {
  id: string
  name: string
  placements: Map<string, BundlePlacement>
  targets?: Map<string, string>
}

function productSections(file: ThemeFile) {
  const template = parseThemeJson(file.content)
  if (!isRecord(template)) {
    throw new Error("Invalid product template")
  }
  return activeThemeChildren(template, "sections")
}

/** Ignore examples, Liquid and HTML comments, and settings prose when checking for live markup. */
function markup(source: string) {
  return source.replace(
    /{%-?\s*(comment|doc|raw|javascript|stylesheet)\b[\s\S]*?{%-?\s*end\1\s*-?%}|<!--[\s\S]*?-->|{%-?\s*#[\s\S]*?%}|^\s*#.*$/gim,
    ""
  )
}
function renders(source: string) {
  return [...source.matchAll(/(?:{%-?\s*|^\s*)render\s+['"]([\w-]+)['"]/gm)].map(
    (match) => "snippets/" + match[1] + ".liquid"
  )
}
function activeSources(file: ThemeFile) {
  return productSections(file).flatMap(({ type, node }) => [
    "sections/" + type + ".liquid",
    ...activeThemeBlocks(node).flatMap((block) =>
      typeof block.type === "string" && /^[\w-]+$/.test(block.type) ? ["blocks/" + block.type + ".liquid"] : []
    )
  ])
}
function nativeMarkup(source: string) {
  return (
    /\bdata-mk-bundle-native\s*=\s*["']main["']/.test(source) &&
    source.includes("data-product") &&
    source.includes("storefront-bundles")
  )
}
function slot(source: string | undefined) {
  const schema = source?.match(/{%-?\s*schema\s*-?%}([\s\S]+?){%-?\s*endschema\s*-?%}/)?.[1]
  const settings = schema ? parseThemeJson(schema) : null
  if (!isRecord(settings)) {
    return undefined
  }
  return Array.isArray(settings.blocks) && settings.blocks.some((block) => isRecord(block) && block.type === "@app")
}

/** Only active JSON paths count. A renderer must opt in with real markup on that path. */
export function bundlePlacements(files: readonly ThemeFile[], targets = new Map<string, string>()) {
  const sources = new Map(files.map((file) => [file.filename, markup(file.content)]))
  const placements = new Map<string, BundlePlacement>()
  for (const file of files) {
    const key = /^templates\/(product(?:\.[^/]+)?)\.json$/.exec(file.filename)?.[1]
    if (!key) {
      continue
    }
    try {
      const sections = productSections(file)
      const blocks = sections.flatMap((section) => activeThemeBlocks(section.node))
      const native = activeSources(file).some((name) => {
        const body = sources.get(name) ?? ""
        return nativeMarkup(body) || renders(body).some((snippet) => nativeMarkup(sources.get(snippet) ?? ""))
      })
      if (native) {
        placements.set(key, "native")
      } else if (blocks.some((block) => merchantKitBlock(block.type, "bundle-offers"))) {
        placements.set(key, "app")
      } else {
        const slots = sections.map(({ id, type }) => ({
          id,
          accepts: slot(sources.get("sections/" + type + ".liquid"))
        }))
        const accepted = slots.filter((item) => item.accepts)
        const target = accepted.find((item) => item.id === "main") ?? accepted[0]
        if (target) {
          targets.set(key, target.id)
          placements.set(key, "missing")
        } else {
          placements.set(key, slots.length && slots.every((item) => item.accepts === false) ? "unsupported" : "unknown")
        }
      }
    } catch {
      placements.set(key, "unknown")
    }
  }
  return placements
}

export async function fetchBundleTheme(query: AdminQuery): Promise<BundleTheme> {
  const published = await liveThemeFiles(query, ["templates/product*.json"])
  const files = [...published.files]
  const read = async (names: string[]) => {
    const wanted = [...new Set(names)]
    for (let start = 0; start < wanted.length; start += 50) {
      const extra = await liveThemeFiles(query, wanted.slice(start, start + 50), published)
      files.push(...extra.files)
    }
  }
  await read(
    published.files.flatMap((file) => {
      try {
        return activeSources(file).filter((name) => /^(?:blocks|sections)\/[\w-]+\.liquid$/.test(name))
      } catch {
        return []
      }
    })
  )
  await read(files.flatMap((file) => (file.filename.endsWith(".liquid") ? renders(markup(file.content)) : [])))
  const targets = new Map<string, string>()
  const placements = bundlePlacements(files, targets)
  return { id: numericId(published.id), name: published.name, placements, targets }
}

export function bundleEditorUrl(theme: BundleTheme, template: string, appId: string, url?: string | null) {
  const params = new URLSearchParams({ template })
  if (url) {
    const preview = new URL(url)
    params.set("previewPath", preview.pathname + preview.search)
  }
  const state = theme.placements.get(template)
  if ((state === "missing" || state === "unsupported") && appId) {
    params.set("addAppBlockId", appId + "/bundle-offers")
    const section = theme.targets?.get(template)
    params.set("target", section ? "sectionId:" + section : "newAppsSection")
  }
  return "shopify://admin/themes/" + encodeURIComponent(theme.id) + "/editor?" + params.toString()
}

export function placementIssues(theme: BundleTheme, products: readonly Member[]) {
  const assigned = new Map<string, Member>()
  for (const product of products) {
    const key = product.template ?? "product"
    if (!assigned.get(key)?.url) {
      assigned.set(key, product)
    }
  }
  return [...assigned].flatMap(([template, product]) => {
    const state = theme.placements.get(template) ?? "unknown"
    return state === "app" || state === "native" ? [] : [{ template, state, product }]
  })
}
