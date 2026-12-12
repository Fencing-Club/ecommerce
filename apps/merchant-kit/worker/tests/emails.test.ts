import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { handle } from "../src/index"
import { adminCall, fakeWorld, otherShop, testEnv, variant } from "./fakes"

let env: Awaited<ReturnType<typeof testEnv>>
let world: ReturnType<typeof fakeWorld>

beforeEach(async () => {
  env = await testEnv()
  world = fakeWorld()
  world.state.variants.set("gid://shopify/ProductVariant/11", variant(11, { productTitle: "Mask <Pro> & Bib" }))
  vi.stubGlobal("fetch", world.fetch)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

const template = (path = "") => adminCall(env, `/templates/back-in-stock${path}`)

const save = (subject: string, html: string) =>
  adminCall(env, "/templates/back-in-stock", { method: "PUT", body: { subject, html } })

const preview = async (body: Record<string, unknown>) =>
  adminCall(env, "/templates/back-in-stock/preview", { method: "POST", body })

describe("an email's template", () => {
  it("is the app's default until the shop saves its own", async () => {
    const answer = await (await template()).json()
    expect(answer.custom).toBe(false)
    expect(answer.canSend).toBe(false)
    expect(answer.template).toEqual(answer.default)
    expect(answer.template.subject).toBe("It’s back: {{ product.title }}")
  })

  it("keeps the shop's own once saved", async () => {
    expect((await save("Back: {{ product.title }}", "<p>Hi</p>")).status).toBe(204)
    const answer = await (await template()).json()
    expect(answer).toMatchObject({
      custom: true,
      template: { subject: "Back: {{ product.title }}", html: "<p>Hi</p>" }
    })
    expect(answer.default.subject).toBe("It’s back: {{ product.title }}")
  })

  it("goes back to the default when reset", async () => {
    await save("Back", "<p>Hi</p>")
    expect((await adminCall(env, "/templates/back-in-stock", { method: "DELETE" })).status).toBe(204)
    expect(await (await template()).json()).toMatchObject({ custom: false })
  })

  it("says where a Liquid mistake is, and keeps the template it had", async () => {
    await save("Back", "<p>Hi</p>")
    const response = await save("Back", "<p>Hi</p>\n<p>{% if product.title %}</p>")
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({
      error: "liquid",
      part: "html",
      line: 2,
      column: 4,
      message: "tag {% if product.title %} not closed"
    })
    expect(await (await template()).json()).toMatchObject({ template: { html: "<p>Hi</p>" } })
  })

  it("refuses a filter Liquid doesn't know rather than dropping it", async () => {
    const response = await save("{{ product.title | shout }}", "<p>Hi</p>")
    expect(await response.json()).toMatchObject({ error: "liquid", part: "subject", line: 1 })
  })

  it("refuses a template too long to keep", async () => {
    const response = await save("Back", "x".repeat(100_001))
    expect(await response.json()).toMatchObject({ error: "too-long" })
  })

  it("refuses a body that isn't text", async () => {
    const response = await adminCall(env, "/templates/back-in-stock", { method: "PUT", body: { subject: "Back" } })
    expect(response.status).toBe(400)
  })

  it("is unknown for an email the app doesn't send", async () => {
    expect((await adminCall(env, "/templates/welcome")).status).toBe(404)
  })

  it("is only for the admin of a shop", async () => {
    const anonymous = await handle(new Request("https://worker.test/api/templates/back-in-stock"), env)
    expect(anonymous.status).toBe(401)
  })

  it("is each shop's own", async () => {
    await save("Ours", "<p>Ours</p>")
    const other = await adminCall(env, "/templates/back-in-stock", {}, otherShop)
    expect(await other.json()).toMatchObject({ custom: false })
  })
})

describe("previewing an email", () => {
  it("renders a draft with the product staff picked, as Shopify has it now", async () => {
    const response = await preview({
      subject: "{{ product.title }} is back",
      html: '<h1>{{ product.title }}</h1><p>{{ variant.price | money }}</p><a href="{{ variant.url }}">Buy</a>',
      variantId: "gid://shopify/ProductVariant/11"
    })
    expect(await response.json()).toEqual({
      subject: "Mask <Pro> & Bib is back",
      html: '<h1>Mask &lt;Pro&gt; &amp; Bib</h1><p>$45.00</p><a href="https://fencing.test/products/item-11?variant=11">Buy</a>',
      from: null
    })
  })

  it("renders with sample values until staff pick a product", async () => {
    const response = await preview({ subject: "{{ product.title }}", html: "{{ shop.name }} {{ variant.title }}" })
    expect(await response.json()).toEqual({ subject: "Sample product", html: "Fencing Test Medium", from: null })
  })

  it("leaves HTML in place when the template asks for it raw", async () => {
    const response = await preview({ subject: "x", html: "{{ product.title | raw }}", variantId: 11 })
    expect((await response.json()).html).toBe("Mask <Pro> & Bib")
  })

  it("says where a draft's Liquid mistake is", async () => {
    const response = await preview({ subject: "{{ product.title", html: "" })
    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({ error: "liquid", part: "subject", line: 1, column: 1 })
  })

  it("renders the default email", async () => {
    const { default: defaults } = await (await template()).json()
    const response = await preview({ ...defaults, variantId: 11 })
    const rendered = await response.json()
    expect(rendered.subject).toBe("It’s back: Mask <Pro> & Bib")
    expect(rendered.html).toContain('alt="Mask &lt;Pro&gt; &amp; Bib"')
    expect(rendered.html).toContain("https://cdn.test/sword.jpg")
  })
})

describe("sending a test email", () => {
  const sendTest = () =>
    adminCall(env, "/templates/back-in-stock/test", {
      method: "POST",
      body: { subject: "Test: {{ product.title }}", html: "<p>{{ shop.name }}</p>", variantId: 11 }
    })

  it("needs a verified sending domain", async () => {
    expect(await (await sendTest()).json()).toEqual({ error: "no-domain" })
    await adminCall(env, "/sender", { method: "POST", body: { domain: "fencing.test" } })
    const response = await sendTest()
    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({ error: "unverified" })
    expect(world.state.sent).toEqual([])
  })

  it("sends the draft to the shop owner from the shop's domain", async () => {
    await adminCall(env, "/sender", { method: "POST", body: { domain: "fencing.test" } })
    for (const domain of world.state.domains.values()) {
      domain.status = "verified"
    }
    await adminCall(env, "/sender")
    const response = await sendTest()
    expect(await response.json()).toEqual({ to: "owner@fencing.test" })
    expect(world.state.sent).toEqual([
      expect.objectContaining({
        from: '"Fencing Test" <alerts@fencing.test>',
        to: ["owner@fencing.test"],
        subject: "Test: Mask <Pro> & Bib",
        html: "<p>Fencing Test</p>"
      })
    ])
  })
})

describe("the editor's view of sending", () => {
  it("shows who the email comes from once the shop has a sending domain", async () => {
    await adminCall(env, "/sender", { method: "POST", body: { domain: "fencing.test" } })
    const response = await preview({ subject: "Back", html: "<p>Back</p>" })
    expect((await response.json()).from).toBe('"Fencing Test" <alerts@fencing.test>')
  })

  it("says the shop can send once its domain is verified", async () => {
    await adminCall(env, "/sender", { method: "POST", body: { domain: "fencing.test" } })
    for (const domain of world.state.domains.values()) {
      domain.status = "verified"
    }
    await adminCall(env, "/sender")
    expect(await (await template()).json()).toMatchObject({ canSend: true })
  })
})

describe("the vacation email", () => {
  const previewVacation = async (html: string) =>
    (await adminCall(env, "/templates/vacation/preview", { method: "POST", body: { subject: "x", html } })).json()

  it("previews a sample order with the store's vacation dates", async () => {
    world.state.vacation = { version: 1, startsOn: "2026-12-24", endsOn: "2027-01-04", shipsOn: "2027-01-06" }
    const answer = await previewVacation(
      "{{ customer.first_name }} {{ order.name }} {{ order.total_price | money }} {{ vacation.starts_on }} {{ vacation.ships_on }}"
    )
    expect(answer.html).toBe("Alex #1001 $48.00 2026-12-24 2027-01-06")
  })

  it("previews with dates a week out when the store has no vacation", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-12T20:00:00Z"), toFake: ["Date"] })
    const answer = await previewVacation("{{ vacation.starts_on }} {{ vacation.ends_on }} {{ vacation.ships_on }}")
    vi.useRealTimers()
    expect(answer.html).toBe("2026-12-19 2026-12-30 2026-12-31")
  })

  it("renders its default template", async () => {
    world.state.vacation = { version: 1, startsOn: "2026-12-24", endsOn: "2027-01-04", shipsOn: "2027-01-06" }
    const { template } = await (await adminCall(env, "/templates/vacation")).json()
    const answer = await (
      await adminCall(env, "/templates/vacation/preview", { method: "POST", body: template })
    ).json()
    expect(answer.subject).toMatch(/^Your order #1001 ships /)
    expect(answer.html).toContain("Thanks for your order, Alex.")
  })
})
