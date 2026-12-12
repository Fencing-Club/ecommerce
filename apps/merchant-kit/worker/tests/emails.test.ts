import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { handle } from "../src/index"
import { adminCall, fakeWorld, otherShop, proxyCall, testEnv, variant } from "./fakes"

let env: Awaited<ReturnType<typeof testEnv>>
let world: ReturnType<typeof fakeWorld>

beforeEach(async () => {
  env = await testEnv()
  world = fakeWorld()
  world.state.variants.set("gid://shopify/ProductVariant/11", variant(11, { productTitle: "Mask <Pro> & Bib" }))
  world.state.variants.set(
    "gid://shopify/ProductVariant/12",
    variant(12, { productTitle: "Glove", title: "Default Title" })
  )
  vi.stubGlobal("fetch", world.fetch)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

const unsubscribe = '<a href="{{ unsubscribe_url }}">Unsubscribe</a>'

const template = (path = "") => adminCall(env, `/templates/back-in-stock${path}`)

const save = (subject: string, html: string, updatedAt: number | null = null) =>
  adminCall(env, "/templates/back-in-stock", { method: "PUT", body: { subject, html, updatedAt } })

const preview = async (body: Record<string, unknown>) =>
  adminCall(env, "/templates/back-in-stock/preview", { method: "POST", body })

const problems = async (response: Response) => {
  expect(response.status).toBe(422)
  const answer = await response.json()
  expect(answer.error).toBe("template")
  return answer.problems
}

const ask = (email: string, variantId: number) =>
  proxyCall(env, "/restock", {
    method: "POST",
    type: "application/json",
    body: JSON.stringify({ variant_id: variantId, email })
  })

async function verifiedDomain() {
  await adminCall(env, "/sender", { method: "POST", body: { domain: "fencing.test" } })
  for (const domain of world.state.domains.values()) {
    domain.status = "verified"
  }
  await adminCall(env, "/sender")
}

describe("an email's template", () => {
  it("is the app's default until the shop saves its own", async () => {
    const answer = await (await template()).json()
    expect(answer).toMatchObject({ custom: false, canSend: false, updatedAt: null })
    expect(answer.template).toEqual(answer.default)
    expect(answer.template.subject).toBe("It’s back: {{ product.title }}")
  })

  it("keeps the shop's own once saved, with when it was saved", async () => {
    const saved = await (await save("Back: {{ product.title }}", unsubscribe)).json()
    expect(saved).toEqual({ custom: true, updatedAt: expect.any(Number) })
    const answer = await (await template()).json()
    expect(answer).toMatchObject({
      custom: true,
      updatedAt: saved.updatedAt,
      template: { subject: "Back: {{ product.title }}", html: unsubscribe }
    })
  })

  it("goes back to the default when saved as the default", async () => {
    const { updatedAt } = await (await save("Back", unsubscribe)).json()
    const { default: defaults } = await (await template()).json()
    const answer = await (await save(defaults.subject, defaults.html, updatedAt)).json()
    expect(answer).toEqual({ custom: false, updatedAt: null })
    expect(await (await template()).json()).toMatchObject({ custom: false, updatedAt: null })
  })

  it("stops a save over a version saved since the editor opened it, then lets the next save replace it", async () => {
    await save("Theirs", unsubscribe)
    const stale = await save("Ours", unsubscribe)
    expect(stale.status).toBe(409)
    const { updatedAt } = await stale.json()
    expect(await (await template()).json()).toMatchObject({ template: { subject: "Theirs" } })
    expect((await save("Ours", unsubscribe, updatedAt)).status).toBe(200)
    expect(await (await template()).json()).toMatchObject({ template: { subject: "Ours" } })
  })

  it("names an unclosed block and where it opens, and keeps the template it had", async () => {
    await save("Back", unsubscribe)
    const response = await save("Back", `<p>Hi</p>\n<p>{% if product.title %}</p>${unsubscribe}`, null)
    expect(await problems(response)).toEqual([{ part: "html", code: "unclosed-block", name: "if", line: 2, column: 4 }])
  })

  it("names a variable the email doesn't have, in either part", async () => {
    const response = await save("{{ product.nme }}", `<p>{{ order.name }}</p>${unsubscribe}`)
    expect(await problems(response)).toEqual([
      { part: "subject", code: "unknown-variable", name: "product.nme", line: 1, column: 4 },
      { part: "html", code: "unknown-variable", name: "order", line: 1, column: 7 }
    ])
  })

  it("names filters and tags Liquid doesn't know, and ends that close nothing", async () => {
    expect(await problems(await save("{{ product.title | shout }}", unsubscribe))).toMatchObject([
      { part: "subject", code: "unknown-filter", name: "shout" }
    ])
    expect(await problems(await save("Back", `{% shout %}${unsubscribe}`))).toMatchObject([
      { part: "html", code: "unknown-tag", name: "shout" }
    ])
    expect(await problems(await save("Back", `{% endif %}${unsubscribe}`))).toMatchObject([
      { part: "html", code: "stray-end", name: "endif" }
    ])
    expect(await problems(await save("{{ product.title", unsubscribe))).toMatchObject([
      { part: "subject", code: "unclosed-output" }
    ])
  })

  it("needs a subject and a body", async () => {
    expect(await problems(await save(" ", "\n"))).toEqual([
      { part: "subject", code: "empty" },
      { part: "html", code: "empty" }
    ])
  })

  it("needs the unsubscribe link as a link in every sample", async () => {
    const missing = [{ part: "html", code: "required", name: "unsubscribe_url" }]
    expect(await problems(await save("Back", "<p>Hi</p>"))).toEqual(missing)
    expect(await problems(await save("Back", "<p>{{ unsubscribe_url }}</p>"))).toEqual(missing)
    expect(await problems(await save("Back", `<!-- ${unsubscribe} -->`))).toEqual(missing)
    const onlyWithOptions = `{% if variant.title != "Default Title" %}${unsubscribe}{% endif %}`
    expect(await problems(await save("Back", onlyWithOptions))).toEqual(missing)
  })

  it("refuses a template too long to keep", async () => {
    expect(await problems(await save("Back", "x".repeat(100_001)))).toEqual([{ part: "html", code: "too-long" }])
  })

  it("refuses a body that isn't text, and a save that doesn't say which version it replaces", async () => {
    const noBody = await adminCall(env, "/templates/back-in-stock", { method: "PUT", body: { subject: "Back" } })
    expect(noBody.status).toBe(400)
    const noVersion = await adminCall(env, "/templates/back-in-stock", {
      method: "PUT",
      body: { subject: "Back", html: unsubscribe }
    })
    expect(noVersion.status).toBe(400)
  })

  it("is unknown for an email the app doesn't send", async () => {
    expect((await adminCall(env, "/templates/welcome")).status).toBe(404)
  })

  it("is only for the admin of a shop", async () => {
    const anonymous = await handle(new Request("https://worker.test/api/templates/back-in-stock"), env)
    expect(anonymous.status).toBe(401)
  })

  it("is each shop's own", async () => {
    await save("Ours", unsubscribe)
    const other = await adminCall(env, "/templates/back-in-stock", {}, otherShop)
    expect(await other.json()).toMatchObject({ custom: false })
  })
})

describe("previewing an email", () => {
  it("renders a draft with a made-up alert from the shop, and what each variable prints", async () => {
    const response = await preview({
      subject: "{{ product.title }}",
      html: "<p>{{ shop.name }} {{ variant.title }}</p>"
    })
    const answer = await response.json()
    expect(answer).toMatchObject({
      subject: "Sample product",
      html: "<p>Fencing Test Medium</p>",
      from: null,
      to: "alex.rivera@example.com",
      source: "sample",
      snippet: "Fencing Test Medium"
    })
    expect(answer.printed).toMatchObject({
      "variant.price | money": "$45.00",
      unsubscribe_url: "https://fencing.test/apps/merchant-kit/unsubscribe",
      "variant.image": ""
    })
  })

  it("renders the sample without options", async () => {
    const answer = await (
      await preview({ subject: "x", html: "{{ variant.title }}", source: "sample-no-options" })
    ).json()
    expect(answer).toMatchObject({ html: "Default Title", source: "sample-no-options" })
  })

  it("renders with the variants shoppers asked about last, as Shopify has them now", async () => {
    await ask("first@example.com", 11)
    await ask("second@example.com", 12)
    await ask("third@example.com", 11)
    const { recent } = await (await template("/recent")).json()
    expect(recent).toEqual([
      { id: expect.stringMatching(/^request:\d+$/), label: "Mask <Pro> & Bib, Medium" },
      { id: expect.stringMatching(/^request:\d+$/), label: "Glove" }
    ])
    const answer = await (
      await preview({
        subject: "{{ product.title }} is back",
        html: '<h1>{{ product.title }}</h1><p>{{ variant.price | money }}</p><a href="{{ variant.url }}">Buy</a>',
        source: recent[0].id
      })
    ).json()
    expect(answer).toMatchObject({
      subject: "Mask <Pro> & Bib is back",
      html: '<h1>Mask &lt;Pro&gt; &amp; Bib</h1><p>$45.00</p><a href="https://fencing.test/products/item-11?variant=11">Buy</a>',
      to: "third@example.com",
      source: recent[0].id
    })
  })

  it("lists no recent data before shoppers ask", async () => {
    expect(await (await template("/recent")).json()).toEqual({ recent: [] })
  })

  it("renders with a variant staff pick, and the first sample once a source is gone", async () => {
    const picked = await (
      await preview({ subject: "x", html: "{{ product.title }}", source: "variant:gid://shopify/ProductVariant/12" })
    ).json()
    expect(picked).toMatchObject({ html: "Glove", to: "alex.rivera@example.com" })
    const gone = await (await preview({ subject: "x", html: "{{ product.title }}", source: "request:999" })).json()
    expect(gone).toMatchObject({ html: "Sample product", source: "sample" })
  })

  it("leaves HTML in place when the template asks for it raw", async () => {
    const response = await preview({
      subject: "x",
      html: "{{ product.title | raw }}",
      source: "variant:gid://shopify/ProductVariant/11"
    })
    expect((await response.json()).html).toBe("Mask <Pro> & Bib")
  })

  it("names a draft's mistakes in both parts at once", async () => {
    const response = await preview({ subject: "{{ product.title", html: "{{ product.nme }}" })
    expect(await problems(response)).toEqual([
      { part: "subject", code: "unclosed-output", line: 1, column: 1 },
      { part: "html", code: "unknown-variable", name: "product.nme", line: 1, column: 4 }
    ])
  })

  it("renders the default email with the variant's image, or the product's", async () => {
    const { default: defaults } = await (await template()).json()
    const rendered = await (await preview({ ...defaults, source: "variant:gid://shopify/ProductVariant/11" })).json()
    expect(rendered.subject).toBe("It’s back: Mask <Pro> & Bib")
    expect(rendered.html).toContain('alt="Mask &lt;Pro&gt; &amp; Bib"')
    expect(rendered.html).toContain("https://cdn.test/sword.jpg")
    expect(rendered.snippet).toMatch(/^Mask <Pro> & Bib is available again\./)
  })

  it("passes the default email's own checks", async () => {
    const { default: defaults } = await (await template()).json()
    expect((await save(defaults.subject, defaults.html)).status).toBe(200)
  })
})

describe("sending a test email", () => {
  const sendTest = (body: Record<string, unknown> = {}) =>
    adminCall(env, "/templates/back-in-stock/test", {
      method: "POST",
      body: {
        subject: "Back: {{ product.title }}",
        html: `<p>{{ shop.name }}</p>${unsubscribe}`,
        source: "variant:gid://shopify/ProductVariant/11",
        ...body
      }
    })

  it("needs a verified sending domain", async () => {
    expect(await (await sendTest()).json()).toEqual({ error: "no-domain" })
    await adminCall(env, "/sender", { method: "POST", body: { domain: "fencing.test" } })
    const response = await sendTest()
    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({ error: "unverified" })
    expect(world.state.sent).toEqual([])
  })

  it("sends the draft to the shop owner from the shop's domain, marked as a test", async () => {
    await verifiedDomain()
    const response = await sendTest()
    expect(await response.json()).toEqual({ to: "owner@fencing.test" })
    expect(world.state.sent).toEqual([
      expect.objectContaining({
        from: '"Fencing Test" <alerts@fencing.test>',
        to: ["owner@fencing.test"],
        subject: "[Test] Back: Mask <Pro> & Bib",
        html: '<p>Fencing Test</p><a href="https://fencing.test/apps/merchant-kit/unsubscribe">Unsubscribe</a>'
      })
    ])
  })

  it("sends nothing the editor couldn't save", async () => {
    await verifiedDomain()
    expect(await problems(await sendTest({ html: "<p>No way out</p>" }))).toEqual([
      { part: "html", code: "required", name: "unsubscribe_url" }
    ])
    expect(world.state.sent).toEqual([])
  })
})

describe("the editor's view of sending", () => {
  it("shows who the email comes from once the shop has a sending domain", async () => {
    await adminCall(env, "/sender", { method: "POST", body: { domain: "fencing.test" } })
    const response = await preview({ subject: "Back", html: "<p>Back</p>" })
    expect((await response.json()).from).toBe('"Fencing Test" <alerts@fencing.test>')
  })

  it("says the shop can send once its domain is verified", async () => {
    await verifiedDomain()
    expect(await (await template()).json()).toMatchObject({ canSend: true })
  })
})

describe("the vacation email", () => {
  const dates = { version: 1, startsOn: "2026-12-24", endsOn: "2027-01-04", shipsOn: "2027-01-06" }
  const previewVacation = async (html: string, source?: string) =>
    (
      await adminCall(env, "/templates/vacation/preview", {
        method: "POST",
        body: { subject: "x", html, source }
      })
    ).json()

  it("previews a made-up order with the store's vacation dates", async () => {
    world.state.vacation = dates
    const answer = await previewVacation(
      "{{ customer.first_name }} {{ order.name }} {{ order.total_price | money }} {{ vacation.starts_on }} {{ vacation.ships_on }}"
    )
    expect(answer).toMatchObject({ html: "Alex #1001 $48.00 2026-12-24 2027-01-06", to: "alex.rivera@example.com" })
  })

  it("previews with dates a week out when the store has no vacation", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-12T20:00:00Z"), toFake: ["Date"] })
    const answer = await previewVacation("{{ vacation.starts_on }} {{ vacation.ends_on }} {{ vacation.ships_on }}")
    vi.useRealTimers()
    expect(answer.html).toBe("2026-12-19 2026-12-30 2026-12-31")
  })

  it("previews with one of the store's latest orders", async () => {
    world.state.vacation = dates
    world.state.orders.set("gid://shopify/Order/7", {
      id: "gid://shopify/Order/7",
      name: "#1042",
      createdAt: "2026-12-26T02:00:00Z",
      email: "sam@example.com",
      statusPageUrl: "https://fencing.test/orders/7/status",
      requiresShipping: true,
      subtotalLineItemsQuantity: 3,
      billingAddress: null,
      shippingAddress: { firstName: "Sam" },
      totalPriceSet: { presentmentMoney: { amount: "120.50", currencyCode: "USD" } }
    })
    const { recent } = await (await adminCall(env, "/templates/vacation/recent")).json()
    expect(recent).toEqual([{ id: "order:gid://shopify/Order/7", label: "#1042, Dec 25" }])
    const answer = await previewVacation(
      "{{ customer.first_name }} {{ order.name }} {{ order.item_count }} {{ order.total_price | money }} {{ order.order_status_url }}",
      recent[0].id
    )
    expect(answer).toMatchObject({
      html: "Sam #1042 3 $120.50 https://fencing.test/orders/7/status",
      to: "sam@example.com",
      source: "order:gid://shopify/Order/7"
    })
  })

  it("renders its default template with every sample", async () => {
    world.state.vacation = dates
    const { template } = await (await adminCall(env, "/templates/vacation")).json()
    const withName = await previewVacation(template.html)
    const withoutName = await previewVacation(template.html, "sample-no-name")
    expect(withName.html).toContain("Thanks for your order, Alex.")
    expect(withoutName.html).toContain("Thanks for your order. Shipping")
  })

  it("keeps an edit of the default, and refuses one without the order's status link", async () => {
    world.state.vacation = dates
    const { template } = await (await adminCall(env, "/templates/vacation")).json()
    const save = (html: string) =>
      adminCall(env, "/templates/vacation", {
        method: "PUT",
        body: { subject: "Ships soon", html, updatedAt: null }
      })
    expect((await save(template.html)).status).toBe(200)
    const refused = await save("<p>{{ order.name }}</p>")
    expect(refused.status).toBe(422)
    expect((await refused.json()).problems).toEqual([
      { part: "html", code: "required", name: "order.order_status_url" }
    ])
  })
})
