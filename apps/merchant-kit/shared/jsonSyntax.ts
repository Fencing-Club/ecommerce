/**
 * Where a JSON-LD script stops being JSON, and why, so the Issues page can point at the line. `JSON.parse` words its
 * errors differently in each JavaScript engine and doesn't always give a position, so this reads the script itself.
 */

/**
 * Why a script isn't JSON: a comma with nothing after it, two values without a comma between them, a line break or tab
 * inside a quoted value, a script that ends too soon, or anything else in the wrong place.
 */
export type JsonProblem = "trailing-comma" | "missing-comma" | "control-character" | "unexpected-end" | "unexpected"

/** The first place a script stops being JSON: its offset, its line and column from 1, and why. */
export type JsonError = { problem: JsonProblem; offset: number; line: number; column: number }

class Stop extends Error {
  constructor(
    readonly problem: JsonProblem,
    readonly offset: number
  ) {
    super(problem)
  }
}

const whitespace = new Set([" ", "\t", "\n", "\r"])
const literals = ["true", "false", "null"]

/** The line and column of an offset, both from 1. */
export function position(text: string, offset: number) {
  const before = text.slice(0, offset)
  const line = before.split("\n").length
  return { line, column: offset - before.lastIndexOf("\n") }
}

/** The first problem in a script, or undefined when it's valid JSON. */
export function jsonError(text: string): JsonError | undefined {
  let at = 0
  const skip = () => {
    while (at < text.length && whitespace.has(text[at] ?? "")) {
      at += 1
    }
  }
  const stop = (problem: JsonProblem): never => {
    throw new Stop(at >= text.length ? "unexpected-end" : problem, Math.min(at, text.length))
  }

  const string = () => {
    at += 1
    while (at < text.length) {
      const char = text[at] ?? ""
      if (char === '"') {
        at += 1
        return
      }
      if (char < " ") {
        stop("control-character")
      }
      if (char === "\\") {
        const escaped = text[at + 1] ?? ""
        if (escaped === "u") {
          if (!/^[0-9a-fA-F]{4}$/.test(text.slice(at + 2, at + 6))) {
            at += 1
            stop("unexpected")
          }
          at += 6
          continue
        }
        if (!'"\\/bfnrt'.includes(escaped) || escaped === "") {
          at += 1
          stop("unexpected")
        }
        at += 2
        continue
      }
      at += 1
    }
    stop("unexpected-end")
  }

  const number = () => {
    const match = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(text.slice(at))
    if (!match) {
      stop("unexpected")
    }
    at += match?.[0].length ?? 0
  }

  /** A list of values or members, which closes with `close` and may not end in a comma. */
  const items = (close: string, item: () => void) => {
    at += 1
    skip()
    if (text[at] === close) {
      at += 1
      return
    }
    for (;;) {
      item()
      // Where the item ends, which is where a missing comma belongs.
      const end = at
      skip()
      if (text[at] === ",") {
        const comma = at
        at += 1
        skip()
        if (text[at] === "}" || text[at] === "]") {
          throw new Stop("trailing-comma", comma)
        }
        continue
      }
      if (text[at] === close) {
        at += 1
        return
      }
      if (text[at] === '"' || text[at] === "{" || text[at] === "[") {
        throw new Stop("missing-comma", end)
      }
      stop("unexpected")
    }
  }

  const value = (): void => {
    skip()
    const char = text[at]
    if (char === "{") {
      items("}", () => {
        if (text[at] !== '"') {
          stop("unexpected")
        }
        string()
        skip()
        if (text[at] !== ":") {
          stop("unexpected")
        }
        at += 1
        value()
      })
    } else if (char === "[") {
      items("]", value)
    } else if (char === '"') {
      string()
    } else if (char === "-" || (char !== undefined && char >= "0" && char <= "9")) {
      number()
    } else {
      const literal = literals.find((word) => text.startsWith(word, at))
      if (!literal) {
        stop("unexpected")
      }
      at += literal?.length ?? 0
    }
  }

  try {
    value()
    skip()
    if (at < text.length) {
      stop("unexpected")
    }
    return undefined
  } catch (error) {
    if (!(error instanceof Stop)) {
      throw error
    }
    return { problem: error.problem, offset: error.offset, ...position(text, error.offset) }
  }
}
