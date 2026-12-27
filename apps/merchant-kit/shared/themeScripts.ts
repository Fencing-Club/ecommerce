import { position } from "./jsonSyntax"
import { parseThemeJson, type ThemeFile } from "./themeFiles"
/**
 * Which theme file wrote a JSON-LD script a page sent, and which of its lines wrote a line of that script. A check
 * matches each of the theme's scripts to the Liquid behind it, and View code shows that Liquid beside what the page
 * sent. See docs/structured-data-issues.md#theme-files.
 */
import { isObject } from "./valueGuards"

/** A JSON-LD script as a theme file writes it: the file, the line its body starts on, its body, and its lines. */
export type LiquidScript = { file: string; line: number; body: string; lines: string[] }

/** The theme files that can write JSON-LD, and the JSON files that say which section each section ID is. */
export const themeScriptFiles = [
  "layout/*.liquid",
  "sections/*.liquid",
  "snippets/*.liquid",
  "blocks/*.liquid",
  "templates/*.liquid",
  "templates/*.json",
  "sections/*.json"
]

const scriptPattern = /(<script\b[^>]*type=["']?application\/ld\+json["']?[^>]*>)([\s\S]*?)<\/script>/gi
const liquidPattern = /\{\{[\s\S]*?\}\}|\{%[\s\S]*?%\}/g
const commentPattern = /\{%-?\s*comment\s*-?%\}[\s\S]*?\{%-?\s*endcomment\s*-?%\}/g
const keyPattern = /"((?:[^"\\\n]|\\.)*)"\s*:/g
const meaningful = /[\p{L}\p{N}]/u

/** Blanks out a file's Liquid comments, keeping its line breaks so its line numbers still hold. */
const withoutComments = (content: string) =>
  content.replace(commentPattern, (comment) => comment.replace(/[^\n]/g, " "))

/** Every JSON-LD script a theme file writes, outside its Liquid comments. */
export function liquidScripts(file: ThemeFile): LiquidScript[] {
  const content = withoutComments(file.content)
  const fileLines = file.content.split("\n")
  return [...content.matchAll(scriptPattern)].flatMap((match) => {
    const [, tag = "", raw = ""] = match
    const body = raw.trim()
    if (body === "") {
      return []
    }
    const start = match.index + tag.length + (raw.length - raw.trimStart().length)
    const first = position(content, start).line
    const last = position(content, start + body.length).line
    return [{ file: file.filename, line: first, body, lines: fileLines.slice(first - 1, last) }]
  })
}

type Piece = { liquid: boolean; text: string }

/** Text split into its Liquid tags and outputs and the plain text between them. */
function pieces(text: string): Piece[] {
  const parts: Piece[] = []
  let at = 0
  for (const match of text.matchAll(liquidPattern)) {
    if (match.index > at) {
      parts.push({ liquid: false, text: text.slice(at, match.index) })
    }
    parts.push({ liquid: true, text: match[0] })
    at = match.index + match[0].length
  }
  if (at < text.length) {
    parts.push({ liquid: false, text: text.slice(at) })
  }
  return parts
}

const compact = (text: string) => text.replace(/\s+/g, "")
const total = (texts: readonly string[]) => texts.reduce((sum, text) => sum + text.length, 0)
const keys = (text: string) => new Set([...text.matchAll(keyPattern)].map((match) => match[1] ?? ""))

/** A script that is only Shopify's `structured_data` filter, such as `{{ product | structured_data }}`. */
const filterPattern = /^\{\{-?\s*(\w+)\s*\|\s*structured_data\s*-?\}\}$/

/**
 * How well a theme script explains what a page sent: 0 when it can't have written it, otherwise up to 2. Most of the
 * script's own text must appear in what was sent (its `if` branches not taken are missing), and most of the keys sent
 * must be the script's. A script that is only the `structured_data` filter matches what it outputs for its object
 * weakly, so a script with its own text wins.
 */
export function scriptMatch(sent: string, script: Pick<LiquidScript, "body">): number {
  const plain = pieces(script.body)
    .filter(({ liquid }) => !liquid)
    .map(({ text }) => text)
  const fragments = [...new Set(plain.map(compact).filter((fragment) => meaningful.test(fragment)))]
  if (fragments.length === 0) {
    const object = filterPattern.exec(script.body)?.[1]?.toLowerCase()
    const type = /"@type"\s*:\s*"([^"]+)"/.exec(sent)?.[1]?.toLowerCase()
    return object && type?.startsWith(object) ? 0.5 : 0
  }
  const flat = compact(sent)
  const found = total(fragments.filter((fragment) => flat.includes(fragment))) / total(fragments)
  const sentKeys = keys(sent)
  const written = keys(plain.join(" "))
  const covered = sentKeys.size === 0 ? 0 : [...sentKeys].filter((key) => written.has(key)).length / sentKeys.size
  return found >= 0.5 && covered >= 0.5 ? found + covered : 0
}

/**
 * The theme script that wrote what a page sent, or undefined when none could have. Scripts that match equally, such as
 * the same Liquid in two sections, are told apart by the sections the page's script was in.
 */
export function writingScript(
  sent: string,
  scripts: readonly LiquidScript[],
  sections: ReadonlySet<string> = new Set()
): LiquidScript | undefined {
  const scored = scripts
    .map((script) => ({ script, score: scriptMatch(sent, script) }))
    // Both diagnostics and the live editor link require strong evidence. A filter alone scores only 0.5.
    .filter(({ score }) => score >= 1.75)
  const best = Math.max(...scored.map(({ score }) => score))
  const top = scored.filter(({ score }) => score === best).map(({ script }) => script)
  const matches = top.filter(({ file }) => sections.has(sectionName(file) ?? ""))
  if (matches.length === 1) {
    return matches[0]
  }
  return top.length === 1 ? top[0] : undefined
}

const sectionName = (file: string) => /^sections\/(.+)\.liquid$/.exec(file)?.[1]

/** The section types each section key has, across the theme's JSON templates and section groups. */
export function sectionTypes(files: readonly ThemeFile[]): Map<string, Set<string>> {
  const types = new Map<string, Set<string>>()
  for (const { filename, content } of files) {
    if (!filename.endsWith(".json")) {
      continue
    }
    const json = parseThemeJson(content)
    const sections = isObject(json) && isObject(json.sections) ? json.sections : {}
    for (const [key, section] of Object.entries(sections)) {
      if (isObject(section) && typeof section.type === "string") {
        types.set(key, new Set([...(types.get(key) ?? []), section.type]))
      }
    }
  }
  return types
}

/**
 * The sections a page's script could be in, from the ID of the Shopify section around it: a static section's ID is its
 * name, and a template's or section group's ends in its key, such as `template--123__main`.
 */
export function sectionNames(sectionId: string | undefined, types: ReadonlyMap<string, ReadonlySet<string>>) {
  if (!sectionId) {
    return new Set<string>()
  }
  const key = sectionId.split("__")[1]
  return new Set(key === undefined ? [sectionId] : (types.get(key) ?? []))
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

const patternOf = (parts: readonly Piece[]) =>
  parts.map(({ liquid, text }) => (liquid ? "[^\\n]*?" : escapeRegExp(text).replace(/\s+/g, "\\s*"))).join("")

/**
 * What a line of Liquid can output, as patterns: `part` finds it within a longer line, without the Liquid it starts or
 * ends with, and `whole` is the whole line. `length` is how much of its own text it has.
 */
function linePattern(line: string) {
  const parts = pieces(line.trim())
  const plain = parts.filter(({ liquid }) => !liquid).map(({ text }) => text)
  if (!plain.some((text) => meaningful.test(text))) {
    return undefined
  }
  const first = parts.findIndex(({ liquid }) => !liquid)
  const last = parts.findLastIndex(({ liquid }) => !liquid)
  return {
    part: patternOf(parts.slice(first, last + 1)),
    whole: `^\\s*${patternOf(parts)}\\s*$`,
    length: compact(plain.join("")).length
  }
}

/**
 * The file's line numbers in a theme script that wrote one line of what the page sent. With `column`, from 1, the line
 * that wrote that spot, such as where JSON stops; otherwise the lines that wrote the whole line, or else part of it.
 * Lines that fit equally are all given.
 */
export function writingLines(script: Pick<LiquidScript, "line" | "lines">, sent: string, column?: number): number[] {
  const candidates = script.lines.flatMap((line, index) => {
    const made = linePattern(line)
    if (!made) {
      return []
    }
    const spans = [...sent.matchAll(new RegExp(made.part, "g"))].map((match) => ({
      start: match.index,
      end: match.index + match[0].length
    }))
    if (spans.length === 0) {
      return []
    }
    const whole = new RegExp(made.whole).test(sent)
    return [{ number: script.line + index, length: made.length, spans, whole }]
  })
  let fitting = candidates
  if (column !== undefined) {
    const at = column - 1
    const around = candidates.filter(({ spans }) => spans.some(({ start, end }) => start <= at && at <= end))
    if (around.length > 0) {
      fitting = around
    } else {
      // Nothing wrote that spot itself, such as a missing comma: the line that wrote just before it.
      const before = candidates.flatMap((candidate) =>
        candidate.spans.filter(({ end }) => end <= at).map(({ end }) => ({ candidate, end }))
      )
      const nearest = Math.max(...before.map(({ end }) => end))
      fitting = before.filter(({ end }) => end === nearest).map(({ candidate }) => candidate)
    }
  } else if (candidates.some(({ whole }) => whole)) {
    fitting = candidates.filter(({ whole }) => whole)
  }
  const longest = Math.max(...fitting.map(({ length }) => length))
  return fitting.filter(({ length }) => length === longest).map(({ number }) => number)
}
