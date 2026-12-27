import { afterEach, describe, it, expect, vi } from "vitest"
import { handle } from "../src/index"
import { adminCall, otherShop, shop, testEnv } from "./fakes"

const first = {
  id: "a",
  text: "{return_days}-day returns",
  detail: "",
  enabled: true,
  link: "",
  icon: "truck",
  places: ["product"],
  countries: [],
  startsAt: null,
  endsAt: null,
  translations: {}
}
const list = { version: 1, signals: [first] }
const path = "/trust-signals"
const init = { method: "PUT", body: { digest: null, list } }
afterEach(() => vi.unstubAllGlobals())

describe("trust signals endpoint", () => {
  it("refuses unsigned, malformed, duplicate and oversized submissions before calling Shopify", async () => {
    const env = await testEnv()
    const fetch = vi.fn<typeof globalThis.fetch>()
    vi.stubGlobal("fetch", fetch)
    expect((await handle(new Request("https://worker.test/api/trust-signals", { method: "PUT" }), env)).status).toBe(
      401
    )
    expect((await adminCall(env, path)).status).toBe(405)
    for (const signals of [
      [first, first],
      [{ ...first, link: "//example.org" }],
      [{ ...first, places: ["next"] }],
      [{ ...first, unknown: true }],
      Array.from({ length: 31 }, (_, i) => ({ ...first, id: String(i) }))
    ]) {
      expect(
        (
          await adminCall(env, path, {
            method: "PUT",
            body: { digest: null, list: { version: 1, signals } }
          })
        ).status
      ).toBe(400)
    }
    const oversized = await adminCall(env, path, {
      method: "PUT",
      body: { ...init.body, padding: "a".repeat(2_000_000) }
    })
    expect(oversized.status).toBe(413)
    expect(fetch).not.toHaveBeenCalled()
  })
  it("uses the signed shop and staff token, ignores a supplied owner, and recovers a lost response without rewriting", async () => {
    const env = await testEnv()
    let writes = 0
    const fetch = vi.fn<(url: string, options: RequestInit) => Response>((url, options) => {
      expect(new URL(url).hostname).toBe(otherShop)
      if (url.endsWith("/access_token")) {
        return Response.json({ access_token: "staff" })
      }
      expect(new Headers(options.headers).get("x-shopify-access-token")).toBe("staff")
      const request = JSON.parse(String(options.body))
      if (request.query.includes("TrustSignalOwner")) {
        return Response.json({
          data: {
            shop: {
              id: "shop-2",
              current: writes ? { jsonValue: list, compareDigest: "next" } : null
            }
          }
        })
      }
      expect(request.variables.metafields).toMatchObject([
        { ownerId: "shop-2", key: "trust_signals", namespace: "$app", compareDigest: null }
      ])
      writes++
      return Response.json({
        data: { metafieldsSet: { userErrors: [], metafields: [{ compareDigest: "next" }] } }
      })
    })
    vi.stubGlobal("fetch", fetch)
    for (let attempt = 0; attempt < 2; attempt++) {
      const response = await adminCall(env, path, { method: "PUT", body: { ...init.body, ownerId: shop } }, otherShop)
      expect(await response.json()).toEqual({ digest: "next" })
    }
    expect(String(fetch.mock.calls[0][1].body)).toContain("online-access-token")
    expect(writes).toBe(1)
    expect(env.TOKENS.values.size).toBe(1)
  })
  it("reports the shop's actual JSON limit without retrying an oversized write", async () => {
    const env = await testEnv()
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(Response.json({ access_token: "staff" }))
      .mockResolvedValueOnce(Response.json({ data: { shop: { id: "shop-1", current: null } } }))
      .mockResolvedValueOnce(
        Response.json({
          data: {
            metafieldsSet: { metafields: null, userErrors: [{ code: "TOO_LONG", message: "Value is too long" }] }
          }
        })
      )
    vi.stubGlobal("fetch", fetch)
    const response = await adminCall(env, path, init)
    expect(response.status).toBe(413)
    expect(await response.json()).toEqual({ error: "too-large" })
    expect(fetch).toHaveBeenCalledTimes(3)
  })

  it("keeps conflicts and insufficient permissions separate from retryable failures", async () => {
    const env = await testEnv()
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 403 }))
      .mockResolvedValueOnce(Response.json({ access_token: "staff" }))
      .mockResolvedValueOnce(
        Response.json({
          data: {
            shop: {
              id: "shop-1",
              current: { jsonValue: { version: 1, signals: [] }, compareDigest: "other" }
            }
          }
        })
      )
      .mockResolvedValueOnce(Response.json({ access_token: "staff" }))
      .mockResolvedValueOnce(Response.json({ errors: [{ message: "ACCESS_DENIED" }] }))
      .mockResolvedValueOnce(Response.json({}, { status: 503 }))
    vi.stubGlobal("fetch", fetch)
    for (const status of [403, 409, 403, 502]) {
      expect((await adminCall(env, path, init)).status).toBe(status)
    }
    expect(fetch).toHaveBeenCalledTimes(6)
  })
})
