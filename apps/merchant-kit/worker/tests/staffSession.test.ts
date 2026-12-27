import { afterEach, expect, it, vi } from "vitest"
import { exchangeStaffToken } from "../src/staffSession"
import { idToken, shop, testEnv } from "./fakes"

afterEach(() => vi.unstubAllGlobals())
it("requests only online access with redirects disabled and never persists staff rights", async () => {
  const env = await testEnv()
  const initial = new Map(env.TOKENS.values)
  const api = vi.fn<typeof fetch>().mockResolvedValue(
    Response.json({
      access_token: "staff",
      scope: "write_orders",
      associated_user_scope: "read_inventory, read_products ,read_inventory",
      associated_user: { account_owner: false }
    })
  )
  vi.stubGlobal("fetch", api)
  const result = await exchangeStaffToken(env, { shop, idToken: idToken() })
  expect(result).toEqual({
    status: "ok",
    token: "staff",
    scopes: new Set(["read_inventory", "read_products"]),
    user: { owner: false }
  })
  expect(api).toHaveBeenCalledWith(
    "https://" + shop + "/admin/oauth/access_token",
    expect.objectContaining({ method: "POST", redirect: "manual" })
  )
  expect(new URLSearchParams(String(api.mock.calls[0][1]?.body)).get("requested_token_type")).toBe(
    "urn:shopify:params:oauth:token-type:online-access-token"
  )
  expect(env.TOKENS.values).toEqual(initial)
})
it.each([302, 307, 400, 401, 403, 429, 503])(
  "keeps a %s response distinct from granted staff access",
  async (status) => {
    const api = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status }))
    vi.stubGlobal("fetch", api)
    const expected = [400, 401, 403].includes(status) ? "denied" : "unavailable"
    expect(await exchangeStaffToken(await testEnv(), { shop, idToken: idToken() })).toEqual({ status: expected })
    expect(api).toHaveBeenCalledTimes(1)
  }
)
it("rejects broken responses, offline credentials, untrusted domains and provider failures", async () => {
  const env = await testEnv()
  const caller = { shop, idToken: idToken() }
  const api = vi.fn<typeof fetch>()
  vi.stubGlobal("fetch", api)
  expect(await exchangeStaffToken(env, { ...caller, shop: "example.org" })).toEqual({ status: "denied" })
  expect(api).not.toHaveBeenCalled()
  for (const body of [
    {},
    { access_token: " " },
    { access_token: "background", refresh_token: "refresh" },
    { access_token: "token", associated_user_scope: 1 },
    { access_token: "token", associated_user: [] }
  ]) {
    api.mockResolvedValueOnce(Response.json(body))
    expect(await exchangeStaffToken(env, caller)).toEqual({ status: "invalid" })
  }
  api.mockRejectedValueOnce(new Error("network")).mockResolvedValueOnce(new Response("not JSON"))
  expect(await exchangeStaffToken(env, caller)).toEqual({ status: "unavailable" })
  expect(await exchangeStaffToken(env, caller)).toEqual({ status: "unavailable" })
})
