// Preserve output whitespace. Only remove indentation where Liquid already trims it.
// Leave quoted strings, raw blocks, HTML, JavaScript and CSS untouched.
function markup(body: string): string {
  const lines = body.trim().split("\n")
  const inLiquid = lines[0]?.trim() === "liquid"
  const result: string[] = []
  let depth = 0
  for (const line of lines) {
    const text = line.trim()
    if (inLiquid) {
      if (text === "comment") {
        depth++
      }
      if (depth) {
        if (text === "endcomment") {
          depth--
        }
        continue
      }
      if (!text || text.startsWith("#")) {
        continue
      }
    }
    // Liquid has no escapes for quote delimiters. Reject unfamiliar syntax instead
    // of accidentally changing the contents of a multi-line literal.
    const pieces = text.split(/("[^"]*"|'[^']*')/g)
    if (pieces.some((part, index) => index % 2 === 0 && /['"]/.test(part))) {
      return body
    }
    result.push(pieces.map((part, index) => (index % 2 ? part : part.replace(/[ \t]*([|,:])[ \t]*/g, "$1"))).join(""))
  }
  if (depth) {
    throw new Error("Unclosed Liquid comment")
  }
  return result.join("\n")
}

export function compactLiquid(source: string) {
  // Keep Liquid blocks whose contents use another language opaque.
  const tokens =
    /\{%-?\s*(raw|javascript|stylesheet|schema|doc|comment)\s*-?%\}([\s\S]*?)\{%-?\s*end\1\s*-?%\}|\{%-?[\s\S]*?%\}|\{\{-?[\s\S]*?\}\}/g
  let output = ""
  let at = 0
  let trim = false
  for (const match of source.matchAll(tokens)) {
    const [token, kind, body] = match
    let text = source.slice(at, match.index)
    if (trim) {
      text = text.trimStart()
    }
    if (token[2] === "-") {
      // Shopify can keep the first character between a non-trimming tag and a trimming one.
      text = text.trimEnd() || (at && text ? (text[0] ?? "") : "")
    }
    // Keep a literal JSON brace separate from the opening delimiter of the next tag.
    if (!kind && (text || output).endsWith("{")) {
      text += " "
    }
    output += text
    at = match.index + token.length
    trim = token.at(-3) === "-"
    if (kind === "doc" || kind === "comment") {
      if (kind === "comment" && body?.includes("{%") && /{%-?\s*comment\b/.test(body)) {
        throw new Error("Nested Liquid comment")
      }
      continue
    }
    if (kind === "schema" && body !== undefined) {
      const parsed: unknown = JSON.parse(body)
      const start = token.indexOf("%}") + 2
      output += token.slice(0, start) + JSON.stringify(parsed) + token.slice(start + body.length)
    } else if (kind) {
      output += token
    } else {
      const start = token[2] === "-" ? 3 : 2
      const end = trim ? -3 : -2
      const content = markup(token.slice(start, end))
      if (/^(?:comment|doc|raw|schema|javascript|stylesheet)\b/.test(content)) {
        throw new Error("Unsupported Liquid block")
      }
      // A glued minus is a whitespace-control operator, not a negative value.
      const prefix = content.startsWith("-") || content.startsWith("liquid\n") ? " " : ""
      const suffix = content.endsWith("-") ? " " : ""
      output += token.slice(0, start) + prefix + content + suffix + token.slice(end)
    }
  }
  return output + (trim ? source.slice(at).trimStart() : source.slice(at))
}
