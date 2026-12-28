import { type AdminQuery, numericId, request } from "./adminApi"
import {
  activeThemeBlocks,
  activeThemeChildren,
  liveThemeFiles,
  merchantKitBlock,
  parseThemeJson,
  type ThemeFile
} from "./themeFiles"
import { isRecord } from "./valueGuards"

export type SignupProof = {
  themeId: string
  updatedAt: string
  variantId: string
  template: string
  country: string
  path: string
  stage: "visible" | "submitted"
}

export type Placement = {
  template: string
  target?: string
  installed: "app" | "native" | null
}
export type SignupTheme = {
  id: string
  updatedAt: string
  placements: Placement[]
  sample?: string
  template?: string
}

const withoutComments = (liquid: string) =>
  liquid.replace(/{%-?\s*(comment|doc|raw)\b[\s\S]*?{%-?\s*end\1\s*-?%}|{%-?\s*#[\s\S]*?%}|<!--[\s\S]*?-->/gi, "")

const rendersBlocks = (source: string) =>
  [...source.matchAll(/{%-?\s*([\s\S]*?)\s*-?%}/g)].some(([, tag]) =>
    tag.split(/\r?\n/).some((line) => /^\s*(?:content_for\s+['"]blocks['"]|render\s+block\b)/.test(line))
  )

function supportsApps(source: string) {
  const schema = parseThemeJson(/{%-?\s*schema\s*-?%}([\s\S]*?){%-?\s*endschema\s*-?%}/.exec(source)?.[1] ?? "")
  return (
    isRecord(schema) &&
    Array.isArray(schema.blocks) &&
    schema.blocks.some((b) => isRecord(b) && b.type === "@app") &&
    rendersBlocks(source)
  )
}

function sectionsOf(file: ThemeFile) {
  const template = parseThemeJson(file.content)
  if (!isRecord(template)) {
    throw new Error("Cannot read product template")
  }
  return activeThemeChildren(template, "sections")
}

export function productPlacements(templates: ThemeFile[], sections: ThemeFile[], listing?: string): Placement[] {
  const sources = new Map(sections.map((f) => [f.filename, withoutComments(f.content)]))
  return templates.map((file) => {
    const template = file.filename.slice("templates/".length, -5)
    let target: string | undefined
    let installed: Placement["installed"] = null
    const sections = sectionsOf(file)
    for (const { id, type, node } of sections) {
      const source = sources.get("sections/" + type + ".liquid")
      const blocks = activeThemeBlocks(node)
      // Shopify supplies the apps wrapper when the theme has no custom apps.liquid.
      const supported = (type === "apps" && source === undefined) || (!!source && supportsApps(source))
      if (id === "main" && supported) {
        target = "mainSection"
      }
      if (!target && supported && /^[\w-]+$/.test(id)) {
        target = "sectionId:" + id
      }
      // A native renderer names its opt-in setting and the block it needs. Only this placement owns the form.
      const native = source?.match(/data-mk-restock-native-section\s*=\s*["']([\w-]+):([\w-]+)["']/)
      if (
        native &&
        isRecord(node.settings) &&
        node.settings[native[1]] === true &&
        blocks.some((b) => b.type === native[2]) &&
        source &&
        rendersBlocks(source)
      ) {
        installed = "native"
      }
      if (
        installed !== "native" &&
        blocks.some((b) => merchantKitBlock(b.type, "back-in-stock", listing)) &&
        (supported || (!!source && rendersBlocks(source)))
      ) {
        installed = "app"
      }
    }
    // A valid product JSON template can also host Shopify's own top-level apps wrapper.
    if (
      !target &&
      sections.length &&
      (!sources.has("sections/apps.liquid") || supportsApps(sources.get("sections/apps.liquid") ?? ""))
    ) {
      target = "newAppsSection"
    }
    return { template, installed, target }
  })
}

type Candidate = {
  id: string
  inventoryPolicy: string
  sellableOnlineQuantity: number
  inventoryItem: { tracked: boolean }
  product: { status: string; publishedAt: string | null; templateSuffix: string | null }
}
const sampleQuery = `#graphql
  query RestockSetup {
    productVariants(first: 25, query:"product_status:ACTIVE inventory_quantity:<=0") {
      nodes { id inventoryPolicy sellableOnlineQuantity inventoryItem { tracked } product { status publishedAt templateSuffix } }
    }
  }
`

export const productTemplate = (suffix: string | null) => (suffix ? "product." + suffix : "product")

/** Read all product templates and only the live section sources that can render this feature. */
export async function signupTheme(query: AdminQuery, listing?: string): Promise<SignupTheme | null> {
  try {
    const [live, products] = await Promise.all([
      liveThemeFiles(query, ["templates/product*.json"]),
      request<{ productVariants: { nodes: Candidate[] } }>(query, sampleQuery)
    ])
    const templates = live.files.filter((f) => /^templates\/product(?:\.[\w-]+)?\.json$/.test(f.filename))
    if (!templates.length) {
      return { id: live.id, updatedAt: live.updatedAt, placements: [] }
    }
    const files = new Set<string>(["sections/apps.liquid"])
    for (const file of templates) {
      for (const { type } of sectionsOf(file)) {
        if (!/^[\w-]+$/.test(type)) {
          throw new Error("Invalid section type")
        }
        files.add("sections/" + type + ".liquid")
      }
    }
    const sources: ThemeFile[] = []
    const names = [...files]
    for (let i = 0; i < names.length; i += 50) {
      sources.push(...(await liveThemeFiles(query, names.slice(i, i + 50), live)).files)
    }
    if (
      templates.some((file) =>
        sectionsOf(file).some(
          ({ id, type, node }) =>
            type !== "apps" &&
            (id === "main" ||
              activeThemeBlocks(node).some((b) => merchantKitBlock(b.type, "back-in-stock", listing))) &&
            !sources.some((f) => f.filename === "sections/" + type + ".liquid" && f.content.trim())
        )
      )
    ) {
      return null
    }
    const placements = productPlacements(templates, sources, listing)
    const sample = products.productVariants.nodes.find(
      (v) =>
        v.product.status === "ACTIVE" &&
        v.product.publishedAt &&
        v.inventoryItem.tracked &&
        v.inventoryPolicy === "DENY" &&
        Number.isFinite(v.sellableOnlineQuantity) &&
        v.sellableOnlineQuantity <= 0
    )
    return {
      id: live.id,
      updatedAt: live.updatedAt,
      placements,
      sample: sample?.id,
      template: sample ? productTemplate(sample.product.templateSuffix) : undefined
    }
  } catch {
    return null
  }
}

export function placementFor(theme: SignupTheme | null, template = theme?.template ?? "product") {
  return theme?.placements.find((p) => p.template === template)
}

export function signupEditor(appId: string, placement?: Placement) {
  const url = "shopify://admin/themes/current/editor?template=" + encodeURIComponent(placement?.template ?? "product")
  return placement?.target && !placement.installed
    ? url + "&addAppBlockId=" + encodeURIComponent(appId) + "/back-in-stock&target=" + placement.target
    : url
}

export function productPreview(url: string, id: string) {
  const link = new URL(url)
  link.searchParams.delete("option_values")
  link.searchParams.set("variant", numericId(id))
  return link
}
