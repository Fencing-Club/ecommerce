import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  unlinkSync,
  writeFileSync
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, expect, it, vi } from "vitest"
import { runShopify } from "../scripts/shopify"

const workspaces: string[] = []
const block = "extensions/storefront/blocks/offer.liquid"
const other = "extensions/discount/shopify.extension.toml"
const read = (root: string, file: string) => readFileSync(join(root, file), "utf8")

function workspace() {
  const app = mkdtempSync(join(tmpdir(), "merchant kit "))
  workspaces.push(app)
  for (const dir of ["extensions/storefront/blocks", "extensions/discount", "shared", ".shopify"]) {
    mkdirSync(join(app, dir), { recursive: true })
  }
  writeFileSync(join(app, "shopify.app.toml"), 'name = "Sample"')
  writeFileSync(join(app, "shopify.web.toml"), 'name = "Admin"')
  writeFileSync(join(app, "package.json"), "{}")
  writeFileSync(join(app, ".shopify/project.json"), "{}")
  writeFileSync(join(app, "shared/offer.ts"), "export const offer = 1")
  writeFileSync(join(app, other), 'type = "function"')
  writeFileSync(join(app, "extensions/storefront/shopify.extension.toml"), 'type = "theme"')
  writeFileSync(join(app, block), "{{  product.title  }}")
  return app
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  for (const root of workspaces.splice(0)) {
    rmSync(root, { recursive: true, force: true })
  }
})

function staged(args: string[]) {
  const path = args.at(-1)
  if (args.at(-2) !== "--path" || !path) {
    throw new Error("Missing staged Shopify path")
  }
  return path
}

it.each(["build", "deploy"])(
  "packages before app %s and preserves arguments, sources and exit status",
  async (command) => {
    const app = workspace()
    const args = ["app", command, "--config", "review"]
    writeFileSync(join(app, "shopify.app.review.toml"), 'name = "Review"')
    const code = await runShopify(args, app, async (received) => {
      const path = staged(received)
      expect(received.slice(0, -2)).toEqual(args)
      expect(existsSync(join(path, "package.json"))).toBe(false)
      expect(read(path, block)).toBe("{{product.title}}")
      expect(read(path, "shopify.app.review.toml")).toBe('name = "Review"')
      expect(read(path, ".shopify/project.json")).toBe("{}")
      expect(read(path, other)).toBe(read(app, other))
      expect(read(path, "shared/offer.ts")).toBe(read(app, "shared/offer.ts"))
      return 7
    })
    expect(code).toBe(7)
    expect(readdirSync(join(app, ".cache"))).toEqual([])
    expect(read(app, block)).toBe("{{  product.title  }}")
    expect(read(app, other)).toBe('type = "function"')
  }
)

it("rebuilds added, edited and deleted files during dev and recovers after a failed save", async () => {
  const app = workspace()
  const error = vi.spyOn(console, "error").mockImplementation(() => undefined)
  await runShopify(["app", "dev"], app, async (args) => {
    const path = staged(args)
    const extra = "extensions/storefront/blocks/extra.liquid"
    writeFileSync(join(app, block), "x".repeat(100001))
    await vi.waitFor(() => expect(error).toHaveBeenCalled(), { timeout: 3000 })
    expect(read(path, block)).toBe("{{product.title}}")
    writeFileSync(join(app, extra), "{{   x   }}")
    writeFileSync(join(app, block), "{{   heading   }}")
    await vi.waitFor(() => expect(read(path, extra)).toBe("{{x}}"), { timeout: 3000 })
    expect(read(path, block)).toBe("{{heading}}")
    unlinkSync(join(app, extra))
    await vi.waitFor(() => expect(existsSync(join(path, extra))).toBe(false), { timeout: 3000 })
    return 0
  })
  expect(readdirSync(join(app, ".cache"))).toEqual([])
}, 12000)

it("never starts Shopify after a packaging failure or reuses a concurrent run's package", async () => {
  const app = workspace()
  const unexpected = vi.fn<(args: string[]) => Promise<number>>(async () => 0)
  await runShopify(["app", "dev"], app, async (args) => {
    const path = staged(args)
    writeFileSync(join(app, block), "x".repeat(100001))
    await expect(runShopify(["app", "deploy"], app, unexpected)).rejects.toThrow("budget")
    expect(unexpected).not.toHaveBeenCalled()
    expect(read(path, block)).toBe("{{product.title}}")
    return 0
  })
  expect(readdirSync(join(app, ".cache"))).toEqual([])
})

it("cleans up on CLI failures without removing linked directories", async () => {
  const app = workspace()
  await expect(
    runShopify(["app:build"], app, async () => {
      throw new Error("CLI failed")
    })
  ).rejects.toThrow("CLI failed")
  expect(read(app, other)).toBe('type = "function"')
  expect(readdirSync(join(app, ".cache"))).toEqual([])
})

it("rejects overrides that bypass a fresh build and leaves unrelated commands alone", async () => {
  const app = workspace()
  const run = vi.fn<(args: string[]) => Promise<number>>(async () => 0)
  await expect(runShopify(["app", "deploy", "--no-build"], app, run)).rejects.toThrow("fresh build")
  await expect(runShopify(["app", "dev", "--path=other"], app, run)).rejects.toThrow("--path")
  vi.stubEnv("SHOPIFY_FLAG_NO_BUILD", "1")
  await expect(runShopify(["app", "deploy"], app, run)).rejects.toThrow("fresh build")
  expect(run).not.toHaveBeenCalled()
  for (const args of [
    ["app", "dev", "clean"],
    ["app", "function", "build"],
    ["app", "deploy", "--help"]
  ]) {
    await runShopify(args, app, run)
    expect(run).toHaveBeenLastCalledWith(args)
  }
  expect(existsSync(join(app, ".cache"))).toBe(false)
})

it("packages the selected app's proxy and token destination together", async () => {
  const app = workspace()
  const extension = "extensions/bundle-offer-settings"
  for (const dir of ["src", "locales"]) {
    mkdirSync(join(app, extension, dir), { recursive: true })
  }
  writeFileSync(join(app, extension, "src/index.tsx"), "<BundleOfferSettings api={shopify} />")
  writeFileSync(join(app, block), '<a href="/apps/merchant-kit/subscribe">Subscribe</a>')
  const config = join(app, "shopify.app.other.toml")
  writeFileSync(
    config,
    'application_url = "https://offers.example.org/home"\n[app_proxy]\nprefix="apps"\nsubpath="alerts"'
  )
  await runShopify(["app", "build", "--config=other"], app, async (args) => {
    expect(read(staged(args), block)).toContain("/apps/alerts/subscribe")
    expect(read(staged(args), extension + "/src/index.tsx")).toContain('workerOrigin="https://offers.example.org"')
    return 0
  })
  writeFileSync(config, 'application_url = "http://offers.example.org"')
  await expect(runShopify(["app", "build", "--config=other"], app, vi.fn())).rejects.toThrow("HTTPS")
})
