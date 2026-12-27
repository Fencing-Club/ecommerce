import { describe, expect, it } from "vitest"
import type { AdminQuery } from "../../shared/adminApi"
import type { TrustSignal } from "../../shared/trustSignals"
import {
  replaceSignals,
  BindingError,
  editableSignals,
  validSubmission,
  saveTrustSignals,
  StaleListError
} from "../../shared/trustSignalWrite"
import { createI18n } from "../src/adminApi"
import {
  checkedSuggestions,
  dayOf,
  dayStart,
  fromSuggestions,
  hiddenReason,
  insertValue,
  missingValues,
  moveSignal,
  nextDay,
  pageBanner,
  putSignal,
  rowBadge,
  typedValues,
  valuesSet
} from "../src/trustSignals/signalRules"
import { publishedPages } from "../src/trustSignals/sources"
import {
  reviewReturns,
  returnCostNote,
  countryName,
  freeShippingZones,
  returnWindow,
  sampleValues,
  shippingExample
} from "../src/trustSignals/storeValues"
import { type ThemeStatus, themeStatus } from "../src/trustSignals/themeStatus"
import { loadThemeStatus, loadTrustSignals, type TrustSignalsData } from "../src/trustSignals/trustSignalsApi"

/**
 * An Admin API that answers each call with `answer`. The client is generic over the data a query asks for, which a
 * stand-in can't know, so its answer is taken as that data.
 */
const adminApi =
  (answer: (variables: Record<string, unknown>) => unknown): AdminQuery =>
  async <Data>(_document: string, options?: { variables?: Record<string, unknown> }) => ({
    data: answer(options?.variables ?? {}) as Data
  })

const signal = (id: string, changes: Partial<TrustSignal> = {}): TrustSignal => ({
  id,
  enabled: true,
  icon: "truck",
  text: `Signal ${id}`,
  detail: "",
  link: "",
  places: ["product"],
  countries: [],
  startsAt: null,
  endsAt: null,
  translations: {},
  ...changes
})

const rewards = {
  freeShipping: { startsAt: null, endsAt: null, customers: null, minimums: [{ minimum: 375, countries: ["US"] }] }
}
const facts = { version: 1, returns: { window: "days", days: 30, countries: ["US", "CA"] } }
const allSet = valuesSet({ rewards, facts, shopEmail: "help@example.com", shopPhone: "" })

const template = (name: string, blocks: Record<string, unknown> = {}) => ({
  filename: `templates/${name}.json`,
  content: JSON.stringify({ sections: { main: { type: "main", blocks } } })
})
const appBlock = (handle: string, place?: string) => ({
  type: `shopify://apps/merchant-kit/blocks/${handle}/abc-123`,
  settings: place ? { place } : {}
})
const section = {
  filename: "sections/main.liquid",
  content:
    '{% for block in section.blocks %}{% render block %}{% endfor %}{% schema %}{"blocks":[{"type":"@app"}]}{% endschema %}'
}
const placesOf = (files: { filename: string; content: string }[]) => {
  const status = themeStatus("Dawn", [section, ...files])
  if (status.kind !== "places") {
    throw new Error(`Expected a theme that can show places, got ${status.kind}`)
  }
  return status.places
}

describe("what the live theme shows", () => {
  it("knows the places a theme's own code shows, and checks the rest for blocks", () => {
    const places = placesOf([
      template("index"),
      template("product"),
      template("cart"),
      { filename: "snippets/trust-signals.liquid", content: "{% assign list = app.trust_signals.value %}" },
      {
        filename: "sections/main.liquid",
        content: '<ul data-mk-trust-native="product"></ul>{% render "cart-summary" %}'
      },
      {
        filename: "snippets/cart-summary.liquid",
        content: '<ul data-mk-trust-native="cart"></ul>'
      }
    ])
    expect(places.product).toEqual({ kind: "theme" })
    expect(places.cart).toEqual({ kind: "theme" })
    expect(places.home).toEqual({ kind: "missing", template: "index" })
  })

  it("recognizes renamed integrations only through an active explicit declaration", () => {
    const unrelated = placesOf([
      template("product", { b: { type: "_trust-signals", settings: { place: "product" } } }),
      { filename: "blocks/_trust-signals.liquid", content: "{% render 'trust-signals', place: 'product' %}" },
      {
        filename: "snippets/trust-signals.liquid",
        content: "{% assign trust_signals = section.settings.slogans %}{{ trust_signals }}"
      }
    ])
    expect(unrelated.product.kind).toBe("missing")
    const block = { type: "merchant-promise", settings: { place: "product" } }
    const native = {
      filename: "blocks/merchant-promise.liquid",
      content: '<aside data-mk-trust-native="{{ block.settings.place }}"></aside>'
    }
    const shop = placesOf([
      native,
      template("product", { b: block }),
      template("product.sale", { b: { ...block, disabled: true } })
    ])
    expect(shop.product).toEqual({ kind: "partial", missing: ["sale"], templates: ["product.sale"] })
  })
  it("does not treat an unrelated metafield reference as a placement", () => {
    const places = placesOf([
      template("product"),
      { filename: "layout/theme.liquid", content: "{{ shop.metafields.custom.trust_signals }}" }
    ])
    expect(Object.values(places).every((p) => p.kind === "missing")).toBe(true)
  })

  it("knows a theme without JSON templates can't hold app blocks", () => {
    expect(themeStatus("Debut", [{ filename: "templates/product.liquid", content: "" }])).toEqual({
      kind: "vintage",
      themeName: "Debut"
    })
  })

  it("places a This page block by its template, and names the templates still missing one", () => {
    const places = placesOf([
      template("product", { a: appBlock("trust-signals", "page") }),
      template("product.sale"),
      template("product.bundle"),
      template("collection"),
      template("cart", { a: appBlock("trust-signals") }),
      template("index", { a: appBlock("trust-signals", "collection") })
    ])
    expect(places.product).toEqual({
      kind: "partial",
      templates: ["product.sale", "product.bundle"],
      missing: ["sale", "bundle"]
    })
    // The home page's block shows collection signals there, not on collection pages.
    expect(places.collection).toEqual({ kind: "missing", template: "collection" })
    expect(places.cart).toEqual({ kind: "added" })
    expect(places.home).toEqual({ kind: "missing", template: "index" })
  })

  it("ignores blocks and sections hidden in the theme editor", () => {
    const places = placesOf([
      template("product", { a: { ...appBlock("trust-signals"), disabled: true } }),
      template("cart", { a: appBlock("trust-signals") }),
      {
        filename: "sections/header-group.json",
        content: JSON.stringify({
          sections: { apps: { type: "apps", disabled: true, blocks: { a: appBlock("trust-signals") } } }
        })
      }
    ])
    expect(places.product).toEqual({ kind: "missing", template: "product" })
    expect(places.cart).toEqual({ kind: "added" })
    expect(places.collection).toEqual({ kind: "missing", template: "collection" })
  })

  it("counts a mounted group only on templates using that layout", () => {
    const places = placesOf([
      template("product"),
      template("index"),
      { ...template("cart"), content: '{"layout":"other","sections":{}}' },
      { filename: "layout/theme.liquid", content: "{% sections 'footer-group' %}" },
      {
        filename: "sections/footer-group.json",
        content: `/* Shopify writes this comment */ ${JSON.stringify({
          sections: { apps: { type: "apps", blocks: { b: appBlock("trust-signals") } } }
        })}`
      }
    ])
    expect(places.product).toEqual({ kind: "added" })
    expect(places.home).toEqual({ kind: "added" })
    expect(places.cart.kind).toBe("missing")
  })

  it("ignores orphan groups, disabled ancestors, inactive orders, foreign blocks and unsupported sections", () => {
    const block = appBlock("trust-signals")
    const unused = {
      filename: "sections/orphan.json",
      content: JSON.stringify({ sections: { apps: { type: "apps", blocks: { block } } } })
    }
    const layout = { filename: "layout/theme.liquid", content: "{% comment %}{% sections 'orphan' %}{% endcomment %}" }
    const disabled = { type: "nested", disabled: true, blocks: { block } }
    const foreign = { type: block.type.replace("merchant-kit", "some-app") }
    const ignored = placesOf([
      unused,
      layout,
      template("product", { disabled, foreign }),
      template("index"),
      template("collection"),
      template("cart")
    ])
    expect(Object.values(ignored).every((p) => p.kind === "missing")).toBe(true)
    expect(placesOf([template("product", { block }), { ...section, content: "" }]).product.kind).toBe("missing")
    const file = template("product", { block })
    expect(
      placesOf([{ ...file, content: file.content.replace('"type":"main"', '"type":"main","block_order":[]') }]).product
        .kind
    ).toBe("missing")
    expect(placesOf([{ ...file, content: "unreadable" }]).product).toEqual({
      kind: "partial",
      missing: [],
      templates: []
    })
  })
  it("reads every page of the theme's files", async () => {
    const pages = [
      { files: [template("product", { a: appBlock("trust-signals") })], next: "cursor-1" },
      { files: [template("product.sale")], next: null }
    ]
    const asked: unknown[] = []
    const query = adminApi((variables) => {
      asked.push(variables.after)
      const page = variables.after === "cursor-1" ? pages[1] : pages[0]
      const templates = String(variables.filenames).includes("templates/*")
      const files = templates ? page.files : [section]
      return {
        themes: {
          nodes: [
            {
              name: "Dawn",
              id: "gid://shopify/OnlineStoreTheme/2",
              updatedAt: "2026-12-10T00:00:00Z",
              role: "MAIN",
              processing: false,
              processingFailed: false,
              files: {
                nodes: files.map(({ filename, content }) => ({ filename, body: { content } })),
                pageInfo: { hasNextPage: templates && page.next !== null, endCursor: page.next }
              }
            }
          ]
        }
      }
    })
    const status: ThemeStatus = await loadThemeStatus(query)
    expect(status.kind === "places" && status.places.product).toEqual({
      kind: "partial",
      templates: ["product.sale"],
      missing: ["sale"]
    })
    expect(asked).toContain("cursor-1")
  })
})

describe("store values", () => {
  it("knows which values are set at all", () => {
    expect(allSet).toEqual({
      free_shipping_minimum: true,
      return_days: true,
      support_email: true,
      support_phone: false
    })
    expect(
      valuesSet({
        rewards: { freeShipping: null },
        facts: { version: 1, returns: { window: "unlimited" } },
        shopEmail: " ",
        shopPhone: ""
      })
    ).toEqual({ free_shipping_minimum: false, return_days: false, support_email: false, support_phone: false })
  })

  it("lists the values a signal waits for, once each", () => {
    const waiting = signal("a", { text: "Call {support_phone}", detail: "or {support_phone}, or {support_email}" })
    expect(missingValues(waiting, allSet)).toEqual(["support_phone"])
  })

  it("fills each value from the preview's country, then from any country that has it", () => {
    const data: TrustSignalsData = {
      shopId: "gid://shopify/Shop/1",
      signals: [],
      digest: null,
      rewards,
      facts,
      shopEmail: "help@example.com",
      shopPhone: "",
      shopCountry: "CA",
      currency: "USD",
      timeZone: "America/Los_Angeles",
      countries: ["CA", "US"],
      locales: []
    }
    const now = new Date("2026-12-12T00:00:00Z")
    expect(shippingExample(data, now)).toBe("US")
    const minimums = [
      { minimum: 375, countries: ["US"] },
      { minimum: 600, countries: ["CA"] }
    ]
    const market = (rules: object) => ({ ...data, rewards: { freeShipping: { ...rules, minimums } } })
    expect(shippingExample(market({}), now)).toBe("CA")
    expect(shippingExample(market({ customers: { match: "any", tags: ["VIP"] } }), now)).toBeUndefined()
    expect(shippingExample(market({ endsAt: "2026-12-01T00:00:00Z" }), now)).toBeUndefined()
    expect(sampleValues(data, "CA", "en-US", new Date("2026-12-12T00:00:00Z"))).toEqual({
      free_shipping_minimum: "$375",
      return_days: "30",
      support_email: "help@example.com"
    })
  })

  it("summarizes the free shipping zones and the return window for the Store values card", () => {
    expect(
      freeShippingZones({
        freeShipping: {
          minimums: [
            { minimum: 375, countries: ["US"] },
            { minimum: "500", countries: ["CA"] }
          ]
        }
      })
    ).toEqual([{ minimum: 375, countries: ["US"] }])
    expect(freeShippingZones({ freeShipping: { minimums: [] } })).toBeUndefined()
    expect(freeShippingZones(null)).toBeUndefined()
    expect(returnWindow(facts)).toEqual({ days: 30, countries: ["US", "CA"] })
    expect(returnWindow({ version: 1, returns: { window: "unlimited" } })).toBeUndefined()
    expect(returnWindow({ version: 2, returns: facts.returns })).toBeUndefined()
  })

  it("names countries, with the rest of the world as other countries", () => {
    expect(countryName(createI18n("en-US"), "CA", "Other countries")).toBe("Canada")
    expect(countryName(createI18n("en-US"), "*", "Other countries")).toBe("Other countries")
  })

  it("spots an amount or a day count typed out instead of its value", () => {
    expect(
      typedValues("Free shipping over $375, 30-day returns", { free_shipping_minimum: "$375", return_days: "30" })
    ).toEqual([
      { value: "free_shipping_minimum", typed: "$375" },
      { value: "return_days", typed: "30-day" }
    ])
    expect(typedValues("Ships in 300 days", { return_days: "30" })).toEqual([])
  })
})

describe("a row's badge", () => {
  const now = new Date("2026-12-12T12:00:00Z")
  const blocks: ThemeStatus = {
    kind: "places",
    themeName: "Dawn",
    places: {
      product: { kind: "missing", template: "product" },
      collection: { kind: "added" },
      cart: { kind: "missing", template: "cart" },
      home: { kind: "missing", template: "index" }
    }
  }

  it("says off, ended or scheduled before anything else", () => {
    expect(rowBadge(signal("a", { enabled: false, text: "{support_phone}" }), now, allSet, blocks)).toEqual({
      kind: "off"
    })
    expect(rowBadge(signal("a", { endsAt: "2026-12-01T08:00:00Z" }), now, allSet, blocks)).toEqual({
      kind: "ended",
      at: "2026-12-01T08:00:00Z"
    })
    expect(rowBadge(signal("a", { startsAt: "2026-12-20T08:00:00Z" }), now, allSet, blocks)).toEqual({
      kind: "scheduled",
      at: "2026-12-20T08:00:00Z"
    })
  })

  it("says why a running signal shows nowhere", () => {
    expect(rowBadge(signal("a", { text: "Call {support_phone}" }), now, allSet, blocks)).toEqual({
      kind: "notShowing",
      reason: { kind: "value", value: "support_phone" }
    })
    expect(rowBadge(signal("a", { places: ["product", "cart"] }), now, allSet, blocks)).toEqual({
      kind: "notShowing",
      reason: { kind: "noBlock", places: ["product", "cart"] }
    })
    expect(
      rowBadge(signal("a", { places: ["product"] }), now, allSet, { kind: "vintage", themeName: "Debut" })
    ).toEqual({
      kind: "notShowing",
      reason: { kind: "theme" }
    })
  })

  it("says when only the Thank you page could show it and checkout lacks a value it uses", () => {
    const minimum = { text: "Free shipping over {free_shipping_minimum}" }
    expect(rowBadge(signal("a", { ...minimum, places: ["thank_you"] }), now, allSet, undefined)).toEqual({
      kind: "notShowing",
      reason: { kind: "checkout", value: "free_shipping_minimum" }
    })
    expect(rowBadge(signal("a", { ...minimum, places: ["thank_you", "cart"] }), now, allSet, blocks)).toEqual({
      kind: "notShowing",
      reason: { kind: "noBlock", places: ["cart"] }
    })
    expect(
      rowBadge(signal("a", { text: "Free {return_days}-day returns", places: ["thank_you"] }), now, allSet, blocks)
    ).toBeUndefined()
  })

  it("has none when a place shows it, the Thank you page included, or before the theme is checked", () => {
    expect(rowBadge(signal("a", { places: ["product", "collection"] }), now, allSet, blocks)).toBeUndefined()
    expect(rowBadge(signal("a", { places: ["thank_you"] }), now, allSet, blocks)).toBeUndefined()
    expect(rowBadge(signal("a"), now, allSet, undefined)).toBeUndefined()
  })
})

describe("the page's one banner", () => {
  it("puts a theme that shows nothing first, then values that aren't set; an old theme has no Add block banner", () => {
    const waiting = [signal("a", { text: "Call {support_phone}" }), signal("b", { text: "Email {support_email}" })]
    const nothing: ThemeStatus = {
      kind: "places",
      themeName: "Dawn",
      places: {
        product: { kind: "missing", template: "product" },
        collection: { kind: "missing", template: "collection" },
        cart: { kind: "missing", template: "cart" },
        home: { kind: "missing", template: "index" }
      }
    }
    // Where signals show says an old theme can't hold blocks, so only the values banner is left for it.
    expect(pageBanner(waiting, allSet, { kind: "vintage", themeName: "Debut" })).toEqual({
      kind: "values",
      count: 1,
      values: ["support_phone"]
    })
    expect(pageBanner(waiting, allSet, nothing)).toEqual({
      kind: "nothingShows",
      place: "product",
      template: "product"
    })
    expect(pageBanner(waiting, allSet, { ...nothing, places: { ...nothing.places, cart: { kind: "theme" } } })).toEqual(
      {
        kind: "values",
        count: 1,
        values: ["support_phone"]
      }
    )
    expect(
      pageBanner([signal("a")], allSet, { ...nothing, places: { ...nothing.places, cart: { kind: "theme" } } })
    ).toBeUndefined()
  })
})

describe("first visit", () => {
  it("checks the suggestions whose values are set, and Secure checkout, but leaves email to choose", () => {
    expect(checkedSuggestions(allSet)).toEqual(["shipping", "returns", "secure"])
    expect(checkedSuggestions({ ...allSet, free_shipping_minimum: false })).toEqual(["returns", "secure"])
  })

  it("makes the chosen ones on product pages and the cart, with IDs of their own", () => {
    const made = fromSuggestions(["shipping", "secure"], [signal("taken")])
    expect(made.map(({ text, places }) => ({ text, places }))).toEqual([
      { text: "Free shipping on orders of {free_shipping_minimum} or more", places: ["product", "cart"] },
      { text: "Secure checkout", places: ["product", "cart"] }
    ])
    expect(new Set([...made.map(({ id }) => id), "taken"]).size).toBe(3)
  })
})

describe("changing the list", () => {
  const list = [signal("a"), signal("b"), signal("c")]

  it("moves a signal to a new position", () => {
    expect(moveSignal(list, 2, 0).map(({ id }) => id)).toEqual(["c", "a", "b"])
    expect(moveSignal(list, 0, 9).map(({ id }) => id)).toEqual(["b", "c", "a"])
  })

  it("replaces an edited signal in place, puts a copy below its original, and a new one last", () => {
    expect(putSignal(list, signal("b", { text: "Edited" })).map(({ text }) => text)).toEqual([
      "Signal a",
      "Edited",
      "Signal c"
    ])
    expect(putSignal(list, signal("copy"), "a").map(({ id }) => id)).toEqual(["a", "copy", "b", "c"])
    expect(putSignal(list, signal("new")).map(({ id }) => id)).toEqual(["a", "b", "c", "new"])
  })
})

describe("why the preview leaves a signal out", () => {
  const now = new Date("2026-12-12T12:00:00Z")
  const shopper = { country: "CA", now, values: { support_email: "help@example.com" } }

  it("checks the shopper's country, then the dates, then the values the signal uses", () => {
    expect(hiddenReason(signal("a", { countries: ["US"], startsAt: "2027-01-01T08:00:00Z" }), shopper)).toEqual({
      kind: "country",
      countries: ["US"]
    })
    expect(hiddenReason(signal("b", { startsAt: "2026-12-20T08:00:00Z" }), shopper)).toEqual({
      kind: "scheduled",
      at: "2026-12-20T08:00:00Z"
    })
    expect(hiddenReason(signal("c", { endsAt: "2026-12-01T08:00:00Z" }), shopper)).toEqual({
      kind: "ended",
      at: "2026-12-01T08:00:00Z"
    })
    expect(
      hiddenReason(signal("d", { text: "Email {support_email}", detail: "Over {free_shipping_minimum}" }), shopper)
    ).toEqual({ kind: "value", value: "free_shipping_minimum" })
  })

  it("has none for a signal the shopper sees", () => {
    expect(hiddenReason(signal("e", { text: "Email {support_email}" }), shopper)).toBeUndefined()
  })
})

describe("inserting a store value", () => {
  it("puts it at the caret, spaced from the words around it, and gives the caret after it", () => {
    expect(insertValue("Orders over ship free", { start: 12, end: 12 }, "free_shipping_minimum")).toEqual({
      text: "Orders over {free_shipping_minimum} ship free",
      caret: 35
    })
    expect(insertValue("Free shipping over", { start: 18, end: 18 }, "free_shipping_minimum").text).toBe(
      "Free shipping over {free_shipping_minimum}"
    )
  })

  it("replaces the selected words, with no space before punctuation or a hyphen", () => {
    expect(insertValue("Free 30-day returns", { start: 5, end: 7 }, "return_days").text).toBe(
      "Free {return_days}-day returns"
    )
    expect(insertValue("Email us.", { start: 8, end: 8 }, "support_email").text).toBe("Email us {support_email}.")
  })
})

describe("schedule days in the store's time zone", () => {
  it("starts a day at the store's midnight, across a daylight saving change", () => {
    expect(dayStart("2026-12-18", "America/Los_Angeles")).toBe("2026-12-18T08:00:00.000Z")
    expect(dayStart("2026-07-04", "America/Los_Angeles")).toBe("2026-07-04T07:00:00.000Z")
    expect(dayStart("2026-03-08", "America/Los_Angeles")).toBe("2026-03-08T08:00:00.000Z")
    expect(dayStart("2026-12-18", "Asia/Kolkata")).toBe("2026-12-17T18:30:00.000Z")
  })

  it("reads a time back as the store's day, and steps to the next day across a month", () => {
    expect(dayOf("2026-12-18T07:59:00Z", "America/Los_Angeles")).toBe("2026-12-17")
    expect(dayOf(dayStart("2026-12-18", "Asia/Kolkata"), "Asia/Kolkata")).toBe("2026-12-18")
    expect(nextDay("2026-12-31")).toBe("2027-01-01")
  })
})

describe("saving and loading", () => {
  it("searches published pages with the current cursor and excludes unpublished results", async () => {
    let sent: Record<string, unknown> = {}
    const page = { title: "Our locations", handle: "locations", isPublished: true }
    const query = adminApi((variables) => {
      sent = variables
      return {
        pages: {
          nodes: [page, { ...page, handle: "hidden", isPublished: false }],
          pageInfo: { hasNextPage: true, endCursor: "more" }
        }
      }
    })
    const result = await publishedPages(query, 'Our "locations"', "cursor")
    expect(sent).toEqual({ after: "cursor", search: 'published_status:published title:"Our \\"locations\\""' })
    expect(result.nodes).toEqual([page])
    expect(result.pageInfo.endCursor).toBe("more")
  })

  it("saves the whole list against the digest it loaded, and gives the new one", async () => {
    let sent: Record<string, unknown> = {}
    const query = adminApi((variables) => {
      sent = variables
      return { metafieldsSet: { metafields: [{ compareDigest: "next" }], userErrors: [] } }
    })
    await expect(saveTrustSignals(query, "gid://shopify/Shop/1", [signal("a")], "loaded")).resolves.toBe("next")
    expect(sent).toMatchObject({
      metafields: [
        { ownerId: "gid://shopify/Shop/1", namespace: "$app", key: "trust_signals", compareDigest: "loaded" }
      ]
    })
  })

  it("refuses to overwrite a list someone else saved since", async () => {
    const query = adminApi(() => ({
      metafieldsSet: { metafields: null, userErrors: [{ message: "Stale", code: "STALE_OBJECT" }] }
    }))
    await expect(saveTrustSignals(query, "gid://shopify/Shop/1", [], "old")).rejects.toBeInstanceOf(StaleListError)
  })

  it("won't edit a list a newer version of the app saved", async () => {
    const query = adminApi(() => ({
      shop: {
        id: "gid://shopify/Shop/1",
        contactEmail: null,
        shopPolicies: [],
        shopAddress: { phone: null, countryCodeV2: "US" },
        currencyCode: "USD",
        ianaTimezone: "America/Los_Angeles",
        shipsToCountries: ["US", "ZZ_REST_OF_WORLD"],
        trustSignals: { jsonValue: { version: 2, signals: [] }, compareDigest: "d" },
        rewards: null,
        facts: null
      },
      shopLocales: [{ locale: "en", name: "English", primary: true }]
    }))
    const data = await loadTrustSignals(query)
    expect(data.signals).toBeUndefined()
    expect(data.countries).toEqual(["US"])
    expect(data.shopEmail).toBe("")
  })
})

describe("claim and placement checks", () => {
  it("does not infer free postage from a return window", () => {
    expect(fromSuggestions(["returns"], [])[0].text).toBe("{return_days}-day returns")
    const settings = {
      version: 1,
      returns: { ...facts.returns, fee: "customer", defectsFree: true, label: "customer" }
    }
    const t = (key: string) => key
    expect(reviewReturns(signal("a", { text: "Free {return_days}-day returns" }), settings, t)).toBe(true)
    expect(returnCostNote(signal("a", { text: "{return_days}-day returns" }), settings, t)).toBe(
      "edit.customer edit.label edit.defects"
    )
    expect(reviewReturns(signal("a", { text: "Free shipping" }), settings, t)).toBe(false)
  })
  it("distinguishes a reusable block definition from placement in enabled templates", () => {
    const block = { type: "_trust-signals", settings: { place: "product" } }
    const status = placesOf([
      { filename: "snippets/trust-signals.liquid", content: "app.trust_signals.value" },
      {
        filename: "blocks/_trust-signals.liquid",
        content: '<ul data-mk-trust-native="{{ block.settings.place }}"></ul>'
      },
      template("product", { block }),
      template("product.gift-card", { block: { ...block, disabled: true } })
    ])
    expect(status.product).toEqual({ kind: "partial", missing: ["gift-card"], templates: ["product.gift-card"] })
    expect(status.collection.kind).toBe("missing")
  })
  it("keeps ambiguous or rolled-over dates out of the storefront schedule", () => {
    const withStart = (startsAt: string) => validSubmission({ version: 1, signals: [{ ...signal("dates"), startsAt }] })
    expect(withStart("2026-02-30T12:00:00Z")).toBeUndefined()
    expect(withStart("2026-05-12")).toBeUndefined()
    expect(withStart("2026-05-12T08:00:00")).toBeUndefined()
    expect(withStart("2026-05-12T08:00:00-07:00")).toHaveLength(1)
    expect(withStart("2026-05-12T15:00:00.000Z")).toHaveLength(1)
  })
  it("keeps unrecognized data read-only and rejects unsafe or stale translations on submission", () => {
    const base = signal("a")
    for (const bad of [
      [base, base],
      [{ ...base, places: ["product", "popup"] }],
      [{ ...base, newField: true }],
      [{ ...base, icon: "bad" }]
    ]) {
      expect(editableSignals({ version: 1, signals: bad })).toBeUndefined()
    }
    for (const link of ["javascript:alert(1)", "/\\external.org", "https://pass@example.org", "//external.org"]) {
      expect(validSubmission({ version: 1, signals: [{ ...base, link }] })).toBeUndefined()
    }
    const translation = { sourceText: "Price {return_days}", sourceDetail: "", text: "Prix", detail: "" }
    expect(validSubmission({ version: 1, signals: [{ ...base, translations: { fr: translation } }] })).toBeUndefined()
    expect(
      validSubmission({
        version: 1,
        signals: [{ ...base, translations: { fr: { ...translation, text: "Prix {return_days}" } } }]
      })
    ).toHaveLength(1)
  })
})
describe("Trust signal save checks", () => {
  const current = { shop: { id: "gid://shopify/Shop/1", current: null, features: { marketDrivenShipping: false } } }
  it("rejects missing, private and non-scalar definitions before writing", async () => {
    const row = signal("material", { text: "{{ product.metafields.custom.material.value }}" })
    for (const metafieldDefinition of [
      null,
      { access: { storefront: "NONE" }, type: { name: "single_line_text_field" } },
      { access: { storefront: "PUBLIC_READ" }, type: { name: "rich_text_field" } }
    ]) {
      const query = adminApi((variables) => (variables.identifier ? { metafieldDefinition } : current))
      await expect(replaceSignals(query, [row], null)).rejects.toBeInstanceOf(BindingError)
    }
    await expect(replaceSignals(async () => ({ errors: [{ message: "Access denied" }] }), [row], null)).rejects.toThrow(
      "Access denied"
    )
  })
  it("verifies every assigned variant in batches and requires an active fulfillment location", async () => {
    const row = signal("shipping", {
      origins: [{ location: "7", display: "name", variants: Array.from({ length: 301 }, (_, i) => String(i + 1)) }]
    })
    const batches: number[] = []
    const query = (active: boolean, general: boolean) =>
      adminApi((vars) => {
        if (Array.isArray(vars.ids)) {
          batches.push(vars.ids.length)
          return {
            nodes: vars.ids.map((id: string) =>
              id.includes("/Location/")
                ? { id, isActive: true, fulfillsOnlineOrders: active }
                : { id, deliveryProfile: { default: general } }
            )
          }
        }
        if (vars.metafields) {
          return { metafieldsSet: { metafields: [{ compareDigest: "saved" }], userErrors: [] } }
        }
        return current
      })
    await expect(replaceSignals(query(true, true), [row], null)).resolves.toBe("saved")
    expect(batches).toEqual([100, 100, 100, 2])
    await expect(replaceSignals(query(false, true), [row], null)).rejects.toBeInstanceOf(BindingError)
    await expect(replaceSignals(query(true, false), [row], null)).rejects.toBeInstanceOf(BindingError)
  })
})
