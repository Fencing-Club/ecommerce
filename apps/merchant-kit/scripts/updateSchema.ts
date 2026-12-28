import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { writeFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { inventory, version, sha256 } from "../schema/inventory.ts"
import { changes, checkSchema, definitions } from "./schemaInventory.ts"
function writeInventory(release: string, digest: string, next: Record<string, string>) {
  const hash = (text: string) => createHash("sha256").update(text).digest("hex")
  const file = (path: string) => new URL("../" + path, import.meta.url)
  const source = [
    "// Generated from Schema.org current HTTPS JSON-LD. See docs/structured-data-issues.md.",
    "export const version = " + JSON.stringify(release),
    "export const sha256 = " + JSON.stringify(digest),
    'export const fingerprint = "' + hash(JSON.stringify([release, digest, next])) + '"',
    "export const inventory = {"
  ]
  const entries = Object.entries(next)
  for (const [i, [name, value]] of entries.entries()) {
    source.push(
      "  " +
        (/^[a-zA-Z]/.test(name) ? name : JSON.stringify(name)) +
        ": " +
        JSON.stringify(value) +
        (i === entries.length - 1 ? "" : ",")
    )
  }
  const target = file("schema/inventory.ts")
  const vp = new URL("bin/vp", import.meta.resolve("vite-plus/package.json"))
  const formatted = execFileSync(process.execPath, [fileURLToPath(vp), "fmt", "--stdin-filepath=schema/inventory.ts"], {
    cwd: file("."),
    input: source.join("\n") + "\n} as const\n"
  })
  writeFileSync(target, formatted)
}

class DownloadError extends Error {}

async function download(request: typeof fetch, url: string) {
  try {
    const response = await request(url, { redirect: "error", signal: AbortSignal.timeout(15000) })
    if (!response.ok) {
      throw new Error("HTTP " + response.status)
    }
    return await response.text()
  } catch (cause) {
    throw new DownloadError("Couldn't fetch " + url + " (" + String(cause) + ")", { cause })
  }
}

export async function latestVocabulary(request: typeof fetch) {
  const index: unknown = JSON.parse(
    await download(request, "https://raw.githubusercontent.com/schemaorg/schemaorg/main/versions.json")
  )
  if (
    !index ||
    typeof index !== "object" ||
    !("schemaversion" in index) ||
    typeof index.schemaversion !== "string" ||
    !/^\d{1,4}\.\d{1,4}$/.test(index.schemaversion) ||
    !("releaseLog" in index) ||
    !index.releaseLog ||
    typeof index.releaseLog !== "object" ||
    !Object.hasOwn(index.releaseLog, index.schemaversion)
  ) {
    throw new Error("Invalid Schema.org release index")
  }
  const release = index.schemaversion
  const [major, minor] = release.split(".").map(Number)
  const [currentMajor, currentMinor] = version.split(".").map(Number)
  if (major < currentMajor || (major === currentMajor && minor < currentMinor)) {
    throw new Error("Refusing to downgrade Schema.org to " + release)
  }
  const body = await download(
    request,
    "https://schema.org/version/" + release + "/schemaorg-current-https.jsonld"
  ).catch((error: unknown) => {
    if (release !== version) {
      throw new Error("Schema.org " + release + " is available but the release file could not be downloaded.", {
        cause: error
      })
    }
    throw error
  })
  const digest = createHash("sha256").update(body).digest("hex")
  if (release === version) {
    if (digest !== sha256) {
      throw new Error("The published Schema.org " + release + " checksum changed. Review the release before updating.")
    }
    return
  }
  const terms = definitions(JSON.parse(body))
  return { release, digest, terms }
}

export async function checkPublishedSchema(request: typeof fetch, warn?: (message: string) => void) {
  checkSchema()
  const update = await latestVocabulary(request).catch((error: unknown) => {
    if (warn && error instanceof DownloadError) {
      warn(error.message + ". Using the reviewed local Schema.org " + version + " inventory.")
      return
    }
    throw error
  })
  if (update) {
    const diff = changes(inventory, update.terms)
    throw new Error(
      [
        "Schema.org " +
          update.release +
          " is available. This build uses " +
          version +
          ". Run node scripts/updateSchema.ts --update in Merchant Kit and review the changes.",
        ...diff
      ].join("\n")
    )
  }
}

if (import.meta.main) {
  const [command] = process.argv.slice(2)
  if (command === "--check") {
    await checkPublishedSchema(fetch)
    process.stdout.write("Schema.org " + version + " matches the published release.\n")
  } else if (command === "--update") {
    const update = await latestVocabulary(fetch)
    if (update) {
      process.stdout.write("Schema.org " + version + " -> " + update.release + "\n")
      for (const line of changes(inventory, update.terms)) {
        process.stdout.write(line + "\n")
      }
      writeInventory(update.release, update.digest, update.terms)
    } else {
      process.stdout.write("Schema.org " + version + " matches the published release.\n")
    }
  } else {
    throw new Error("Expected --check or --update")
  }
}
