// What the live theme shows of the trust signals, read from its files: for each place, whether its own code or the
// app's block shows it, or that the theme can't hold app blocks at all. See docs/trust-signals-page.md#where-signals-show.

/** The places a theme shows. The Thank you page is checkout's, which no API reports. */
export const themePlaces = ["product", "collection", "cart", "home", "announcement"] as const
export type ThemePlace = (typeof themePlaces)[number]
export const isThemePlace = (place: string): place is ThemePlace => themePlaces.some((each) => each === place)

export type ThemeFile = { filename: string; content: string }

export type PlaceStatus =
  /** The theme's own code reads the list for the place, as the Fencing Club theme does. */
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
  | { kind: "places"; themeName: string; places: Record<ThemePlace, PlaceStatus> }

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

/** The template types each place's templates have. The home page is `index`. */
const templateTypes: Record<Exclude<ThemePlace, "announcement">, string> = {
  product: "product",
  collection: "collection",
  cart: "cart",
  home: "index"
}

/** Where a Trust signals block's This page setting puts it on a template of a type. */
function pagePlace(type: string): ThemePlace {
  switch (type) {
    case "product":
    case "collection":
    case "cart":
      return type
    default:
      return "home"
  }
}

const blockPattern = /\/blocks\/(trust-signals|trust-signals-bar)\//

/** Shopify writes a comment above the JSON of templates it generates. */
function parseJsonFile(content: string): unknown {
  try {
    return JSON.parse(content.replace(/^\s*\/\*[\s\S]*?\*\//, ""))
  } catch {
    return undefined
  }
}

/**
 * The places the app's blocks in one JSON file show. `templateType` is the template's type, or undefined for a
 * section group, whose This page blocks follow every page.
 */
function filePlaces(json: unknown, templateType: string | undefined): Set<ThemePlace> {
  const places = new Set<ThemePlace>()
  const visit = (block: unknown) => {
    // A section or block hidden in the theme editor shows shoppers nothing.
    if (!isRecord(block) || block.disabled === true) {
      return
    }
    const match = typeof block.type === "string" ? blockPattern.exec(block.type) : null
    if (match?.[1] === "trust-signals-bar") {
      places.add("announcement")
    } else if (match) {
      const place = isRecord(block.settings) ? block.settings.place : undefined
      if (typeof place === "string" && place !== "page") {
        places.add(
          place === "home" || place === "product" || place === "collection" || place === "cart" ? place : "home"
        )
      } else if (templateType === undefined) {
        for (const each of ["product", "collection", "cart", "home"] as const) {
          places.add(each)
        }
      } else {
        places.add(pagePlace(templateType))
      }
    }
    if (isRecord(block.blocks)) {
      Object.values(block.blocks).forEach(visit)
    }
  }
  if (isRecord(json) && isRecord(json.sections)) {
    Object.values(json.sections).forEach(visit)
  }
  return places
}

/** A template's name as the theme editor's template menu shows it: `sale` for product.sale.json, `default` for none. */
const templateName = (filename: string) => filename.split("/")[1].split(".").slice(1, -1).join(".") || "default"

/**
 * The places a theme's own code shows. Code that reads the list (`trust_signals`) and renders its places by name,
 * such as `{% render 'trust-signals', place: 'cart' %}`, shows those; code that reads it without naming places is
 * trusted to show every one.
 */
function ownCodePlaces(files: readonly ThemeFile[]): Set<ThemePlace> {
  const code = files.filter(({ filename }) => filename.endsWith(".liquid")).map(({ content }) => content)
  if (!code.some((content) => /\btrust_signals\b/.test(content))) {
    return new Set()
  }
  const named = new Set<ThemePlace>()
  for (const content of code) {
    for (const match of content.matchAll(/trust[-_]signals['"]?\s*,[^%}]*?\bplace:\s*['"]([a-z_]+)['"]/g)) {
      const place = themePlaces.find((each) => each === match[1])
      if (place) {
        named.add(place)
      }
    }
  }
  return named.size > 0 ? named : new Set(themePlaces)
}

export function themeStatus(themeName: string, files: readonly ThemeFile[]): ThemeStatus {
  const ownCode = ownCodePlaces(files)
  const templates = files.filter(({ filename }) => /^templates\/[^/]+\.json$/.test(filename))
  if (templates.length === 0 && ownCode.size === 0) {
    return { kind: "vintage", themeName }
  }
  const everyPage = new Set<ThemePlace>()
  for (const { filename, content } of files) {
    if (/^sections\/[^/]+\.json$/.test(filename)) {
      filePlaces(parseJsonFile(content), undefined).forEach((place) => everyPage.add(place))
    }
  }
  const covered = templates.map(({ filename, content }) => {
    const type = filename.split("/")[1].split(".")[0]
    return { filename, type, places: filePlaces(parseJsonFile(content), type) }
  })

  const statusFor = (place: ThemePlace): PlaceStatus => {
    if (ownCode.has(place)) {
      return { kind: "theme" }
    }
    if (everyPage.has(place)) {
      return { kind: "added" }
    }
    if (place === "announcement") {
      return covered.some(({ places }) => places.has(place))
        ? { kind: "added" }
        : { kind: "missing", template: "index" }
    }
    const type = templateTypes[place]
    const ofType = covered
      .filter((template) => template.type === type)
      .sort((a, b) => a.filename.length - b.filename.length || a.filename.localeCompare(b.filename))
    const missing = ofType.filter(({ places }) => !places.has(place))
    if (missing.length === 0 && ofType.length > 0) {
      return { kind: "added" }
    }
    if (missing.length === ofType.length) {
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
    places: {
      product: statusFor("product"),
      collection: statusFor("collection"),
      cart: statusFor("cart"),
      home: statusFor("home"),
      announcement: statusFor("announcement")
    }
  }
}

/** Whether shoppers can see any place at all through the theme. */
export const themeShowsAny = (status: ThemeStatus) =>
  status.kind === "places" && themePlaces.some((place) => status.places[place].kind !== "missing")

/** Whether the theme shows at least one place with its own code. */
export const themeHasOwnCode = (status: ThemeStatus) =>
  status.kind === "places" && themePlaces.some((place) => status.places[place].kind === "theme")
