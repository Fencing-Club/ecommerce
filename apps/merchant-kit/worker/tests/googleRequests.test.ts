import { afterEach, expect, it, vi } from "vitest"
import { accessFor, exchangeCode, googleRequest, revokeToken } from "../src/google"

const client = { GOOGLE_CLIENT_ID: "example", GOOGLE_CLIENT_SECRET: "example" }

afterEach(() => {
  vi.unstubAllGlobals()
})

it.each([301, 302, 303, 307, 308])("stops Google requests at a %i without forwarding credentials", async (status) => {
  const request = vi.fn<typeof fetch>(() =>
    Promise.resolve(
      Response.json(
        { error: "invalid_grant" },
        {
          status,
          headers: { location: "https://other.example/" }
        }
      )
    )
  )
  vi.stubGlobal("fetch", request)
  const operations = [
    () => exchangeCode(client, "code", "https://app.example/google/callback", "verifier", "merchant"),
    () => accessFor(client, "refresh"),
    () => googleRequest("access", "https://merchantapi.googleapis.com/accounts/v1/accounts"),
    () => googleRequest("access", "https://searchconsole.googleapis.com/v1/urlInspection/index:inspect", {}),
    () => revokeToken("refresh")
  ]
  for (const run of operations) {
    request.mockClear()
    await expect(run()).rejects.toMatchObject({ status, message: expect.stringContaining("Unexpected redirect") })
    expect(request).toHaveBeenCalledExactlyOnceWith(
      expect.stringMatching(/^https:\/\/[a-z0-9]+\.googleapis\.com\//),
      expect.objectContaining({ redirect: "manual" })
    )
  }
})
