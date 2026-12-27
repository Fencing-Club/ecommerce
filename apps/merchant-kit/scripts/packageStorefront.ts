import { mkdirSync, readFileSync, readdirSync, renameSync, unlinkSync, writeFileSync } from "node:fs"
import { basename, dirname, extname, join, relative, resolve } from "node:path"
import { Script } from "node:vm"
import { build } from "vite"
import { compactLiquid } from "./compactLiquid.ts"
import { checkSchema } from "./schemaInventory.ts"

const source = resolve(import.meta.dirname, "../extensions/storefront")
const budget = 100_000

// These are standalone classic scripts. Keep Shopify's public filenames, avoid
// module helpers and reject any unexpected chunks, rewritten asset URLs or imports.
async function asset(path: string) {
  const name = basename(path)
  const results = await build({
    configFile: false,
    publicDir: false,
    envFile: false,
    logLevel: "error",
    root: dirname(path),
    build: {
      write: false,
      copyPublicDir: false,
      modulePreload: false,
      target: "es2022",
      minify: "oxc",
      cssMinify: "lightningcss",
      rolldownOptions: {
        input: path,
        treeshake: false,
        output: { entryFileNames: "[name].js", assetFileNames: "[name][extname]" }
      }
    }
  })
  const files = [results].flat().flatMap((result) => ("output" in result ? result.output : []))
  const file = files[0]
  if (files.length !== 1 || !file || file.fileName !== name) {
    throw new Error("Unexpected build output for " + name)
  }
  if (file.type === "asset") {
    return Buffer.from(file.source)
  }
  if (file.imports.length || file.exports.length || file.dynamicImports.length) {
    throw new Error("Unbundled import in " + name)
  }
  const script = new Script(file.code, { filename: name })
  if (script.sourceMapURL) {
    throw new Error("Unexpected source map in " + name)
  }
  return Buffer.from(file.code)
}

export async function storefrontPackage(root = source, proxyPath = "/apps/merchant-kit") {
  checkSchema()
  const files = new Map<string, Buffer>()
  let sourceBytes = 0
  let liquidBytes = 0
  for (const file of readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (file.isDirectory()) {
      continue
    }
    const path = join(file.parentPath, file.name)
    const key = relative(root, path).replaceAll("\\", "/")
    if (!file.isFile() || !/^(?:shopify\.extension\.toml|(?:assets|blocks|snippets|locales)\/[^./][^/]*)$/.test(key)) {
      throw new Error("Unexpected storefront file " + key)
    }
    let content = readFileSync(path)
    const ext = extname(path)
    if (ext === ".liquid") {
      sourceBytes += content.length
      content = Buffer.from(compactLiquid(content.toString("utf8").replaceAll("apps/merchant-kit", proxyPath.slice(1))))
      liquidBytes += content.length
    } else if (key.startsWith("assets/") && (ext === ".js" || ext === ".css")) {
      content = await asset(path)
    }
    files.set(key, content)
  }
  if (!liquidBytes || liquidBytes > budget) {
    throw new Error("Storefront Liquid size outside budget (" + liquidBytes + " bytes)")
  }
  if (!files.get("shopify.extension.toml")?.length || ![...files.keys()].some((key) => key.startsWith("blocks/"))) {
    throw new Error("Missing storefront extension configuration or blocks")
  }
  return { files, sourceBytes, liquidBytes, remaining: budget - liquidBytes }
}

export async function stageStorefront(destination: string, root = source, proxyPath?: string) {
  const target = resolve(destination)
  const { files: published, ...sizes } = await storefrontPackage(root, proxyPath)
  // Require a fresh destination. A failed build never replaces a validated package.
  mkdirSync(target)
  for (const [key, bytes] of published) {
    const path = join(target, key)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, bytes, { flag: "wx" })
  }

  // Shopify watches this directory. Build the whole package before publishing changes,
  // then replace only changed files so a save never looks like an extension removal.
  async function rebuild() {
    const { files, ...updated } = await storefrontPackage(root, proxyPath)
    const pending = target + ".pending"
    for (const [key, bytes] of files) {
      if (published.get(key)?.equals(bytes)) {
        continue
      }
      const path = join(target, key)
      mkdirSync(dirname(path), { recursive: true })
      writeFileSync(pending, bytes)
      renameSync(pending, path)
      published.set(key, bytes)
    }
    for (const key of published.keys()) {
      if (!files.has(key)) {
        unlinkSync(join(target, key))
        published.delete(key)
      }
    }
    return updated
  }
  return { sizes, rebuild }
}

if (import.meta.main) {
  const destination = process.argv[2]
  if (!destination || process.argv.length !== 3) {
    throw new Error("Pass a new storefront output directory")
  }
  const { sizes } = await stageStorefront(destination)
  process.stdout.write(JSON.stringify(sizes) + "\n")
}
