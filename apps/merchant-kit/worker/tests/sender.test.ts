import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { sendBatch, delayedFeatures } from "../src/resend"
import { shopSender } from "../src/sender"
import { adminCall, fakeWorld, shop, otherShop, testEnv } from "./fakes"

let env: Awaited<ReturnType<typeof testEnv>>
let world: ReturnType<typeof fakeWorld>

beforeEach(async () => {
  env = await testEnv([shop, otherShop])
  world = fakeWorld()
  vi.stubGlobal("fetch", world.fetch)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

const addDomain = (domain: unknown, forShop?: string) =>
  adminCall(env, "/sender", { method: "POST", body: { domain } }, forShop)

const status = async () => (await adminCall(env, "/sender")).json()

describe("a shop's sending domain", () => {
  it("has none to start with", async () => {
    expect(await status()).toBeNull()
  })

  it("is added to Resend with tracking off, and gives the DNS records to add", async () => {
    const response = await addDomain(" HTTPS://Mail.Fencing.Test/ ")
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({
      sender: { domain: "mail.fencing.test", verified: false, fromName: "", mailbox: "alerts" },
      status: "not_started",
      records: [expect.objectContaining({ type: "TXT", name: "resend._domainkey" })]
    })
    expect([...world.state.domains.values()]).toEqual([{ name: "mail.fencing.test", status: "not_started" }])
  })

  it.each(["localhost", "fencing-test.myshopify.com", "merchant.workers.dev", "no-dot", "192.168.0.1", 42])(
    "refuses %s",
    async (domain) => {
      const response = await addDomain(domain)
      expect(response.status).toBe(400)
      expect(await response.json()).toEqual({ error: "invalid-domain" })
    }
  )

  it("can't be a domain another shop holds", async () => {
    await addDomain("fencing.test")
    const response = await addDomain("fencing.test", otherShop)
    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({ error: "domain-taken" })
  })

  it("can't adopt a domain already in Resend that the app didn't add", async () => {
    world.state.domains.set("outside", { name: "fencing.test", status: "verified" })
    expect(await (await addDomain("fencing.test")).json()).toEqual({ error: "domain-taken" })
  })

  it("is one per shop", async () => {
    await addDomain("fencing.test")
    expect(await (await addDomain("other.test")).json()).toEqual({ error: "has-domain" })
  })

  it("is verified once Resend finds its records", async () => {
    await addDomain("fencing.test")
    for (const domain of world.state.domains.values()) {
      domain.status = "verified"
    }
    const response = await adminCall(env, "/sender/verify", { method: "POST" })
    expect(await response.json()).toMatchObject({ sender: { verified: true }, status: "verified" })
  })

  it("sends as the name and mailbox staff set", async () => {
    await addDomain("fencing.test")
    const response = await adminCall(env, "/sender", {
      method: "PUT",
      body: { fromName: " Fencing Club ", mailbox: "Restock" }
    })
    expect(await response.json()).toMatchObject({ fromName: "Fencing Club", mailbox: "restock" })
  })

  it.each([
    ["a name with angle brackets", { fromName: "<Club>", mailbox: "alerts" }],
    ["a mailbox with a space", { fromName: "Club", mailbox: "back in stock" }],
    ["no mailbox", { fromName: "Club" }]
  ])("refuses %s", async (_, body) => {
    await addDomain("fencing.test")
    const response = await adminCall(env, "/sender", { method: "PUT", body })
    expect(await response.json()).toEqual({ error: "invalid-address" })
  })

  it("is removed from Resend too, which frees it for another shop", async () => {
    await addDomain("fencing.test")
    expect((await adminCall(env, "/sender", { method: "DELETE" })).status).toBe(204)
    expect(await status()).toBeNull()
    expect(world.state.domains.size).toBe(0)
    expect((await addDomain("fencing.test", otherShop)).status).toBe(200)
  })

  it("is forgotten once Resend no longer has it, so the shop can add it again", async () => {
    await addDomain("fencing.test")
    world.state.domains.clear()
    expect(await status()).toBeNull()
    expect((await addDomain("fencing.test")).status).toBe(200)
  })

  it("can't be verified or named before it's added", async () => {
    expect(await (await adminCall(env, "/sender/verify", { method: "POST" })).json()).toEqual({ error: "no-domain" })
    const named = await adminCall(env, "/sender", { method: "PUT", body: { fromName: "Club", mailbox: "alerts" } })
    expect(await named.json()).toEqual({ error: "no-domain" })
  })
})

it("normalizes international names, permits siblings and rejects userinfo and network paths", async () => {
  const answer = await addDomain("École.example")
  expect((await answer.json()).sender.domain).toBe("xn--cole-9oa.example")
  expect((await addDomain("mail.école.example", otherShop)).status).toBe(200)
})
it.each([
  "shop@example.com",
  "example.com:443",
  "example.com/path",
  "https://example.com?foo",
  "example.com#fragment",
  "x\\example.com"
])("rejects %s", async (input) => {
  expect((await addDomain(input)).status).toBe(400)
})
it("checks owner authority before reading sender records or changing them", async () => {
  world.state.owner = false
  for (const [method, path] of [
    ["GET", ""],
    ["POST", ""],
    ["POST", "/verify"],
    ["DELETE", ""],
    ["PUT", ""],
    ["GET", "/readiness"],
    ["PUT", "/branding"]
  ]) {
    expect((await adminCall(env, "/sender" + path, { method })).status).toBe(403)
  }
  expect(world.state.domains.size).toBe(0)
})
it("keeps one provider claim during concurrent creation and refreshes drift before the next delivery", async () => {
  const attempts = await Promise.all([addDomain("shop.example"), addDomain("shop.example", otherShop)])
  expect(attempts.map((r) => r.status).sort()).toEqual([200, 409])
  const owner = attempts[0].ok ? shop : otherShop
  const sibling = owner === shop ? otherShop : shop
  expect((await addDomain("other.example", sibling)).status).toBe(200)
  for (const entry of world.state.domains.values()) {
    entry.status = "verified"
  }
  expect((await shopSender(env, owner))?.verified).toBe(true)
  for (const entry of world.state.domains.values()) {
    if (entry.name === "shop.example") {
      entry.status = "failed"
    }
  }
  expect((await shopSender(env, owner))?.verified).toBe(false)
  expect((await shopSender(env, sibling))?.verified).toBe(true)
})
it("never verifies, renames or deletes a mismatched provider record", async () => {
  await addDomain("shop.example")
  for (const record of world.state.domains.values()) {
    record.name = "wrong.example"
    record.status = "verified"
  }
  for (const [method, path] of [
    ["GET", ""],
    ["POST", "/verify"],
    ["PUT", ""],
    ["DELETE", ""]
  ]) {
    const response = await adminCall(env, "/sender" + path, {
      method,
      ...(method === "PUT" ? { body: { fromName: "Name", mailbox: "sales" } } : {})
    })
    expect(response.status).toBe(409)
  }
  expect(world.state.domains.size).toBe(1)
})
it("requires a new claim after an abandoned provider entry disappears", async () => {
  await addDomain("old.example")
  env.DATA.sqlite.prepare("update senders set created_at=? where shop=?").run(1, shop)
  expect((await addDomain("old.example", otherShop)).status).toBe(409)
  world.state.domains.clear()
  const replacement = await addDomain("old.example", otherShop)
  expect((await replacement.json()).sender.verified).toBe(false)
  expect(await status()).toBeNull()
})
it("isolates volume limits and repeated outages by shop and message type", async () => {
  const mail = { from: "Test <store@example.com>", to: "owner@example.com", subject: "Test", html: "<p>Example</p>" }
  await sendBatch(
    env,
    shop,
    "test",
    Array.from({ length: 10 }, () => mail),
    "first"
  )
  await expect(sendBatch(env, shop, "test", [mail], "second")).rejects.toMatchObject({ status: 429 })
  world.state.resendStatus = 503
  for (let i = 0; i < 5; i++) {
    await expect(sendBatch(env, shop, "restock", [mail], String(i))).rejects.toMatchObject({ status: 503 })
  }
  world.state.resendStatus = null
  expect(await delayedFeatures(env, shop)).toEqual(["restock", "test"])
  expect(await delayedFeatures(env, shop, Date.now() + 61000)).toEqual([])
  await expect(sendBatch(env, shop, "restock", [mail], "another")).rejects.toMatchObject({ status: 429 })
  expect(await sendBatch(env, otherShop, "restock", [mail], "other")).toHaveLength(1)
  expect(await sendBatch(env, shop, "vacation", [mail], "order")).toHaveLength(1)
})
