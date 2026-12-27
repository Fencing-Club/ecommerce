import { expect, it } from "vitest"
import { version } from "../schema/inventory"
import { latestVocabulary, checkPublishedSchema } from "../scripts/updateSchema"

const major = Number(version.split(".")[0])
const future = String(major + 1) + ".0"
const releaseIndex = (release: string) =>
  Response.json({ schemaversion: release, releaseLog: { [release]: "2026-01-01" } })

it("uses the versioned current vocabulary and reports a new release", async () => {
  const requests: string[] = []
  const graph = ["Thing", "Product", "Organization", "hasVariant", "MemberProgram", "InStock", "NewTerm"].map(
    (name) => ({ "@id": "schema:" + name, "@type": "rdfs:Class" })
  )
  const update = await latestVocabulary(async (url) => {
    requests.push(String(url))
    return requests.length === 1
      ? releaseIndex(future)
      : Response.json({ "@context": { schema: "https://schema.org/" }, "@graph": graph })
  })
  expect(requests).toEqual([
    "https://raw.githubusercontent.com/schemaorg/schemaorg/main/versions.json",
    "https://schema.org/version/" + future + "/schemaorg-current-https.jsonld"
  ])
  expect(update?.release).toBe(future)
  expect(update?.terms).toHaveProperty("NewTerm")
  expect(update?.digest).toMatch(/^[0-9a-f]{64}$/)
})
it("rejects silent replacements of the pinned release", async () => {
  await expect(
    latestVocabulary(async (url) =>
      String(url).endsWith("versions.json") ? releaseIndex(version) : new Response("changed")
    )
  ).rejects.toThrow("checksum changed")
})
it("rejects invalid releases, downgrades and download failures", async () => {
  await expect(latestVocabulary(async () => releaseIndex("../latest"))).rejects.toThrow("Invalid")
  await expect(latestVocabulary(async () => releaseIndex("1.0"))).rejects.toThrow("downgrade")
  await expect(latestVocabulary(async () => new Response(null, { status: 503 }))).rejects.toThrow("503")
})

it("fails the build for confirmed changes even when offline builds are allowed", async () => {
  const warnings: string[] = []
  const graph = ["Thing", "Product", "Organization", "hasVariant", "MemberProgram", "InStock", "NewTerm"].map(
    (name) => ({ "@id": "schema:" + name, "@type": "rdfs:Class" })
  )
  await expect(
    checkPublishedSchema(
      async (url) =>
        String(url).endsWith("versions.json")
          ? releaseIndex(future)
          : Response.json({ "@context": { schema: "https://schema.org/" }, "@graph": graph }),
      (message) => warnings.push(message)
    )
  ).rejects.toThrow("Added NewTerm")
  expect(warnings).toEqual([])
})
it("allows an offline production build with a warning but never reports a successful online check", async () => {
  const offline = async () => new Response(null, { status: 503 })
  const warnings: string[] = []
  await expect(checkPublishedSchema(offline)).rejects.toThrow("503")
  await checkPublishedSchema(offline, (message) => warnings.push(message))
  expect(warnings).toEqual([expect.stringContaining("Using the reviewed local Schema.org")])
})
