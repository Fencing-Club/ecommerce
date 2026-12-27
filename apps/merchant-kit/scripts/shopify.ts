import { spawn } from "node:child_process"
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
  rmSync,
  symlinkSync,
  watch
} from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { stageStorefront } from "./packageStorefront.ts"

const root = resolve(import.meta.dirname, "..")

// Use the installed CLI directly. Never re-enter the pnpm script or pass flags through a shell.
function invoke(args: string[]) {
  const cli = join(dirname(fileURLToPath(import.meta.resolve("@shopify/cli/package.json"))), "bin/run.js")
  const child = spawn(process.execPath, [cli, ...args], { cwd: root, stdio: "inherit" })
  return new Promise<number>((done, fail) => {
    const interrupt = () => child.kill("SIGINT")
    const terminate = () => child.kill("SIGTERM")
    process.once("SIGINT", interrupt)
    process.once("SIGTERM", terminate)
    child.once("error", fail)
    child.once("close", (code, signal) => {
      process.off("SIGINT", interrupt)
      process.off("SIGTERM", terminate)
      done(code ?? (signal === "SIGINT" ? 130 : 1))
    })
  })
}

// Bind extension traffic to the same local manifest passed to the CLI.
function destinations(app: string, args: string[]) {
  const flag = args.findIndex((arg) => /^(?:-c|--config)(?:=|$)/.test(arg))
  const selected = flag < 0 ? process.env.SHOPIFY_FLAG_CONFIG : (args[flag].split("=")[1] ?? args[flag + 1])
  if ((flag >= 0 && !selected) || (selected && !/^(?:shopify\.app(?:\.[\w-]+)?\.toml|[\w-]+)$/.test(selected))) {
    throw new Error("Use a local Shopify configuration name")
  }
  let file = "shopify.app.toml"
  if (selected) {
    file = selected.endsWith(".toml") ? selected : "shopify.app." + selected + ".toml"
  }
  const manifest = readFileSync(join(app, file), "utf8")
  const application = /^\s*application_url\s*=\s*["']([^"']+)["']/m.exec(manifest)?.[1]
  const proxy = manifest.split(/^\s*\[app_proxy\]\s*$/m)[1]?.split(/^\s*\[/m)[0]
  const prefix = proxy && /^\s*prefix\s*=\s*["']([a-z-]+)["']/m.exec(proxy)?.[1]
  const subpath = proxy && /^\s*subpath\s*=\s*["']([a-z0-9_-]+)["']/m.exec(proxy)?.[1]
  if (proxy !== undefined && (!prefix || !subpath)) {
    throw new Error("Invalid Shopify app proxy")
  }
  return {
    origin: application && new URL(application).origin,
    proxyPath: prefix && subpath ? "/" + prefix + "/" + subpath : undefined
  }
}

function stageSettings(source: string, target: string, origin?: string) {
  if (!origin?.startsWith("https://")) {
    throw new Error("Provide an HTTPS application_url for the offer settings extension")
  }
  mkdirSync(join(target, "src"), { recursive: true })
  for (const name of ["shopify.extension.toml", "shopify.d.ts"]) {
    if (existsSync(join(source, name))) {
      copyFileSync(join(source, name), join(target, name))
    }
  }
  symlinkSync(join(source, "locales"), join(target, "locales"), "junction")
  symlinkSync(join(source, "src"), join(target, "src/live"), "junction")
  const index = readFileSync(join(source, "src/index.tsx"), "utf8")
  if (!index.includes("<BundleOfferSettings api={shopify}")) {
    throw new Error("Missing offer settings entry point")
  }
  writeFileSync(
    join(target, "src/index.tsx"),
    index
      .replace('"./BundleOfferSettings"', '"./live/BundleOfferSettings"')
      .replace(
        "<BundleOfferSettings api={shopify}",
        "<BundleOfferSettings api={shopify} workerOrigin=" + JSON.stringify(origin)
      )
  )
}

// Shopify discovers extensions relative to the app root. Keep other extensions and
// their shared imports live, including the normal Function build output locations.
function prepareApp(app: string, stage: string, origin?: string) {
  for (const file of readdirSync(app)) {
    if (/^(shopify\.app\.[\w-]+\.toml|\.env(?:\.[\w-]+)?)$/.test(file)) {
      copyFileSync(join(app, file), join(stage, file))
    }
  }
  // Keep the workspace's package.json as the nearest manifest. A nested copy would
  // make pnpm treat the preview as a separate project without the workspace catalog.
  for (const file of ["shopify.app.toml", "shopify.web.toml"]) {
    copyFileSync(join(app, file), join(stage, file))
  }
  const settings = join(".shopify", "project.json")
  if (existsSync(join(app, settings))) {
    mkdirSync(join(stage, ".shopify"))
    copyFileSync(join(app, settings), join(stage, settings))
  }
  symlinkSync(join(app, "shared"), join(stage, "shared"), "junction")
  mkdirSync(join(stage, "extensions"))
  for (const entry of readdirSync(join(app, "extensions"), { withFileTypes: true })) {
    if (entry.isSymbolicLink()) {
      throw new Error("Expected an extension directory, found a link at " + entry.name)
    }
    if (entry.name !== "storefront" && entry.isDirectory()) {
      const path = join("extensions", entry.name)
      if (entry.name === "bundle-offer-settings") {
        stageSettings(join(app, path), join(stage, path), origin)
      } else {
        symlinkSync(join(app, path), join(stage, path), "junction")
      }
    }
  }
}

function report({ liquidBytes, remaining }: { liquidBytes: number; remaining: number }) {
  process.stderr.write("Storefront Liquid uses " + liquidBytes + " bytes (" + remaining + " remaining).\n")
}

async function withPackage(
  app: string,
  stage: string,
  dev: boolean,
  proxyPath: string | undefined,
  start: () => Promise<number>
) {
  const source = join(app, "extensions/storefront")
  const target = join(stage, "extensions/storefront")
  // Observe first so a save during the initial build is also picked up.
  const watcher = dev ? watch(source, { recursive: true }) : undefined
  let dirty = false
  let timer: NodeJS.Timeout | undefined
  let running = Promise.resolve()
  const changed = () => {
    dirty = true
  }
  watcher?.on("change", changed)
  try {
    const { sizes, rebuild } = await stageStorefront(target, source, proxyPath)
    report(sizes)
    const schedule = () => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        running = running.then(async () => {
          try {
            report(await rebuild())
          } catch (error) {
            console.error("Storefront update failed. Fix the source and save again.", error)
          }
        })
      }, 120)
    }
    watcher?.off("change", changed).on("change", schedule)
    if (dirty) {
      schedule()
    }
    return await start()
  } finally {
    watcher?.close()
    clearTimeout(timer)
    await running
  }
}

export async function runShopify(args: string[], app = root, run = invoke) {
  if (args[0]?.startsWith("app:")) {
    args = [...args[0].split(":"), ...args.slice(1)]
  }
  const [group, command, subcommand] = args
  if (
    group !== "app" ||
    !command ||
    !["dev", "build", "deploy"].includes(command) ||
    subcommand === "clean" ||
    args.includes("--help") ||
    args.includes("-h") ||
    args.includes("--json-schema")
  ) {
    return run(args)
  }
  if (args.some((arg) => arg === "--path" || arg.startsWith("--path=")) || process.env.SHOPIFY_FLAG_PATH) {
    throw new Error("Run from Merchant Kit without --path. Packaging sets the app path.")
  }
  if (
    command === "deploy" &&
    (args.some((arg) => /^--no-build(?:=|$)/.test(arg)) || process.env.SHOPIFY_FLAG_NO_BUILD)
  ) {
    throw new Error("Deploy requires a fresh build. Remove --no-build and SHOPIFY_FLAG_NO_BUILD.")
  }
  const cache = join(app, ".cache")
  mkdirSync(cache, { recursive: true })
  const stage = mkdtempSync(join(cache, "shopify-"))
  try {
    const { origin, proxyPath } = destinations(app, args)
    prepareApp(app, stage, origin)
    return await withPackage(app, stage, command === "dev", proxyPath, () => run([...args, "--path", stage]))
  } finally {
    rmSync(stage, { recursive: true, force: true, maxRetries: 3 })
  }
}

if (import.meta.main) {
  process.exitCode = await runShopify(process.argv.slice(2))
}
