/**
 * Where a JSON-LD script stops being JSON, and why, so the Issues page can point at the line. `JSON.parse` words its
 * errors differently in each JavaScript engine and doesn't always give a position, so this reads the script itself.
 */

/**
 * Why a script isn't JSON: a comma with nothing after it, two values without a comma between them, a line break or tab
 * inside a quoted value, a script that ends too soon, a number that starts with 0 (such as a barcode written without
 * quotes), a key with no value, text without quotes, a quotation mark that ends a value too soon, single quotes, or anything
 * else in the wrong place.
 */
export type JsonProblem =
  | "duplicate-key"
  | "trailing-comma"
  | "missing-comma"
  | "control-character"
  | "unexpected-end"
  | "leading-zero"
  | "empty-value"
  | "unquoted-text"
  | "unescaped-quote"
  | "single-quotes"
  | "unexpected"

/** The problems about one value, which name its key. */
const valueProblems: ReadonlySet<JsonProblem> = new Set([
  "leading-zero",
  "empty-value",
  "unquoted-text",
  "unescaped-quote"
])

/**
 * The first place a script stops being JSON: its offset, its line and column from 1, why, and the key of the value it
 * stopped in, such as `gtin14`, when it was in an object.
 */
export type JsonError = {
  problem: JsonProblem
  offset: number
  line: number
  column: number
  key?: string
  firstOffset?: number
}

class Stop extends Error {
  constructor(
    readonly problem: JsonProblem,
    readonly offset: number,
    readonly key: string | undefined,
    readonly firstOffset?: number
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

/** Check the JSON-LD serialization, including key uniqueness before JSON.parse can drop a value. */
export function jsonError(text: string): JsonError | undefined {
  let at = 0
  /** The keys of the members being read, innermost last, and the last key read. */
  const keys: string[] = []
  let lastKey: string | undefined
  const skip = () => {
    while (at < text.length && whitespace.has(text[at] ?? "")) {
      at += 1
    }
  }
  const stop = (problem: JsonProblem): never => {
    throw new Stop(at >= text.length ? "unexpected-end" : problem, Math.min(at, text.length), keys.at(-1))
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
    if (/^-?0\d/.test(text.slice(at, at + 3))) {
      stop("leading-zero")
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
      // A value in quotes followed by more of it: a quotation mark inside the value ended it.
      if (text[end - 1] === '"' && /[^\s,\]}"{[]/.test(text[at] ?? "")) {
        throw new Stop("unescaped-quote", end - 1, lastKey)
      }
      if (text[at] === ",") {
        const comma = at
        at += 1
        skip()
        if (text[at] === "}" || text[at] === "]") {
          throw new Stop("trailing-comma", comma, lastKey)
        }
        continue
      }
      if (text[at] === close) {
        at += 1
        return
      }
      if (text[at] === '"' || text[at] === "{" || text[at] === "[") {
        throw new Stop("missing-comma", end, lastKey)
      }
      stop("unexpected")
    }
  }

  const value = (): void => {
    skip()
    const char = text[at]
    if (char === "{") {
      const members = new Map<string, number>()
      items("}", () => {
        if (text[at] === "'") {
          stop("single-quotes")
        }
        if (text[at] !== '"') {
          stop("unexpected")
        }
        const start = at
        string()
        const raw = text.slice(start + 1, at - 1)
        const key: string = raw.includes("\\") ? JSON.parse(text.slice(start, at)) : raw
        skip()
        if (text[at] !== ":") {
          stop("unexpected")
        }
        const first = members.get(key)
        if (first !== undefined) {
          throw new Stop("duplicate-key", start, key, first)
        }
        members.set(key, start)
        at += 1
        keys.push(key)
        lastKey = key
        value()
        keys.pop()
      })
    } else if (char === "[") {
      items("]", value)
    } else if (char === '"') {
      string()
    } else if (char === "-" || (char !== undefined && char >= "0" && char <= "9")) {
      number()
    } else if (char === "," || char === "}" || char === "]") {
      stop("empty-value")
    } else if (char === "'") {
      stop("single-quotes")
    } else {
      const literal = literals.find(
        (word) => text.startsWith(word, at) && !/[\p{L}\p{N}_]/u.test(text[at + word.length] ?? "")
      )
      if (!literal) {
        stop(char !== undefined && /[\p{L}\p{N}_]/u.test(char) ? "unquoted-text" : "unexpected")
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
    // A problem about a value names its key, so one outside any object is only something in the wrong place.
    const problem = valueProblems.has(error.problem) && error.key === undefined ? "unexpected" : error.problem
    return {
      problem,
      offset: error.offset,
      ...position(text, error.offset),
      ...(error.firstOffset === undefined ? {} : { firstOffset: error.firstOffset }),
      ...(error.key === undefined ? {} : { key: error.key })
    }
  }
}
