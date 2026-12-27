import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, relative, resolve } from "node:path"
import { Liquid } from "liquidjs"
import { expect, it } from "vitest"
import { compactLiquid } from "../scripts/compactLiquid"
import { stageStorefront, storefrontPackage } from "../scripts/packageStorefront"
import { shopifyParsing } from "./shopifyLiquid"

it("preserves text, literals, trim boundaries, negatives and opaque blocks", () => {
  const engine = new Liquid()
  shopifyParsing(engine)
  for (const input of [
    "A {{ ' x :  y,  z | foo ' | append: ' ! ' }} B",
    "{% raw %} {{ a | b }} {% endraw %}",
    "a  {% comment %}nothing{% endcomment %} b",
    "a {%- comment -%}nothing{%- endcomment -%} b",
    "{{ -10 | plus: 2 }}",
    "{ {{- 'value' -}} }",
    "{ {%- if true -%}1{%- endif -%} }",
    "{%- liquid\n  # text\n  assign x = 'foo:  bar' \n  echo x\n-%}",
    "{% if true %}\n   {%- assign x = '1' -%}\n  {{ x }}{% endif %}"
  ]) {
    expect(engine.parseAndRenderSync(compactLiquid(input))).toBe(engine.parseAndRenderSync(input))
  }
})

it("packages every current block and asset and preserves schemas, locales and extension identity", async () => {
  const root = resolve(import.meta.dirname, "../extensions/storefront")
  const { files, sourceBytes, liquidBytes } = await storefrontPackage()
  expect(liquidBytes).toBeLessThanOrEqual(100_000)
  expect(liquidBytes).toBeLessThan(sourceBytes)
  const entries = readdirSync(root, { recursive: true, withFileTypes: true }).filter((x) => x.isFile())
  expect(files.size).toBe(entries.length)
  const schema = (text: string) => JSON.parse(text.split("{% schema %}")[1]?.split("{% endschema %}")[0] ?? "null")
  const unchanged = (name: string) => name.startsWith("locales/") || name.endsWith(".toml")
  for (const entry of entries) {
    const path = join(entry.parentPath, entry.name)
    const name = relative(root, path).replaceAll("\\", "/")
    const raw = readFileSync(path, "utf8")
    const built = files.get(name)?.toString() ?? ""
    expect(built).toBeTruthy()
    expect(schema(built)).toEqual(schema(raw))
    expect(!unchanged(name) || built === raw).toBe(true)
  }
}, 30000)

it("counts UTF-8 bytes and refuses oversize, missing and pre-existing output", async () => {
  const scratch = mkdtempSync(join(tmpdir(), "mk-liquid-"))
  try {
    const blocks = join(scratch, "blocks")
    mkdirSync(blocks)
    const path = join(blocks, "example.liquid")
    const dest = join(scratch, "out")
    await expect(stageStorefront(dest, scratch)).rejects.toThrow("budget")
    writeFileSync(path, "é".repeat(50001))
    await expect(stageStorefront(dest, scratch)).rejects.toThrow("budget")
    writeFileSync(path, "é".repeat(50000))
    await expect(stageStorefront(dest, scratch)).rejects.toThrow("configuration")
    writeFileSync(join(scratch, "shopify.extension.toml"), 'type = "theme"')
    await expect(stageStorefront(blocks, scratch)).rejects.toThrow(/exist/i)
    expect(readFileSync(path, "utf8")).toHaveLength(50000)
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
})
