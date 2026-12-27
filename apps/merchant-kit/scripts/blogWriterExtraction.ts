/** Replay a private export of historical clean-content observations. No live requests without --run. */
import { readFileSync } from "node:fs"
import { isStringList } from "../shared/valueGuards.ts"
import { generate, loadPrompt, record } from "../worker/src/blogWriter/generation.ts"

function logLine(line: string) {
  process.stdout.write(line + "\n")
}
const [file, ...models] = process.argv.slice(2).filter((arg) => arg !== "--run")
const live = process.argv.includes("--run")
if (!file) {
  throw new Error("Provide a JSON file of cleanup pairs")
}
const pairs: unknown = JSON.parse(readFileSync(file, "utf8"))
if (!Array.isArray(pairs)) {
  throw new Error("Expected an array")
}
function normalize(text: string) {
  return text
    .replace(/!\[[^\]]*\]\([^)]*\)/gu, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/gu, "$1")
    .replace(/https?:\/\/\S+|\S+@\S+\.\S+|\+?\d[\s().-]*\d[\d\s().-]{7,}\d/gu, " ")
    .replace(/[*_|#>`\\]+/gu, " ")
    .replace(/\s+/gu, " ")
    .trim()
}
const cases = pairs.flatMap((item: unknown) => {
  if (
    !record(item) ||
    typeof item.input !== "string" ||
    typeof item.output !== "string" ||
    typeof item.id !== "string"
  ) {
    throw new Error("Each pair needs an id, input and output")
  }
  const blocks = item.input
    .split("\n")
    .map(normalize)
    .filter((t) => t.length >= 2)
  const expected = normalize(item.output).toLowerCase()
  const weights = blocks.map((t) => (t.length >= 20 && expected.includes(t.toLowerCase()) ? t.length : 0))
  const chars = weights.reduce((a, b) => a + b, 0)
  const listing =
    item.expected === "listing" ||
    (item.expected === undefined && (item.output.match(/(?:read more|continue reading)/giu)?.length ?? 0) >= 5)
  if (!blocks.length || blocks.length > 480 || blocks.join("").length > 60000 || (!listing && !chars)) {
    return []
  }
  return [{ id: item.id, blocks, weights, chars, listing, prior: item.result }]
})
logLine(
  JSON.stringify({
    available: pairs.length,
    eligible: cases.length,
    likelyListings: cases.filter((x) => x.listing).length
  })
)
function score(item: (typeof cases)[number], result: unknown) {
  if (!record(result) || !isStringList(result.ranges)) {
    throw new Error("No structured result")
  }
  if (item.listing) {
    return { rejected: result.status === "listing" }
  }
  if (result.status !== "article") {
    return { f1: 0 }
  }
  let last = -1,
    selected = 0,
    correct = 0
  for (const range of result.ranges) {
    const m = /^(\d+)-(\d+)$/u.exec(range)
    if (!m || Number(m[1]) <= last || Number(m[2]) < Number(m[1]) || Number(m[2]) >= item.blocks.length) {
      throw new Error("Bad range")
    }
    last = Number(m[2])
    for (let i = Number(m[1]); i <= last; i++) {
      if (item.blocks[i].length >= 20) {
        selected += item.blocks[i].length
      }
      correct += item.weights[i]
    }
  }
  return {
    precision: correct / Math.max(1, selected),
    recall: correct / item.chars,
    f1: (2 * correct) / (item.chars + selected)
  }
}
if (live) {
  const { LANGFUSE_PUBLIC_KEY: publicKey, LANGFUSE_SECRET_KEY: secretKey, OPENROUTER_API_KEY: router } = process.env
  if (!publicKey || !secretKey || !router || !models.length) {
    throw new Error("Live replay requires Langfuse and OpenRouter keys and at least one model ID")
  }
  const prompt = await loadPrompt({ publicKey, secretKey }, "cleanup/blocks")
  for (const model of models) {
    for (const item of cases) {
      try {
        const run = await generate(router, model, prompt, { blocks: item.blocks.map((t, i) => [i, t]) })
        logLine(
          JSON.stringify({
            id: item.id,
            model: run.actualModel,
            version: run.version,
            ms: run.end - run.start,
            cost: record(run.usage) ? run.usage.cost : undefined,
            ...score(item, run.output)
          })
        )
      } catch {
        logLine(JSON.stringify({ id: item.id, model, error: true }))
      }
    }
  }
} else {
  for (const item of cases) {
    if (item.prior) {
      logLine(JSON.stringify({ id: item.id, ...score(item, item.prior) }))
    }
  }
}
