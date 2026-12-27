import { createHmac } from "node:crypto"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { readEmailColors, withEmailColors } from "../../shared/emailColors"
import { defaults, type Shipment, validSettings } from "../../shared/orderMerge"
import { database } from "../src/db"
import { emailIdentities, emailTemplates, mergePolicies, mergeShipments } from "../src/db/schema"
import { emailIdentity } from "../src/emailIdentity"
import { handle } from "../src/index"
import { staffPreferences } from "../src/orderMerge/alerts"
import { deliveryHistory } from "../src/orderMerge/delivery"
import { mergeTick } from "../src/orderMerge/route"
import { shopDefault, shopTemplate, renderTemplate } from "../src/templates"
import { unsubscribePage } from "../src/unsubscribe"
import { adminCall, defaultSender, fakeWorld, shop, otherShop, proxyCall, testEnv, variant } from "./fakes"

let env: Awaited<ReturnType<typeof testEnv>>
let world: ReturnType<typeof fakeWorld>

beforeEach(async () => {
  env = await testEnv([shop, otherShop])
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
  it.each(["back-in-stock", "order-merge", "vacation"] as const)(
    "resolves the current logo after a subject-only save for %s",
    async (kind) => {
      const path = "/templates/" + kind
      const changeLogo = async (logo: string, revision: string | null, background: string) => {
        const response = await adminCall(env, "/sender/branding", {
          method: "PUT",
          body: { logo, revision, background, foreground: "#ffffff" }
        })
        expect(response.status).toBe(200)
        return (await response.json()).revision
      }
      const first = "https://assets.example/one.png"
      const next = "https://assets.example/two.png?v=2&size=40"
      const revision = await changeLogo(first, null, "#112233")
      const loaded = await (await adminCall(env, path)).json()
      expect(loaded.template).not.toHaveProperty("logo")
      const draft = { ...loaded.template, subject: "A new subject", updatedAt: null }
      expect((await adminCall(env, path, { method: "PUT", body: draft })).status).toBe(200)
      expect(await database(env).select().from(emailTemplates)).toMatchObject([{ subject: draft.subject, html: "" }])
      const updated = await changeLogo(next, revision, "#224488")
      const current = await shopTemplate(env, shop, kind)
      expect(current.template.subject).toBe(draft.subject)
      expect(current.template.logo).toBe(next)
      expect(current.template.html).toContain("#224488")
      expect((await shopDefault(env, otherShop, kind)).logo).toBeUndefined()
      // The open editor can still have the previous logo. Neither preview nor sending trusts its copy.
      const body = { ...draft, logo: first, source: "sample", testRecipient: "owner@fencing.test" }
      const sample = await adminCall(env, path + "/preview", { method: "POST", body })
      expect(sample.status).toBe(200)
      const sent = await adminCall(env, path + "/test", { method: "POST", body })
      expect(sent.status).toBe(200)
      for (const html of [(await sample.json()).html, world.state.sent.at(-1)?.html]) {
        expect(html).not.toContain(first)
        expect(html).toContain('src="https://assets.example/two.png?v=2&amp;size=40"')
      }
      await changeLogo("", updated, "#224488")
      const removed = await (await adminCall(env, path + "/preview", { method: "POST", body })).json()
      expect(removed.html).not.toContain("assets.example")
      expect(removed.html).not.toContain('src=""')
    }
  )

  it("keeps custom colors, text and hand-authored images independent of the managed logo", async () => {
    const db = database(env)
    await db
      .insert(emailIdentities)
      .values({ shop, profile: { logo: "https://assets.example/first.png" }, revision: "1" })
    const loaded = await (await template()).json()
    const colors = {
      light: { background: "#224488", foreground: "#ffffff" },
      dark: { background: "#eeeeee", foreground: "#111111" }
    }
    const authored = '<p>Custom copy</p><img src="https://assets.example/handmade.png">'
    const html = withEmailColors(loaded.template.html, colors) + authored
    expect((await save("Mine", html)).status).toBe(200)
    await db.update(emailIdentities).set({ profile: { logo: "https://assets.example/replacement.png" } })
    const current = await shopTemplate(env, shop, "back-in-stock")
    expect(readEmailColors(current.template.html)).toEqual(colors)
    const rendered = await (await preview({ ...current.template, source: "sample" })).json()
    expect(rendered.html).toContain(authored)
    expect(rendered.html).toContain("https://assets.example/replacement.png")
    expect(rendered.html).not.toContain("first.png")
  })

  it("is the app's default until the shop saves its own", async () => {
    const answer = await (await template()).json()
    expect(answer).toMatchObject({ custom: false, updatedAt: null })
    expect(answer.template).toEqual(answer.default)
    expect(answer.template.subject).toBe("Back in stock — {{ product.title }}")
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
      from: `"Fencing Test" <${defaultSender}>`,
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
    expect(rendered.subject).toBe("Back in stock — Mask <Pro> & Bib")
    expect(rendered.html).toContain('alt="Mask &lt;Pro&gt; &amp; Bib"')
    expect(rendered.html).toContain("https://cdn.test/sword.jpg")
    expect(rendered.snippet).toMatch(/Check availability at Fencing Test/)
  })

  it("passes the default email's own checks", async () => {
    const { default: defaults } = await (await template()).json()
    expect((await save(defaults.subject, defaults.html)).status).toBe(200)
  })
})

describe("sending a test email", () => {
  it("previews all Order Merge starters without saving or sending a template", async () => {
    const path = "/templates/order-merge"
    const {
      starters,
      template
    }: { starters: { subject: string; html: string }[]; template: { subject: string; html: string } } = await (
      await adminCall(env, path)
    ).json()
    expect(starters).toHaveLength(3)
    expect(starters[0]).toEqual(template)
    for (const draft of starters) {
      const response = await adminCall(env, path + "/preview", { method: "POST", body: { ...draft, source: "sample" } })
      expect(response.status).toBe(200)
      const preview = await response.json()
      expect(preview).toMatchObject({ subject: draft.subject, html: expect.stringContaining("#1041, #1048") })
      expect(draft.html).toContain("{{ order_url }}")
      expect(preview.html).toContain("View order #1041")
      expect(preview.html).toContain("View order #1048")
    }
    expect((await (await adminCall(env, path)).json()).template).toEqual(template)
  })
  it("delivers the Order Merge sample only to the internal test address shown in the preview", async () => {
    const draft = await shopDefault(env, shop, "order-merge")
    const body = { ...draft, source: "three" }
    const path = "/templates/order-merge"
    const sample = await adminCall(env, path + "/preview", { method: "POST", body })
    expect(await sample.json()).toMatchObject({ testRecipient: "owner@fencing.test" })
    const send = (testRecipient: string) =>
      adminCall(env, path + "/test", { method: "POST", body: { ...body, testRecipient } })
    expect((await send("someone-else@example.com")).status).toBe(409)
    expect(world.state.sent).toHaveLength(0)
    expect(await (await send("owner@fencing.test")).json()).toEqual({ to: "owner@fencing.test" })
    expect(world.state.sent).toEqual([
      expect.objectContaining({
        to: ["owner@fencing.test"],
        from: `"Fencing Test" <${defaultSender}>`,
        subject: "[Test] Your orders are shipping together",
        html: expect.stringContaining("#1041, #1048, #1054")
      })
    ])
    expect(world.state.sent[0]?.html).toContain("https://fencing.test/account")
    expect(await deliveryHistory(env, shop, "Test")).toMatchObject([{ status: "Submitted" }])
    expect(await deliveryHistory(env, otherShop, "Test")).toEqual([])
    const event = (type: string, secret = "sample-secret") => {
      const time = String(Math.floor(Date.now() / 1000))
      const payload = JSON.stringify({
        type,
        created_at: new Date().toISOString(),
        data: { email_id: "email-0-0", tags: { order_merge: "Test" } }
      })
      const signature = createHmac("sha256", secret)
        .update("msg." + time + "." + payload)
        .digest("base64")
      return handle(
        new Request("https://example.test/webhooks/resend", {
          method: "POST",
          body: payload,
          headers: { "svix-id": "msg", "svix-timestamp": time, "svix-signature": "v1," + signature }
        }),
        { ...env, RESEND_WEBHOOK_SECRET: "whsec_" + btoa("sample-secret") }
      )
    }
    expect((await event("email.delivered", "incorrect")).status).toBe(401)
    expect(await deliveryHistory(env, shop, "Test")).toMatchObject([{ status: "Submitted" }])
    expect((await event("email.delivered")).status).toBe(204)
    expect(await deliveryHistory(env, shop, "Test")).toMatchObject([{ status: "Delivered" }])
    await event("email.bounced")
    await event("email.delivered")
    expect(await deliveryHistory(env, shop, "Test")).toMatchObject([{ status: "Failed" }])
    expect(world.state.sent).toHaveLength(1)
  })

  const sendTest = (body: Record<string, unknown> = {}) =>
    adminCall(env, "/templates/back-in-stock/test", {
      method: "POST",
      body: {
        testRecipient: "owner@fencing.test",
        subject: "Back: {{ product.title }}",
        html: `<p>{{ shop.name }}</p>${unsubscribe}`,
        source: "variant:gid://shopify/ProductVariant/11",
        ...body
      }
    })

  it("sends from the app's address until the shop's domain is verified", async () => {
    await adminCall(env, "/sender", { method: "POST", body: { domain: "fencing.test" } })
    expect(await (await sendTest()).json()).toEqual({ to: "owner@fencing.test" })
    expect(world.state.sent).toEqual([expect.objectContaining({ from: `"Fencing Test" <${defaultSender}>` })])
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
  it("shows the app's address until the shop's domain is verified, then the shop's", async () => {
    await adminCall(env, "/sender", { method: "POST", body: { domain: "fencing.test" } })
    const from = async () => (await (await preview({ subject: "Back", html: "<p>Back</p>" })).json()).from
    expect(await from()).toBe(`"Fencing Test" <${defaultSender}>`)
    await verifiedDomain()
    expect(await from()).toBe('"Fencing Test" <alerts@fencing.test>')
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
    expect(withoutName.html).toContain("Thanks for your order. Your order ships on")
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

it("isolates the monochrome profile, keeps safe links and ignores invalid saved fields", async () => {
  const neutral = await shopDefault(env, otherShop, "back-in-stock")
  await database(env)
    .insert(emailIdentities)
    .values([
      {
        shop,
        revision: "one",
        profile: {
          style: "monochrome",
          contact: "/help",
          privacy: "/privacy",
          logo: "https://assets.example/logo.png",
          address: "Example Street",
          showAddress: true,
          background: "#000000",
          foreground: "#ffffff"
        }
      },
      {
        shop: otherShop,
        revision: "two",
        profile: {
          logo: "javascript:bad",
          contact: "//different.example",
          privacy: "/x{{shop.name}}",
          background: "#ffffff",
          foreground: "#ffffff"
        }
      }
    ])
  const branded = await shopDefault(env, shop, "back-in-stock")
  expect(branded.html).not.toContain("https://assets.example/logo.png")
  expect(branded.html).not.toContain("Example Street")
  expect(branded.address).toBe("Example Street")
  expect(branded.html).toContain("{{ shop.url }}/help")
  expect(await shopDefault(env, otherShop, "back-in-stock")).toEqual(neutral)
  const page = await unsubscribePage("confirm", await emailIdentity(env, shop)).text()
  expect(page).toContain("routes.root_url")
  expect(page).toContain("/privacy")
  const { html } = await renderTemplate(
    branded,
    {
      shop: { url: "https://example.ca/fr", name: "Example" },
      product: { title: "مثال" },
      variant: { image: null, title: "Default Title", url: "https://example.ca/fr/item", price: null },
      unsubscribe_url: "https://example.ca/fr/unsubscribe"
    },
    "XYZ"
  )
  expect(html).toContain("Example Street")
  expect(html).not.toContain(">Price<")
  expect(html).not.toContain('class="product" src=')
  expect(html).toContain("https://assets.example/logo.png")
  expect(html).toContain("https://example.ca/fr/help")
  expect(html).toContain("مثال")
})

it("ignores stale deployment branding for a shop with no saved profile and a locked storefront", async () => {
  const profile = {
    style: "monochrome",
    logo: "https://assets.example/foreign-logo.png",
    address: "99 Example Road",
    contact: "/foreign-contact",
    privacy: "/foreign-privacy",
    background: "#224466",
    foreground: "#ffffff"
  }
  const saved = await adminCall(env, "/sender/branding", {
    method: "PUT",
    body: { ...profile, revision: null }
  })
  expect(saved.status).toBe(200)
  const stale = { ...env, EMAIL_IDENTITIES: { [otherShop]: profile } }
  const lookup = vi
    .fn<typeof fetch>()
    .mockImplementation(async () =>
      Response.json({ errors: [{ message: "Online Store channel is locked." }] }, { status: 400 })
    )
  vi.stubGlobal("fetch", lookup)
  const own = await shopDefault(stale, shop, "order-merge")
  expect(own.logo).toBe(profile.logo)
  expect(lookup).not.toHaveBeenCalled()
  const identity = await emailIdentity(stale, otherShop)
  const merge = await shopDefault(stale, otherShop, "order-merge")
  const restock = await shopDefault(stale, otherShop, "back-in-stock")
  const page = await unsubscribePage("confirm", identity).text()
  expect(lookup).toHaveBeenCalledTimes(1)
  expect(lookup).toHaveBeenCalledWith(expect.stringContaining(`https://${otherShop}/api/`), expect.anything())
  expect(merge.html).toContain("{{ shop.name }}")
  expect(readEmailColors(merge.html)?.light).toEqual({ background: "#1a2025", foreground: "#ffffff" })
  for (const html of [merge.html, restock.html, page]) {
    for (const field of [profile.logo, profile.address, profile.contact, profile.privacy, profile.background]) {
      expect(html).not.toContain(field)
    }
  }
})

it("declines an obsolete test destination and denies a read-only save", async () => {
  const draft = { subject: "Test", html: unsubscribe, testRecipient: "different@example.com" }
  const answer = await adminCall(env, "/templates/back-in-stock/test", { method: "POST", body: draft })
  expect(answer.status).toBe(409)
  world.state.owner = false
  world.state.staffScopes = "read_inventory,read_orders,read_products"
  const readOnly = await preview({ ...draft, source: "sample" })
  expect(readOnly.status).toBe(200)
  expect(readOnly.headers.get("cache-control")).toBe("no-store")
  expect(await readOnly.json()).not.toHaveProperty("testRecipient")
  expect((await save("Test", unsubscribe)).status).toBe(403)
  expect((await adminCall(env, "/templates/back-in-stock/test", { method: "POST", body: draft })).status).toBe(403)
  world.state.staffScopes = "read_products"
  expect((await template("/recent")).status).toBe(403)
  expect((await preview(draft)).status).toBe(403)
  expect(world.state.sent).toEqual([])
})

it("lets an unrelated store set its identity without changing another shop or overwriting saved templates", async () => {
  const settings = {
    logo: "https://example.ca/logo.png",
    contact: "/fr/assistance",
    privacy: "/privacy",
    background: "#152531",
    foreground: "#ffffff",
    revision: null
  }
  const saveBrand = (body: Record<string, unknown>) =>
    adminCall(env, "/sender/branding", { method: "PUT", body }, otherShop)
  expect((await saveBrand({ ...settings, logo: "https://example.ca/{{ shop.name }}" })).status).toBe(400)
  expect((await saveBrand(settings)).status).toBe(200)
  expect((await saveBrand(settings)).status).toBe(409)
  expect((await shopDefault(env, otherShop, "back-in-stock")).logo).toBe(settings.logo)
  expect((await shopDefault(env, shop, "back-in-stock")).logo).not.toBe(settings.logo)
  expect(await unsubscribePage("confirm", await emailIdentity(env, otherShop)).text()).toContain(settings.contact)
  await save("Custom", unsubscribe)
  expect((await adminCall(env, "/sender/branding", { method: "PUT", body: settings })).status).toBe(200)
  expect((await (await template()).json()).template.subject).toBe("Custom")
})

describe("Order Merge staff alerts", () => {
  const now = Date.parse("2026-12-21T17:02:00Z")
  const options = { email: "ops@example.com", failures: true, successes: true, weekly: true }
  const zone = "America/Los_Angeles"
  const staff = staffPreferences({ ...options, since: 1, zone: "UTC" }, defaults.staff, now - 86400000, zone)

  it("uses the store clock and a single operations address", () => {
    expect(staff).toEqual({ ...options, since: now - 86400000, zone })
    expect(staffPreferences(options, staff, now, zone)).toEqual(staff)
    expect(staffPreferences({ ...options, email: "new@example.com" }, staff, now, zone).since).toBe(now)
    expect(staffPreferences(defaults.staff, staff, now, zone)).toEqual(defaults.staff)
    for (const email of ["", "invalid", "x@y.com,other", "other;ops@example.com", "<ops@example.com>"]) {
      expect(validSettings({ ...defaults, staff: { ...staff, email } })).toBe(false)
    }
  })

  async function start() {
    const db = database(env)
    await db.insert(mergePolicies).values({
      shop,
      revision: 1,
      active: 0,
      settings: { ...defaults, staff },
      reviewed: false,
      dismissed: [],
      queue: {}
    })
    async function add(id: string, stage: Shipment["stage"], created: number, extra: Partial<Shipment> = {}) {
      const job: Shipment = {
        id,
        stage,
        created,
        updated: created,
        settings: defaults,
        orders: [
          { id: "1", name: "Private", refund: 0 },
          { id: "2", name: "Private", refund: 0 }
        ],
        events: [],
        version: 1,
        delivery: "off",
        automatic: false,
        fingerprint: "test",
        ...extra
      }
      await db.insert(mergeShipments).values({ shop, id, record: job, version: job.version, updated: job.updated })
    }
    await add("old", "repair", now - 2 * 86400000)
    await add("hold", "reserving", now - 15 * 60000)
    await add("busy", "reserving", now - 1000, { busyUntil: Date.now() + 600000 })
    await add("complete", "shipped", now - 15 * 3600000, {
      shippingOrder: { id: "gid://shopify/Order/12", name: "#12" }
    })
    return db
  }

  it("sends once per event and local week in manual mode, without customer details or backfill", async () => {
    const db = await start()
    await mergeTick(env, now - 180000)
    expect(world.state.sent).toHaveLength(0)
    await verifiedDomain()
    await mergeTick(env, now - 180000)
    expect(world.state.sent).toHaveLength(2)
    await mergeTick(env, now)
    await mergeTick(env, now + 60000)
    expect(world.state.sent.map((row) => row.subject).sort()).toEqual([
      "A merge needs attention",
      "A merged order was fulfilled",
      "Your weekly Order Merge summary"
    ])
    for (const message of world.state.sent) {
      expect(message.to).toEqual(["ops@example.com"])
      expect(message.html).not.toContain("Private")
      expect(message.html).toContain("/order-merge?view=staff-alerts")
      expect(message.html).toContain("Better Apps")
      expect(message.html).toContain("https://worker.example.test/order-merge.png")
      expect(message.from).toContain("Order Merge")
    }
    expect(world.state.sent.at(-1)?.html).toContain("Ready or shipped (1)")
    const activity = await deliveryHistory(env, shop, "Staff")
    expect(activity).toHaveLength(3)
    expect(activity.every((a) => a.status === "Submitted")).toBe(true)
    expect(JSON.stringify(activity)).not.toContain("@")
    expect((await db.select().from(mergePolicies).get())?.active).toBe(0)
  })
  it("stops retrying after the owner disables delivery", async () => {
    const db = await start()
    await verifiedDomain()
    world.state.resendStatus = 503
    await mergeTick(env, now)
    expect(await deliveryHistory(env, shop, "Staff")).toMatchObject([{ status: "Unconfirmed" }])
    world.state.resendStatus = null
    await db.update(mergePolicies).set({ settings: defaults, revision: 2 })
    await mergeTick(env, now + 60000)
    expect(world.state.sent).toHaveLength(0)
  })
})

it.each(["back-in-stock", "vacation", "order-merge"] as const)(
  "separates the public reply address from the private test destination for %s",
  async (kind) => {
    const draft = await shopDefault(env, shop, kind)
    const sample = async () =>
      (
        await adminCall(env, "/templates/" + kind + "/preview", {
          method: "POST",
          body: { ...draft, source: "sample" }
        })
      ).json()
    expect(await sample()).toMatchObject({ replyTo: "help@fencing.test", testRecipient: "owner@fencing.test" })
    world.state.contactEmail = ""
    const absent = await sample()
    expect(absent).not.toHaveProperty("replyTo")
    expect(absent.html).not.toContain("owner@fencing.test")
    const saveReply = (replyTo: string, revision: string | null) =>
      adminCall(env, "/sender/branding", { method: "PUT", body: { replyTo, revision } })
    expect((await saveReply("test@example.org\r\nBcc: other@example.org", null)).status).toBe(400)
    const override = await saveReply("support@example.org", null)
    expect(await sample()).toMatchObject({ replyTo: "support@example.org", testRecipient: "owner@fencing.test" })
    world.state.contactEmail = "changed@example.org"
    expect((await saveReply("", (await override.json()).revision)).status).toBe(200)
    expect(await sample()).toMatchObject({ replyTo: "changed@example.org" })
  }
)
it("follows the store after a copy edit while preserving the explicit dark colors", async () => {
  const db = database(env)
  const profile = {
    background: "#112244",
    foreground: "#ffffff",
    address: "Example Street",
    style: "monochrome" as const
  }
  await db.insert(emailIdentities).values({ shop, profile, revision: "1" })
  expect((await emailIdentity(env, shop)).address).toBeUndefined()
  const loaded = await shopDefault(env, shop, "back-in-stock")
  const dark = { background: "#cccccc", foreground: "#111111" }
  const html = withEmailColors(loaded.html, { light: profile, dark }) + "<p>Thanks</p>"
  expect((await save("Custom", html)).status).toBe(200)
  await db.update(emailIdentities).set({ profile: { ...profile, background: "#123456", showAddress: true } })
  const { template: updated } = await shopTemplate(env, shop, "back-in-stock")
  expect(updated.address).toBe(profile.address)
  expect(updated.html).toContain("<p>Thanks</p>")
  expect(updated.background).toBe("#123456")
  expect(updated.html).not.toContain("#112244")
  expect(readEmailColors(updated.html)).toEqual({ light: { background: "#123456", foreground: "#ffffff" }, dark })
})
