import { activeThemeChildren, merchantKitBlock, parseThemeJson, type ThemeFile } from "../../../shared/themeFiles"
// What the live theme shows of the trust signals, read from its files: for each place, whether its own code or the
// app's block shows it, or that the theme can't hold app blocks at all. See docs/trust-signals-page.md#where-signals-show.
import { isRecord } from "../../../shared/valueGuards"

/** The places a theme shows. The Thank you page is checkout's, which no API reports. */
export const themePlaces = ["product", "collection", "cart", "home"] as const
export type ThemePlace = (typeof themePlaces)[number]
export const isThemePlace = (place: string): place is ThemePlace => themePlaces.some((each) => each === place)

export type PlaceStatus =
  /** The theme's own code reads the list for the place directly. */
  | { kind: "theme" }
  /** Every template for the place has a block, or a section group shows it on every page. */
  | { kind: "added" }
  /** No template for the place has one. `template` is the one Add block opens, such as `product`. */
  | { kind: "missing"; template: string }
  /** Some templates have one. `missing` names the others as the theme editor does, such as `sale`, default first. */
  | { kind: "partial"; templates: string[]; missing: string[] }

export type ThemeStatus =
  /** The theme has no JSON templates and no code of its own for the list, so it can't show it. */
  | { kind: "vintage"; themeName: string }
  | {
      kind: "places"
      themeName: string
      targets?: Record<string, string>
      products?: { name: string; template: string; state: "found" | "theme" | "unknown" | "missing" }[]
      places: Record<ThemePlace, PlaceStatus>
    }

/** The template types each place's templates have. The home page is `index`. */
const templateTypes: Record<ThemePlace, string> = {
  product: "product",
  collection: "collection",
  cart: "cart",
  home: "index"
}

const templateName = (filename: string) => filename.split("/")[1].split(".").slice(1, -1).join(".") || "default"

const liquid = (source: string) =>
  source
    .replace(/{%-?\s*(comment|raw|doc|schema|javascript|stylesheet)\b[\s\S]*?{%-?\s*end\1\s*-?%}/g, "")
    .replace(/{%-?\s*#[\s\S]*?%}/g, "")

/** Trace only the layouts and groups mounted by this template, then enabled sections and blocks. */
export function themeStatus(themeName: string, files: readonly ThemeFile[]): ThemeStatus {
  const templates = files.filter(({ filename }) => /^templates\/[^/]+\.json$/.test(filename))
  if (!templates.length) {
    return { kind: "vintage", themeName }
  }
  const contents = new Map(files.map((file) => [file.filename, file.content]))
  const sources = new Map(
    files
      .filter((file) => file.filename.endsWith(".liquid"))
      .map(({ filename, content }) => [
        filename,
        liquid(content).replace(/<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, "")
      ])
  )
  const code = (path: string) => sources.get(path) ?? ""
  const targets: Record<string, string> = {}
  const dynamicSlot = (path: string) =>
    (path === "sections/apps.liquid" && !contents.has(path)) ||
    /(?:{%-?\s*|\n\s*)(?:content_for\s+['"]blocks['"]|render\s+block\b)/.test(code(path))
  const schemaFor = (path: string) =>
    parseThemeJson(contents.get(path)?.match(/{%-?\s*schema\s*-?%}([\s\S]*?){%-?\s*endschema\s*-?%}/)?.[1] ?? "")
  const supportsApp = (path: string) => {
    if (path === "sections/apps.liquid" && !contents.has(path)) {
      return true
    }
    const schema = schemaFor(path)
    return (
      dynamicSlot(path) &&
      isRecord(schema) &&
      Array.isArray(schema.blocks) &&
      schema.blocks.some((item: unknown) => isRecord(item) && item.type === "@app")
    )
  }
  const covered = templates.map(({ filename, content }) => {
    const type = filename.split("/")[1].split(".")[0]
    const place = themePlaces.find((key) => templateTypes[key] === type)
    const json = parseThemeJson(content)
    let readable = isRecord(json) && isRecord(json.sections)
    let native = false
    let added = false
    const seen = new Set<string>()
    const visitCode = (path: string, node?: Record<string, unknown>) => {
      const source = code(path)
      // Native renderers opt in on the list they own. File names and metafield-like tokens prove nothing.
      for (const marker of source.matchAll(/<[a-z][^>]*?\sdata-mk-trust-native\s*=\s*["']([^"']+)["']/gi)) {
        let value: unknown = marker[1]
        if (node && /^\{\{\s*(?:block|section)\.settings\.place\s*\}\}$/.test(marker[1])) {
          const schema = schemaFor(path)
          const setting: unknown =
            isRecord(schema) && Array.isArray(schema.settings)
              ? schema.settings.find((item: unknown) => isRecord(item) && item.id === "place")
              : undefined
          const saved = isRecord(node.settings) ? node.settings.place : undefined
          value = saved ?? (isRecord(setting) ? setting.default : undefined)
        }
        if (place && value === place) {
          native = true
        }
      }
      if (seen.has(path)) {
        return
      }
      seen.add(path)
      for (const match of source.matchAll(/(?:{%-?\s*|\n\s*)(?:render|include)\s+['"]([\w-]+)['"]/g)) {
        visitCode("snippets/" + match[1] + ".liquid")
      }
    }
    const visit = (node: Record<string, unknown>, path: string) => {
      visitCode(path, node)
      for (const { id, node: block, type: name } of activeThemeChildren(node, "blocks")) {
        if (block.static === true) {
          const mounted = [...code(path).matchAll(/content_for\s+['"]block['"]\s*,([^%}]*)/g)].some(
            ([, args]) =>
              args.match(/\bid:\s*["']([\w-]+)["']/)?.[1] === id &&
              args.match(/\btype:\s*["']([\w-]+)["']/)?.[1] === name
          )
          if (!mounted) {
            continue
          }
        } else if (!dynamicSlot(path)) {
          continue
        }
        const setting = isRecord(block.settings) ? block.settings.place : undefined
        if (merchantKitBlock(name, "trust-signals")) {
          if (place && (setting === undefined || setting === "page" || setting === place) && supportsApp(path)) {
            added = true
          }
        } else {
          visit(block, "blocks/" + name + ".liquid")
        }
      }
    }
    const sections = (file: unknown) => {
      if (!isRecord(file) || !isRecord(file.sections)) {
        readable = false
        return
      }
      try {
        for (const { id, node, type } of activeThemeChildren(file, "sections")) {
          const path = "sections/" + type + ".liquid"
          const key = filename.slice(10, -5)
          if (file === json && supportsApp(path) && /^[\w-]+$/.test(id)) {
            if (id === "main") {
              targets[key] = "mainSection"
            } else if (!targets[key]) {
              targets[key] = "sectionId:" + id
            }
          }
          visit(node, path)
        }
      } catch {
        readable = false
      }
    }
    if (place && isRecord(json)) {
      sections(json)
      if (json.layout !== false) {
        const layout = "layout/" + (typeof json.layout === "string" ? json.layout : "theme") + ".liquid"
        visitCode(layout)
        for (const group of code(layout).matchAll(/(?:{%-?\s*|\n\s*)sections\s+['"]([\w-]+)['"]/g)) {
          sections(parseThemeJson(contents.get("sections/" + group[1] + ".json") ?? ""))
        }
      }
    }
    return { filename, type, readable, native, added }
  })

  const statusFor = (place: ThemePlace): PlaceStatus => {
    const type = templateTypes[place]
    const ofType = covered
      .filter((template) => template.type === type)
      .sort((a, b) => a.filename.length - b.filename.length || a.filename.localeCompare(b.filename))
    const missing = ofType.filter(({ readable, native, added }) => readable && !native && !added)
    if (ofType.some((row) => !row.readable) && !missing.length) {
      return { kind: "partial", templates: [], missing: [] }
    }
    if (missing.length === 0 && ofType.length > 0) {
      return { kind: ofType.every((template) => template.native) ? "theme" : "added" }
    }
    if (
      missing.length === ofType.length &&
      (!missing.length || missing[0].filename === "templates/" + type + ".json")
    ) {
      return { kind: "missing", template: type }
    }
    return {
      kind: "partial",
      templates: missing.map(({ filename }) => filename.split("/")[1].replace(/\.json$/, "")),
      missing: missing.map(({ filename }) => templateName(filename))
    }
  }

  return {
    kind: "places",
    themeName,
    targets,
    products: covered
      .filter((row) => row.type === "product")
      .map((row) => {
        let state: "unknown" | "theme" | "found" | "missing" = "missing"
        if (!row.readable) {
          state = "unknown"
        } else if (row.native) {
          state = "theme"
        } else if (row.added) {
          state = "found"
        }
        return { template: row.filename.slice(10, -5), name: templateName(row.filename), state }
      }),
    places: {
      product: statusFor("product"),
      collection: statusFor("collection"),
      cart: statusFor("cart"),
      home: statusFor("home")
    }
  }
}

/** Whether shoppers can see any place at all through the theme. */
export const themeShowsAny = (status: ThemeStatus) =>
  status.kind === "places" &&
  themePlaces.some((place) => {
    const row = status.places[place]
    return row.kind === "added" || row.kind === "theme" || (row.kind === "partial" && row.missing.length > 0)
  })
