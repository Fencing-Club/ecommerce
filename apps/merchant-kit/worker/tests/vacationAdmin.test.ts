import { afterEach, describe, it, expect, vi } from "vitest"
import { emptyDraft } from "../../shared/vacationDraft"
import { adminCall, shop, testEnv } from "./fakes"

const day = "2027-03-14"
const draft = { ...emptyDraft, startsOn: day, endsOn: day, shipsOn: "2027-03-15" }
const input = { action: "save", draft, timeZone: "America/Los_Angeles", today: day, digest: null }
const saved = { version: 1, ...draft, timeZone: input.timeZone, notice: { daysBefore: 7, message: "", link: "" } }
async function session(
  options: {
    denied?: boolean
    expired?: boolean
    wrongShop?: boolean
    failRule?: boolean
    existing?: boolean
    stale?: boolean
  } = {}
) {
  vi.useFakeTimers({ toFake: ["Date"] })
  vi.setSystemTime(new Date("2027-03-15T06:59:59Z"))
  const env = await testEnv([shop])
  const calls: string[] = []
  const tokenTypes: string[] = []
  const writes: unknown[] = []
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (url === `https://${shop}/admin/oauth/access_token`) {
      tokenTypes.push(new URLSearchParams(String(init.body)).get("requested_token_type") ?? "")
      return options.expired
        ? new Response(null, { status: 403 })
        : Response.json({
            access_token: "staff",
            associated_user_scope: options.denied
              ? "read_products"
              : "read_orders,write_validations,write_delivery_customizations"
          })
    }
    const body = JSON.parse(String(init.body))
    expect(new Headers(init.headers).get("x-shopify-access-token")).toBe("staff")
    const op = body.query.match(/(?:query|mutation) (\w+)/)?.[1]
    calls.push(op)
    if (op !== "VacationSettings") {
      writes.push(body.variables)
    }
    const noErrors = { userErrors: [] }
    return Response.json({
      data: {
        shop: {
          id: "shop-id",
          myshopifyDomain: options.wrongShop ? "other.myshopify.com" : shop,
          ianaTimezone: input.timeZone,
          vacation: options.existing ? { jsonValue: saved, compareDigest: "original" } : null
        },
        deliveryPromiseSettings: { deliveryDatesEnabled: false },
        shopifyFunctions: { nodes: [] },
        validations: { nodes: [] },
        deliveryCustomizations: { nodes: [] },
        deliveryCustomizationCreate: noErrors,
        validationCreate: options.failRule ? { userErrors: [{ message: "rule failed" }] } : noErrors,
        metafieldsSet: options.stale ? { userErrors: [{ code: "STALE_OBJECT", message: "changed" }] } : noErrors,
        metafieldsDelete: noErrors
      }
    })
  })
  return {
    calls,
    tokenTypes,
    writes,
    save: (body: unknown) => adminCall(env, "/vacation/schedule", { method: "PUT", body }),
    history: () => adminCall(env, "/vacation/emails?startsOn=" + day)
  }
}
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})
describe("Vacation staff writes", () => {
  it("prepares checkout before publishing, binds the owner and guards against concurrent creation", async () => {
    const s = await session()
    expect((await s.save({ ...input, shopId: "other" })).status).toBe(200)
    expect(s.tokenTypes).toEqual(["urn:shopify:params:oauth:token-type:online-access-token"])
    expect(s.calls).toEqual(["VacationSettings", "CreateShipDates", "SetVacation"])
    expect(s.writes[1]).toMatchObject({
      metafields: [{ ownerId: "shop-id", compareDigest: null, value: expect.stringContaining("America/Los_Angeles") }]
    })
  })
  it("doesn't publish on failed setup or unconfirmed pause", async () => {
    const s = await session({ failRule: true })
    const pause = { ...input, draft: { ...draft, orders: "pause" } }
    expect((await s.save(pause)).status).toBe(422)
    expect((await s.save({ ...pause, confirmPause: true })).status).toBe(503)
    expect(s.calls).not.toContain("SetVacation")
  })
  it("rejects invalid edits without writes", async () => {
    const s = await session()
    for (const edit of [
      { orders: "unknown" },
      { email: 1 },
      { link: "javascript:foo" },
      { link: "//other.example" },
      { link: "/\\other" },
      { message: "a".repeat(141) },
      { daysBefore: "1.1" },
      { endsOn: "2027-02-30" },
      { shipsOn: day }
    ]) {
      expect((await s.save({ ...input, draft: { ...draft, ...edit } })).status).toBe(422)
    }
    expect(s.writes).toHaveLength(0)
  })
  it("enforces the shop, time zone, date, current phase and compare digest", async () => {
    const s = await session({ existing: true })
    for (const request of [
      input,
      { ...input, digest: "original", action: "cancel" },
      { ...input, digest: "original", today: "2027-03-15" },
      { ...input, digest: "original", timeZone: "UTC" }
    ]) {
      expect((await s.save(request)).status).toBe(409)
    }
    expect(s.writes).toHaveLength(0)
    expect((await s.save({ ...input, digest: "original", action: "end" })).status).toBe(200)
    expect(s.calls.at(-1)).toBe("DeleteVacation")
    expect((await (await session({ wrongShop: true })).save(input)).status).toBe(403)
    expect((await (await session({ stale: true })).save(input)).status).toBe(409)
  })
  it("denies unavailable staff permission and order history without read_orders", async () => {
    expect((await (await session({ denied: true })).save(input)).status).toBe(403)
    expect((await (await session({ expired: true })).save(input)).status).toBe(403)
    expect((await (await session({ denied: true })).history()).status).toBe(403)
  })
})
