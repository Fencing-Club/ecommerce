import type { Liquid } from "liquidjs"

// Liquid source as Shopify reads it, for the tests that render the storefront extension with liquidjs. The Fencing
// Club theme's tests keep the same rules in packages/fc-theme-base/tests/helpers/shopify-liquid.mjs.

/** Blocks whose body Shopify doesn't render as Liquid, so neither rule applies inside them. */
const unparsedBlocks = new Set(["raw", "comment", "doc", "schema", "javascript", "stylesheet"])

/** Whether a quote opened inside `markup` is still open at its end. */
function quoteOpen(markup: string) {
  let quote: string | undefined
  for (const char of markup) {
    if (quote) {
      quote = char === quote ? undefined : quote
    } else if (char === "'" || char === '"') {
      quote = char
    }
  }
  return quote !== undefined
}

/**
 * Shopify splits a template on its first `%}` after `{%` and its first `}` after `{{`, even inside quotes, so an
 * output tag with a brace in it breaks there; this throws for one. And when `{%-` or `{{-` trims a run of text that's
 * only whitespace, Shopify keeps the run's first character, unless the tag before it trimmed the run away already. So
 * a snippet that starts with `{% enddoc %}` and a line break before `{%- liquid` puts that line break before its
 * output. This keeps the character, and the run's other lines inside the tag, so error line numbers don't move.
 */
export function shopifySource(source: string, file = "template") {
  let output = ""
  let at = 0
  let previous = ""
  let unparsed: string | undefined
  let depth = 0
  for (const match of source.matchAll(/\{%[\s\S]*?%\}|\{\{[\s\S]*?\}\}?/g)) {
    let text = source.slice(at, match.index)
    let token = match[0]
    at = match.index + token.length
    const name = /^\{%-?\s*(\w+)/.exec(token)?.[1]
    if (unparsed) {
      if (name === unparsed) {
        depth++
      } else if (name === `end${unparsed}`) {
        depth--
        if (depth === 0) {
          unparsed = undefined
        }
      }
      output += text + token
      previous = token
      continue
    }
    if (token.startsWith("{{") && (!token.endsWith("}}") || quoteOpen(token))) {
      const line = source.slice(0, match.index).split("\n").length
      throw new Error(`${file}:${line}: Shopify ends an output tag at its first }, so ${token} breaks there.`)
    }
    const trimmedBefore = previous.endsWith("-%}") || previous.endsWith("-}}")
    if (token[2] === "-" && !trimmedBefore && /^\s+$/.test(text)) {
      token = token.slice(0, 2) + text.slice(1) + token.slice(3)
      text = text[0]
    }
    if (name && unparsedBlocks.has(name)) {
      unparsed = name
      depth = 1
    }
    output += text + token
    previous = token
  }
  return output + source.slice(at)
}

/**
 * Makes `engine` read every template as Shopify does (`shopifySource`): the ones it parses from a string and the ones
 * it loads by name, such as snippets for `render`.
 */
export function shopifyParsing(engine: Liquid, options?: { appComments: boolean }) {
  const parse = engine.parse.bind(engine)
  engine.parse = (html, filepath) => parse(shopifySource(html, filepath), filepath)
  const fs = engine.options.fs
  // Shopify can wrap a rendered app snippet even when its caller captures a scalar or an empty value.
  function template(source: string, file: string) {
    const html = shopifySource(source, file)
    const name = file
      .split(/[\\/]/)
      .at(-1)
      ?.replace(/\.liquid$/, "")
    return options?.appComments && name ? `<!-- BEGIN app snippet: ${name} -->${html}<!-- END app snippet -->` : html
  }
  // liquidjs's own file system is a read-only module, so these are new properties over it rather than assignments.
  engine.options.fs = Object.create(fs, {
    readFile: { value: async (file: string) => template(await fs.readFile(file), file) },
    readFileSync: { value: (file: string) => template(fs.readFileSync(file), file) }
  })
}
