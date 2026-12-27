// @vitest-environment happy-dom
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { runInNewContext } from "node:vm"
import { expect, it, vi, afterEach } from "vitest"

const asset = readFileSync(resolve(import.meta.dirname, "../extensions/storefront/assets/structured-data.js"), "utf8")
const url = "https://shop.example/products/shirt"
const variant = { id: "42", min: 1, max: null, increment: 1, breaks: 0 }
const node = {
  "@type": "Product",
  name: "Shirt",
  offers: { "@type": "Offer", url: url + "?variant=42", price: "12.00", priceCurrency: "USD", availability: "InStock" }
}
const output = () => document.getElementById("store-schema-supplement")
const observers: MutationObserver[] = []
it("withdraws only the newly duplicated content when another publisher loads", async () => {
  mount("", [], content, recipe + video + loyalty)
  expect(output()?.textContent).toContain("Recipe")
  const script = document.createElement("script")
  script.type = "application/ld+json"
  script.textContent = JSON.stringify([{ "@type": "Recipe" }, { "@type": "MemberProgram" }])
  document.head.append(script)
  await vi.waitFor(() => expect(output()?.textContent).not.toContain("Recipe"))
  expect(output()?.textContent).not.toContain("MemberProgram")
  expect(output()?.textContent).toContain("VideoObject")
})
it.each([
  ["preorder", "PreOrder", "used", "UsedCondition"],
  ["backorder", "BackOrder", "new", "NewCondition"],
  ["discontinued", "Discontinued", "refurbished", "RefurbishedCondition"]
])("qualifies %s only for the matching variant", (status, state, condition, item) => {
  const second = { ...node, offers: { ...node.offers, url: url + "?variant=43" } }
  const first = {
    ...node,
    offers: { ...node.offers, availability: status === "discontinued" ? "OutOfStock" : "InStock" }
  }
  mount("", [], {
    product: "123",
    node: { "@type": "ProductGroup", name: "Shirts", hasVariant: [second, first] },
    variants: [
      { ...variant, status, condition, min: 3, max: 10 },
      { ...variant, id: "43" }
    ]
  })
  expect(JSON.parse(output()?.textContent ?? "null")).toMatchObject({
    hasVariant: [
      second,
      {
        offers: {
          availability: "https://schema.org/" + state,
          itemCondition: "https://schema.org/" + item,
          eligibleQuantity: { minValue: 3, maxValue: 10, unitCode: "C62" }
        }
      }
    ]
  })
})
it.each([
  { min: 0 },
  { min: 3, max: 2 },
  { breaks: 1 },
  { increment: 2 },
  { status: "discontinued" },
  { condition: "unknown" },
  { id: "43" }
])("withholds unsafe offer %j", (fields) => {
  mount("", [], { node, product: "123", variants: [{ ...variant, ...fields }] })
  expect(output()).toBeNull()
})
it.each(["", "?variant=42&variant=42", "https://other.example/products/shirt?variant=42", "?variant=42&currency=CAD"])(
  "rejects ambiguous offer link %s",
  (link) => {
    mount("", [], { node: { ...node, offers: { ...node.offers, url: link } }, product: "123" })
    expect(output()).toBeNull()
  }
)
const content = { node: { "@type": "WebPage", name: "Guide", url } }
const recipe =
  '<article data-mk-recipe><b data-name>Bread</b><img src="/bread.jpg?v=2"><span data-ingredient>Flour</span><p data-step>Bake</p></article>'
const video =
  '<div data-mk-video><b data-name>Baking</b><video src="https://shop.example/bread.mp4" poster="/bread.jpg"></video><time datetime="2025-01-01">January 1, 2025</time></div>'
const loyalty =
  '<div data-mk-program><b data-program-name>Club</b><p data-description>Earn points</p><div data-tier id="gold"><b data-tier-name>Gold</b><span data-points-per-unit>3</span><p data-member-price>Member prices</p></div></div>'
it("adds only visible program benefits and withdraws them after a change", async () => {
  const points = mount("", [], content, loyalty)
  expect(JSON.parse(output()?.textContent ?? "null")).toContainEqual(
    expect.objectContaining({
      "@id": "https://shop.example/#organization",
      hasMemberProgram: expect.objectContaining({
        hasTiers: [
          expect.objectContaining({
            "@id": url + "#gold",
            membershipPointsEarned: 3,
            hasTierBenefit: [
              "https://schema.org/TierBenefitLoyaltyPrice",
              "https://schema.org/TierBenefitLoyaltyPoints"
            ]
          })
        ]
      })
    })
  )
  points?.closest("[data-tier]")?.setAttribute("hidden", "")
  await vi.waitFor(() => expect(output()?.textContent).not.toContain("MemberProgram"))
})
it("extracts recipe steps and dated media independently", () => {
  mount("", [], content, recipe + video)
  expect(JSON.parse(output()?.textContent ?? "null")).toMatchObject([
    content.node,
    { "@type": "Recipe", recipeIngredient: ["Flour"], recipeInstructions: [{ text: "Bake" }] },
    { "@type": "VideoObject", uploadDate: "2025-01-01", contentUrl: "https://shop.example/bread.mp4" }
  ])
})
it.each([
  recipe.replace("data-step", "hidden data-step"),
  recipe + recipe,
  video.replace("2025-01-01", "2025-02-30"),
  video.replace(".mp4", ".mp4?secret=1"),
  loyalty.replace(">3<", ">0<"),
  loyalty + loyalty
])("skips ambiguous or incomplete content %#", (html) => {
  mount("", [], content, html)
  expect(JSON.parse(output()?.textContent ?? "null")).toMatchObject(content.node)
})
it("withdraws after a client-side route change and restores only one supplement on return", async () => {
  const location = new URL(url)
  const navigation = new EventTarget()
  mount("", [], undefined, undefined, { location, navigation })
  expect(output()).not.toBeNull()
  location.pathname = "/products/other"
  navigation.dispatchEvent(new Event("currententrychange"))
  await vi.waitFor(() => expect(output()).toBeNull())
  location.href = url
  navigation.dispatchEvent(new Event("currententrychange"))
  navigation.dispatchEvent(new Event("currententrychange"))
  await vi.waitFor(() => expect(document.querySelectorAll("#store-schema-supplement")).toHaveLength(1))
})
it("accepts Stamped's badge id only with a matching summary and container", async () => {
  mount(
    "",
    [[4.5, 17, 1, 5]],
    undefined,
    '<div><span class="stamped-product-reviews-badge" data-id="123">4.5 / 5 (17 reviews)</span></div>'
  )
  expect(output()?.textContent).toContain("aggregateRating")
  document.querySelector("main > div")?.setAttribute("data-product-id", "456")
  await vi.waitFor(() => expect(output()?.textContent).not.toContain("aggregateRating"))
})
it("requires Stamped's visible count and the same product before adding an aggregate", async () => {
  const summary = mount(
    "",
    [[4.5, 17, 1, 5]],
    { node, product: "123" },
    '<span class="stamped-product-reviews-badge" data-product-id="123">4.5 / 5 (17 reviews)</span>'
  )
  expect(output()?.textContent).toContain("aggregateRating")
  if (summary) {
    summary.textContent = "4.5 / 5 (19 reviews)"
  }
  await vi.waitFor(() => expect(output()?.textContent).not.toContain("aggregateRating"))
})
function mount(
  existing = "",
  ratings: (string | number | null)[][] = [],
  data: object = { node, product: "123" },
  widget = '<div data-product-id="123"><span data-rating-summary>4.5 / 5 (17 reviews)</span></div>',
  route?: {
    location: URL
    navigation: EventTarget
    ShopifyAnalytics?: { meta: { product: { id: string }; page?: { resourceType: string; resourceId: number } } }
  }
) {
  document.head.innerHTML = `<link rel="canonical" href="${url}"><script id="store-schema-publisher" type="application/ld+json">{"@type":"OnlineStore","@id":"https://shop.example/#organization"}</script><script type="application/json" id="store-schema-candidates">${JSON.stringify({ variants: [variant], ...data, url, ratings, currency: "USD" })}</script>`
  document.body.innerHTML = '<main data-id="shop">' + widget + "</main>" + existing
  const summary = document.querySelector("span")
  for (const element of document.body.querySelectorAll<HTMLElement>("*")) {
    Object.assign(element, {
      checkVisibility: ({ opacityProperty, visibilityProperty }: CheckVisibilityOptions = {}) =>
        !element.hidden &&
        element.style.display !== "none" &&
        !(opacityProperty && element.style.opacity === "0") &&
        !(visibilityProperty && element.style.visibility === "hidden")
    })
  }
  runInNewContext(asset, {
    document,
    getComputedStyle: window.getComputedStyle.bind(window),
    URL,
    location: new URL(url),
    ...route,
    addEventListener: vi.fn<() => void>(),
    queueMicrotask,
    MutationObserver: class extends MutationObserver {
      constructor(callback: MutationCallback) {
        super(callback)
        observers.push(this)
      }
    }
  })
  return summary
}
afterEach(() => {
  for (const observer of observers.splice(0)) {
    observer.disconnect()
  }
})

const judge =
  '<div class="jdgm-widget jdgm-preview-badge" data-id="123"><div class="jdgm-prev-badge" data-average-rating="4.50" data-number-of-reviews="17"><span class="jdgm-prev-badge__stars" aria-label="4.50 stars"></span><span class="jdgm-prev-badge__text">17 avis</span></div></div>'
const loox =
  '<div class="loox-rating loox-widget" data-id="123" data-rating="4.5" data-raters="17">4,5 / 5 (17 Bewertungen)</div>'
const rows = [[4.5, 17, 1, 5]]
it("checks Yotpo's accessible score against the visible count and product data", async () => {
  mount(
    "",
    rows,
    undefined,
    '<div class="yotpo-widget-instance" data-yotpo-product-id="123"><button class="yotpo-sr-bottom-line-summary" aria-label="Rated 4.5 out of 5 stars from 17 reviews. Jump to reviews.">17 reviews</button></div>'
  )
  expect(output()?.textContent).toContain("AggregateRating")
  document.querySelector("button")?.setAttribute("aria-label", "Rated 4.5 out of 5 stars from 18 reviews.")
  await vi.waitFor(() => expect(output()?.textContent).not.toContain("AggregateRating"))
})
it("requires a product-specific Okendo summary", async () => {
  mount(
    "",
    rows,
    undefined,
    '<div data-oke-reviews-product-id="shopify-123"><div class="okeReviews oke-sr"><div class="oke-sr-rating">4.5</div><span class="oke-sr-count-number">17</span></div></div>'
  )
  expect(output()?.textContent).toContain("AggregateRating")
  document.querySelector("[data-oke-reviews-product-id]")?.setAttribute("data-oke-reviews-product-id", "shopify-456")
  await vi.waitFor(() => expect(output()?.textContent).not.toContain("AggregateRating"))
})
it("checks the accessible score, displayed stars and count in an Okendo star-only layout", async () => {
  mount(
    "",
    rows,
    undefined,
    '<div data-oke-reviews-product-id="shopify-123"><div class="oke-sr"><div class="oke-sr-rating" hidden>4.5</div><div class="oke-sr-stars"><div class="oke-stars-foreground">★★★★</div><span class="oke-a11yText">Rated 4.5 out of 5 stars</span></div><span class="oke-sr-count-number">17</span></div></div>'
  )
  expect(output()?.textContent).toContain("AggregateRating")
  const label = document.querySelector(".oke-a11yText")!
  label.textContent = "Rated 4.5 out of 10 stars"
  await vi.waitFor(() => expect(output()?.textContent).not.toContain("AggregateRating"))
  label.textContent = "Rated 4.5 out of 5 stars"
  await vi.waitFor(() => expect(output()?.textContent).toContain("AggregateRating"))
  document.querySelector(".oke-stars-foreground")?.setAttribute("hidden", "")
  await vi.waitFor(() => expect(output()?.textContent).not.toContain("AggregateRating"))
})
it("ignores an uninitialized Judge.me badge only when it belongs to another product", async () => {
  mount(
    "",
    rows,
    undefined,
    judge +
      '<div data-product-id="456"><div class="jdgm-prev-badge" data-average-rating="0" data-number-of-reviews="0"></div></div>'
  )
  expect(output()?.textContent).toContain("AggregateRating")
  const card = document.querySelector("[data-product-id]")!
  card.setAttribute("data-product-id", "123")
  await vi.waitFor(() => expect(output()?.textContent).not.toContain("AggregateRating"))
  card.setAttribute("data-product-id", "456")
  await vi.waitFor(() => expect(output()?.textContent).toContain("AggregateRating"))
  card.removeAttribute("data-product-id")
  await vi.waitFor(() => expect(output()?.textContent).not.toContain("AggregateRating"))
})
it("reads the hydrated Judge.me score while ignoring a separate question count", async () => {
  mount(
    "",
    rows,
    undefined,
    judge
      .replace('aria-label="4.50 stars"', 'aria-label="See all reviews" data-score="4.50"')
      .replace("17 avis</span>", "17 avis</span><span>3 questions</span>")
  )
  expect(output()?.textContent).toContain("AggregateRating")
  document.querySelector(".jdgm-prev-badge__stars")?.setAttribute("data-score", "3.0")
  await vi.waitFor(() => expect(output()?.textContent).not.toContain("AggregateRating"))
})
it("keeps the exact Loox score behind five rounded stars and rejects a missing icon", async () => {
  const icons = '<svg class="loox-icon"><use href="#looxicons-rating-icon"></use></svg>'.repeat(5)
  mount(
    "",
    [[4.9, 17, 1, 5]],
    undefined,
    loox
      .replace("4.5", "4.9")
      .replace("4,5 / 5 (17 Bewertungen)", icons + '<span class="loox-rating-label">(17)</span>')
  )
  expect(JSON.parse(output()?.textContent ?? "null")).toMatchObject({
    aggregateRating: { ratingValue: 4.9, ratingCount: 17 }
  })
  document.querySelector("svg")?.remove()
  await vi.waitFor(() => expect(output()?.textContent).not.toContain("AggregateRating"))
})
it("accepts Loox decorative children only with the matching accessible count and visible label", async () => {
  const icons = '<svg class="loox-icon" aria-hidden="true"><use href="#looxicons-rating-icon"></use></svg>'.repeat(5)
  mount(
    "",
    [[4.9, 17, 1, 5]],
    undefined,
    loox
      .replace("4.5", "4.9")
      .replace("data-id=", 'aria-label="17 reviews" data-id=')
      .replace("4,5 / 5 (17 Bewertungen)", icons + '<span aria-hidden="true" class="loox-rating-label">(17)</span>')
  )
  expect(output()?.textContent).toContain("AggregateRating")
  const badge = document.querySelector(".loox-rating")!
  badge.setAttribute("aria-label", "18 reviews")
  await vi.waitFor(() => expect(output()?.textContent).not.toContain("AggregateRating"))
  badge.setAttribute("aria-label", "17 reviews")
  await vi.waitFor(() => expect(output()?.textContent).toContain("AggregateRating"))
  document.querySelector(".loox-rating-label")?.setAttribute("hidden", "")
  await vi.waitFor(() => expect(output()?.textContent).not.toContain("AggregateRating"))
})
const looxHalf =
  '<div class="loox-rating loox-widget" data-id="123" data-rating="4.3" data-raters="7" aria-label="7 reviews" role="figure"><div class="loox-rating-content">' +
  '<svg class="loox-icon" aria-hidden="true" data-lx-fill="full"><use href="#looxicons-rating-icon"></use></svg>'.repeat(
    4
  ) +
  '<svg class="loox-icon" aria-hidden="true" data-lx-fill="half"><use href="#looxicons-rating-icon"></use></svg><span class="loox-rating-label" aria-hidden="true">&nbsp;(7)</span></div></div>'

it("retains the Loox product score when the last star is half filled and reacts to a changed fill", async () => {
  mount(
    "",
    [
      ["4.3", 7, "1.0", "5.0"],
      [4.3, 7, 1, 5]
    ],
    undefined,
    looxHalf
  )
  expect(JSON.parse(output()?.textContent ?? "null")?.aggregateRating).toMatchObject({
    ratingValue: 4.3,
    ratingCount: 7
  })
  const last = document.querySelector('[data-lx-fill="half"]')!
  last.setAttribute("data-lx-fill", "full")
  await vi.waitFor(() => expect(output()?.textContent).not.toContain("aggregateRating"))
  last.setAttribute("data-lx-fill", "half")
  await vi.waitFor(() => expect(output()?.textContent).toContain("aggregateRating"))
})
it.each([
  looxHalf.replace('data-lx-fill="full"', ""),
  looxHalf.replace('data-lx-fill="full"', 'data-lx-fill="half"'),
  looxHalf.replace('data-lx-fill="half"', 'data-lx-fill="empty"'),
  looxHalf.replace('data-lx-fill="half"', 'hidden data-lx-fill="half"'),
  looxHalf.replace('data-lx-fill="half"', 'data-lx-fill="full"').replace("(7)", "4.3 (7 reviews)"),
  looxHalf.replace('data-rating="4.3"', 'data-rating="4.5"'),
  looxHalf.replace("#looxicons-rating-icon", "#other"),
  looxHalf.replace("7 reviews", "8 reviews")
])("rejects inconsistent Loox badge values, symbols or fills %#", (widget) => {
  mount("", [[4.3, 7, 1, 5]], undefined, widget)
  expect(output()?.textContent).not.toContain("aggregateRating")
})
const looxGrouped =
  '<div class="loox-rating" data-id="123" data-rating="5" data-raters="1234" aria-label="1,234 reviews">' +
  '<svg class="loox-icon" aria-hidden="true"><use href="#looxicons-rating-icon"></use></svg>'.repeat(5) +
  '<span class="loox-rating-label" aria-hidden="true"> (1,234)</span></div>'

it("checks both grouped Loox counts against the same product and follows count changes", async () => {
  mount("", [[5, 1234, 1, 5]], undefined, looxGrouped)
  expect(JSON.parse(output()?.textContent ?? "null")?.aggregateRating).toMatchObject({
    ratingValue: 5,
    ratingCount: 1234
  })
  document.querySelector(".loox-rating")?.setAttribute("aria-label", "1,235 reviews")
  await vi.waitFor(() => expect(output()?.textContent).not.toContain("AggregateRating"))
})
it.each([
  looxGrouped.replace("(1,234)", "(1,235)"),
  looxGrouped.replaceAll("1,234", "12,34"),
  looxGrouped.replaceAll("1,234", "1.234"),
  looxGrouped.replace("1,234 reviews", "1,234 reviews and 2 questions"),
  looxGrouped.replace('data-raters="1234"', 'data-raters="1,234"')
])("rejects a malformed or conflicting grouped Loox count %#", (widget) => {
  mount("", [[5, 1234, 1, 5]], undefined, widget)
  expect(output()?.textContent).not.toContain("AggregateRating")
})
it("does not interpret Loox’s 1,000 count as a decimal score of one", () => {
  mount("", [[5, 1, 1, 5]], undefined, looxGrouped.replaceAll("1,234", "1,000").replace("1234", "1"))
  expect(output()?.textContent).not.toContain("AggregateRating")
})
it.each([judge, loox])("requires the current widget identity and withdraws on replacement %s", async (widget) => {
  mount("", rows, undefined, '<div data-product-id="123">' + widget + "</div>")
  expect(output()?.textContent).toContain("AggregateRating")
  document.querySelector("[data-id='123']")?.removeAttribute("data-id")
  await vi.waitFor(() => expect(output()?.textContent).not.toContain("AggregateRating"))
})
it.each([
  judge.replace("4.50 stars", "3 stars"),
  loox.replace('data-raters="17"', 'data-raters="19"'),
  loox.replace("123", "456"),
  loox.replace("4,5 / 5 (17 Bewertungen)", ""),
  judge.replace("17 avis", "18 avis")
])("skips unverified widget data %s", (widget) => {
  mount("", rows, undefined, widget)
  expect(output()?.textContent).toContain("Product")
  expect(output()?.textContent).not.toContain("AggregateRating")
})
it.each(["4.5 out of 10", "4.5 stars from 5 reviews", "4.5 out of 5 from 99 reviews", "4.5 / 5 (17) 2026"])(
  "rejects a conflicting accessible rating %s on initial and later reads",
  async (label) => {
    mount("", rows, undefined, judge.replace("4.50 stars", label))
    const stars = document.querySelector(".jdgm-prev-badge__stars")
    expect(output()?.textContent).not.toContain("AggregateRating")
    for (const valid of ["4.5 out of 5 from 17 reviews", "4.5/5", "Rated 4.5 out of 5 stars"]) {
      stars?.setAttribute("aria-label", valid)
      await vi.waitFor(() => expect(output()?.textContent).toContain("AggregateRating"))
      stars?.setAttribute("aria-label", label)
      await vi.waitFor(() => expect(output()?.textContent).not.toContain("AggregateRating"))
    }
  }
)

it.each(["4.5 / 10", "4.5 out of 10", "4.5 10"])("does not mistake a scale for a review count in %s", (label) => {
  const widget = loox.replace('data-raters="17"', 'data-raters="10"').replace("4,5 / 5 (17 Bewertungen)", label)
  mount("", [[4.5, 10, 1, 5]], undefined, widget)
  expect(output()?.textContent).toContain("Product")
  expect(output()?.textContent).not.toContain("AggregateRating")
})

it("handles delayed Loox rendering and later rating changes", async () => {
  mount("", rows, undefined, loox.replace("4,5 / 5 (17 Bewertungen)", ""))
  expect(output()?.textContent).not.toContain("AggregateRating")
  const el = document.querySelector(".loox-rating")!
  el.textContent = "4.5 (17 reviews)"
  await vi.waitFor(() => expect(output()?.textContent).toContain("AggregateRating"))
  el.setAttribute("data-rating", "4.0")
  await vi.waitFor(() => expect(output()?.textContent).not.toContain("AggregateRating"))
})

const page = { node: { "@type": "WebPage", name: "Help", url } }
const faq =
  '<section aria-label="Questions fréquentes"><details><summary>Returns?</summary><div><p>Within 30 days.</p><p>Except sale items.<br>Fees apply.</p></div></details></section>'
it("preserves the meaning of accessible collapsed FAQ answers", () => {
  mount("", [], page, faq)
  expect(JSON.parse(output()?.textContent ?? "null")).toMatchObject({
    "@type": "FAQPage",
    mainEntity: [{ name: "Returns?", acceptedAnswer: { text: "Within 30 days. Except sale items. Fees apply." } }]
  })
})
it.each([
  faq.replace("Questions fréquentes", "Product specifications"),
  faq.replace("<div>", "<div hidden>"),
  faq + faq,
  faq.replace("<div>", "<div><input>")
])("skips uncertain answers %s", (markup) => {
  mount("", [], page, markup)
  expect(output()?.textContent).toContain("WebPage")
  expect(output()?.textContent).not.toContain("FAQPage")
})
it("fills an absent product then withdraws it when a late app publishes", async () => {
  mount()
  expect(JSON.parse(output()?.textContent ?? "null")).toMatchObject(node)
  const other = document.createElement("script")
  other.type = "application/ld+json"
  other.textContent = JSON.stringify(node)
  document.head.append(other)
  await vi.waitFor(() => expect(output()).toBeNull())
  expect(other.isConnected).toBe(true)
})
it.each([
  '<div itemtype="https://schema.org/Product"></div>',
  '<div typeof="Product"></div>',
  '<script type="application/ld+json">{"@type":"Product","@type":"Thing"}</script>',
  '<script type="application/ld+json">{"@context":"https://example.com"}</script>',
  '<script type="application/ld+json">{</script>'
])("withholds on ambiguous evidence %s", (html) => {
  mount(html)
  expect(output()).toBeNull()
})
it("requires matching visible product evidence and removes a hidden rating", async () => {
  const summary = mount("", [[4.5, 17, 1, 5]])
  expect(output()?.textContent).toContain("AggregateRating")
  if (summary) {
    summary.hidden = true
  }
  await vi.waitFor(() => expect(output()?.textContent).not.toContain("AggregateRating"))
})
it("withholds disputed ratings", () => {
  mount("", [
    [4.5, 17, 1, 5],
    [4, 17, 1, 5]
  ])
  expect(output()?.textContent).not.toContain("AggregateRating")
})

it("does not take an unrelated widget's rating from a nested product", async () => {
  const summary = mount("", [[4.5, 17, 1, 5]])
  summary?.setAttribute("data-product-id", "456")
  await vi.waitFor(() => expect(output()?.textContent).not.toContain("aggregateRating"))
})

const shopifyProduct = { ...node, "@context": "http://schema.org/", url, "@id": "/products/shirt#product" }
const jsonScript = (value: object) => '<script type="application/ld+json">' + JSON.stringify(value) + "</script>"

const approved = {
  "@context": "https://schema.org",
  "@type": "OnlineStore",
  "@id": "https://shop.example/#organization",
  url: "https://shop.example",
  hasMerchantReturnPolicy: {
    "@id": "https://shop.example/#return-policy",
    "@type": "MerchantReturnPolicy",
    applicableCountry: ["US"],
    returnPolicyCategory: "https://schema.org/MerchantReturnFiniteReturnWindow"
  },
  hasShippingService: {
    "@id": "https://shop.example/#shipping",
    "@type": "ShippingService",
    shippingConditions: [{ shippingRate: { currency: "USD" } }]
  }
}
const offerId = url + "#sale-42"
const known = { ...node, url, offers: { ...node.offers, "@id": offerId } }
const inspect = { product: "123", inspectOffers: true, node }

it("keeps a public product without store consent and withdraws it for a late theme product", async () => {
  const offer = {
    ...node.offers,
    seller: { email: "private@example.com" },
    shippingDetails: {},
    hasMerchantReturnPolicy: {}
  }
  const item = { ...node, offers: offer, brand: { "@type": "Brand", name: "Shirts", telephone: "private" } }
  mount("", [], { product: "123", productOnly: true, node: item }, recipe + video + loyalty)
  document.getElementById("store-schema-publisher")?.remove()
  const expected = { ...node, "@context": "https://schema.org", brand: { "@type": "Brand", name: "Shirts" } }
  expect(JSON.parse(output()?.textContent ?? "null")).toEqual(expected)
  const theme = document.createElement("script")
  theme.type = "application/ld+json"
  theme.textContent = JSON.stringify(node)
  document.body.append(theme)
  await vi.waitFor(() => expect(output()).toBeNull())
  theme.remove()
  await vi.waitFor(() => expect(JSON.parse(output()?.textContent ?? "null")).toEqual(expected))
})

it("fills a missing product description without adding policy links or changing the theme offer", async () => {
  const product = { ...known, "@id": url + "#product" }
  mount(jsonScript(product), [], { ...inspect, productOnly: true, node: { ...product, description: "Cotton" } })
  publishPolicies()
  const expected = { "@context": "https://schema.org", "@id": product["@id"], description: "Cotton" }
  expect(JSON.parse(output()?.textContent ?? "null")).toEqual(expected)
  const theme = document.body.querySelector("script")
  if (!theme) {
    throw new Error("Missing theme product")
  }
  theme.textContent = JSON.stringify({ ...product, description: "Cotton" })
  await vi.waitFor(() => expect(output()).toBeNull())
})

it("supplements only the main product beside a featured product and withdraws on a late duplicate", async () => {
  const primary = { ...known, "@id": "/products/shirt#product" }
  const featured = {
    "@type": "Product",
    name: "Hat",
    url: "https://shop.example/products/hat",
    "@id": "/products/hat#product",
    image: "hat.jpg"
  }
  mount(jsonScript(featured) + jsonScript(primary), [], { product: "123", node: { ...primary, image: "shirt.jpg" } })
  expect(JSON.parse(output()?.textContent ?? "null")).toEqual({
    "@context": "https://schema.org",
    "@id": url + "#product",
    image: "shirt.jpg"
  })
  const duplicate = document.createElement("script")
  duplicate.type = "application/ld+json"
  duplicate.textContent = JSON.stringify({ ...primary, name: "Other shirt" })
  document.head.append(duplicate)
  await vi.waitFor(() => expect(output()).toBeNull())
  duplicate.remove()
  await vi.waitFor(() => expect(output()?.textContent).toContain("shirt.jpg"))
})

it.each(["?variant=43", "?variant=42&variant=42"])("rejects a variant that contradicts its offer %s", (query) => {
  mount("", [], { product: "123", node: { ...node, url: url + query } })
  expect(output()).toBeNull()
})

it.each([50, 51])("publishes all verified variants or none at the limit (%i)", (count) => {
  const variants = Array.from({ length: count }, (_, i) => ({ ...variant, id: String(i + 1) }))
  const hasVariant = variants.map(({ id }) => ({
    ...node,
    offers: { ...node.offers, url: url + "?variant=" + id }
  }))
  mount("", [], { product: "123", variants, node: { "@type": "ProductGroup", name: "Shirt", hasVariant } })
  const result = JSON.parse(output()?.textContent ?? "null")
  expect(result?.hasVariant ?? null).toEqual(count === 50 ? hasVariant : null)
})

it.each([51, 68, 250])("matches every existing offer by variant on a large theme product (%i)", async (count) => {
  const variants = Array.from({ length: count }, (_, i) => ({ id: String(i + 1), digital: i === 50 }))
  const group = {
    "@type": "ProductGroup",
    name: node.name,
    url,
    hasVariant: variants.map(({ id }) => ({
      ...node,
      offers: { ...node.offers, url: url + "?variant=" + id, "@id": url + "#sale-" + id }
    }))
  }
  mount(jsonScript(group), [], { ...inspect, variants, variantCount: count, node: { ...group, hasVariant: [] } })
  publishPolicies()
  await vi.waitFor(() => expect(output()?.textContent).toContain("#sale-" + count))
  const links = JSON.parse(output()?.textContent ?? "[]")
  expect(links).toHaveLength(count)
  expect(links[50]).toHaveProperty("hasMerchantReturnPolicy")
  expect(links[50]).not.toHaveProperty("shippingDetails")
  expect(links[0]).toHaveProperty("shippingDetails")
})

function publishPolicies() {
  const el = document.getElementById("store-schema-publisher")
  if (!el) {
    throw new Error("Expected store definition")
  }
  el.dataset.storeSchema = "store-facts-v1"
  el.textContent = JSON.stringify(approved)
  return el
}

it("withdraws policy links when a theme changes the product variant without updating its offer", async () => {
  const group = { "@type": "ProductGroup", name: node.name, url, hasVariant: [known] }
  mount(jsonScript(group), [], { ...inspect, node: group })
  publishPolicies()
  await vi.waitFor(() => expect(output()?.textContent).toContain("shippingDetails"))
  const script = document.body.querySelector("script")
  if (!script) {
    throw new Error("Missing theme product")
  }
  script.textContent = JSON.stringify({ ...group, hasVariant: [{ ...known, url: url + "?variant=43" }] })
  await vi.waitFor(() => expect(output()).toBeNull())
})

it("matches another theme's stable offer ID and withdraws on a late competitor or removal", async () => {
  mount(jsonScript(known), [], inspect)
  const store = publishPolicies()
  await vi.waitFor(() =>
    expect(JSON.parse(output()?.textContent ?? "null")).toMatchObject({
      "@id": offerId,
      hasMerchantReturnPolicy: { "@id": approved.hasMerchantReturnPolicy["@id"] },
      shippingDetails: { hasShippingService: { "@id": approved.hasShippingService["@id"] } }
    })
  )
  const late = document.createElement("script")
  late.type = "application/ld+json"
  late.textContent = JSON.stringify({ "@id": offerId, shippingDetails: { "@id": "#different" } })
  document.head.append(late)
  await vi.waitFor(() => expect(output()?.textContent).not.toContain("shippingDetails"))
  expect(output()?.textContent).toContain("hasMerchantReturnPolicy")
  late.remove()
  await vi.waitFor(() => expect(output()?.textContent).toContain("shippingDetails"))
  const second = store.cloneNode(true)
  document.head.append(second)
  await vi.waitFor(() => expect(output()).toBeNull())
  document.head.removeChild(second)
  await vi.waitFor(() => expect(output()?.textContent).toContain("shippingDetails"))
  store.remove()
  await vi.waitFor(() => expect(output()).toBeNull())
})

it.each([
  { "@id": "" },
  { "@id": "https://wrong.example/#a" },
  { "@id": url + "?variant=44#offer" },
  { seller: { "@id": "#another" } },
  { url: url + "?variant=999" },
  { priceCurrency: "EUR" }
])("leaves uncertain third-party offers alone %#", async (change) => {
  mount(jsonScript({ ...known, offers: { ...known.offers, ...change } }), [], inspect)
  publishPolicies()
  await new Promise((resolve) => setTimeout(resolve, 10))
  expect(output()).toBeNull()
})

it("resolves Shopify's root-relative offer IDs in a reordered group and skips digital shipping", async () => {
  const physical = { ...known, offers: { ...known.offers, "@id": "/products/shirt?variant=42#offer" } }
  const digital = {
    ...known,
    offers: { ...known.offers, "@id": "/products/shirt?variant=43#offer", url: url + "?variant=43" }
  }
  const group = {
    "@context": "http://schema.org/",
    "@type": "ProductGroup",
    "@id": "/products/shirt#product",
    name: node.name,
    url,
    hasVariant: [digital, physical]
  }
  mount(jsonScript(group), [], {
    ...inspect,
    node: group,
    variants: [variant, { ...variant, id: "43", digital: true }]
  })
  publishPolicies()
  await vi.waitFor(() => expect(output()?.textContent).toContain("shippingDetails"))
  const links = JSON.parse(output()?.textContent ?? "null")
  expect(links).toMatchObject([
    { "@id": url + "?variant=43#offer", hasMerchantReturnPolicy: { "@id": approved.hasMerchantReturnPolicy["@id"] } },
    {
      "@id": url + "?variant=42#offer",
      shippingDetails: { hasShippingService: { "@id": approved.hasShippingService["@id"] } }
    }
  ])
  expect(links[0]).not.toHaveProperty("shippingDetails")
})

it("withdraws browser links when a second publisher claims the same offer or owns the links", async () => {
  mount(jsonScript(known), [], inspect)
  publishPolicies()
  await vi.waitFor(() => expect(output()?.textContent).toContain("shippingDetails"))
  const other = document.createElement("script")
  other.type = "application/ld+json"
  other.textContent = JSON.stringify({ ...known.offers, "@type": ["https://schema.org/Offer"] })
  document.head.append(other)
  await vi.waitFor(() => expect(output()).toBeNull())
  other.remove()
  await vi.waitFor(() => expect(output()?.textContent).toContain("shippingDetails"))
  const loader = document.createElement("script")
  loader.dataset.storeName = "Independent store"
  loader.dataset.storeUrl = location.origin
  document.head.append(loader)
  await vi.waitFor(() => expect(output()).toBeNull())
  loader.remove()
  await vi.waitFor(() => expect(output()?.textContent).toContain("shippingDetails"))
})

it("links an offer on a page with no product markup without creating another offer", async () => {
  mount("", [], { ...inspect, variants: [{ ...variant, digital: true }] })
  publishPolicies()
  await vi.waitFor(() => expect(output()?.textContent).toContain("hasMerchantReturnPolicy"))
  const result = JSON.parse(output()?.textContent ?? "null")
  expect(result.offers).toMatchObject(node.offers)
  expect(result.offers).not.toHaveProperty("shippingDetails")
})

it("withdraws a relative subject when the document base changes origin", async () => {
  mount("", [], { node: shopifyProduct, product: "123" })
  expect(output()).not.toBeNull()
  const base = document.createElement("base")
  base.href = "https://another.example/"
  document.head.append(base)
  await vi.waitFor(() => expect(output()).toBeNull())
})

it.each(["/products/shirt#product", url + "#product", "#product"])(
  "matches Shopify's product with %s without duplicating other fragments",
  (id) => {
    const body =
      jsonScript({ ...shopifyProduct, "@id": id }) +
      jsonScript({ "@id": url + "#product", description: "Existing copy" })
    mount(body, [], { product: "123", node: { ...shopifyProduct, image: "shirt.jpg", description: "Candidate" } })
    expect(JSON.parse(output()?.textContent ?? "null")).toEqual({
      "@context": "https://schema.org",
      "@id": url + "#product",
      image: "shirt.jpg"
    })
  }
)

it.each([
  ["/products/coats#product", ""],
  ["/products/shirt#other", ""],
  ["/products/shirt#", ""],
  ["/products/shirt?variant=43#product", ""],
  ["//another.example/products/shirt#product", ""],
  ["/products/shirt#product", '<base href="https://another.example/">'],
  ["/products/shirt#product", jsonScript({ ...shopifyProduct, "@id": url + "#related" })]
])("withholds a supplement on uncertain identity %#", (id, other) => {
  mount(other + jsonScript({ ...shopifyProduct, "@id": id }), [], {
    product: "123",
    node: { ...shopifyProduct, image: "shirt.jpg" }
  })
  expect(output()).toBeNull()
})

it("checks fields on the matching subject across fragments", () => {
  const id = url + "#product"
  const data = [
    { "@type": "OnlineStore", image: "store.jpg" },
    { ...node, url, "@id": id },
    { "@id": "#product", description: "Already present" }
  ]
  mount('<script type="application/ld+json">' + JSON.stringify(data) + "</script>", [], {
    product: "123",
    node: { ...node, image: "shirt.jpg", description: "Candidate" }
  })
  expect(JSON.parse(output()?.textContent ?? "null")).toEqual({
    "@context": "https://schema.org",
    "@id": id,
    image: "shirt.jpg"
  })
})

it("adds a missing rating to a uniquely identified product without repeating the offer", () => {
  const original = { ...node, url, "@id": url + "#product" }
  mount('<script type="application/ld+json">' + JSON.stringify(original) + "</script>", [[4.5, 17, 1, 5]])
  expect(JSON.parse(output()?.textContent ?? "null")).toEqual({
    "@context": "https://schema.org",
    "@id": url + "#product",
    aggregateRating: expect.objectContaining({ ratingCount: 17 })
  })
})

it("uses visible FAQ pairs and breadcrumb links", () => {
  mount(
    '<main><section data-faq><h2 data-question>How?</h2><p data-answer>Like this.</p></section><nav aria-label="Breadcrumb"><ol><li><a href="https://shop.example/">Home</a></li><li>FAQ</li></ol></nav></main>',
    [],
    { node: { "@type": "WebPage", name: "FAQ", url } }
  )
  expect(JSON.parse(output()?.textContent ?? "null")).toMatchObject([
    { "@type": "FAQPage", mainEntity: [{ name: "How?", acceptedAnswer: { text: "Like this." } }] },
    { "@type": "BreadcrumbList", itemListElement: [{ position: 1 }, { position: 2, item: url }] }
  ])
})

it("limits collection lists to the visible grid", () => {
  mount(
    '<main><div id="product-grid"><a href="https://shop.example/products/x">X</a><a href="https://shop.example/products/y">Y</a></div></main>',
    [],
    { node: { "@type": "CollectionPage", name: "Shirts", url } }
  )
  expect(JSON.parse(output()?.textContent ?? "null")).toMatchObject({
    mainEntity: { "@type": "ItemList", itemListElement: [{ position: 1 }, { position: 2 }] }
  })
})

it("supplements the group only, leaving the variant offers untouched", async () => {
  const group = {
    "@type": "ProductGroup",
    name: "Shirt",
    url,
    "@id": url + "#product",
    hasVariant: [node, { ...node, offers: { ...node.offers, url: url + "?variant=44" } }]
  }
  const existing = jsonScript(group)
  mount(existing, [[4.5, 17, 1, 5]], { product: "123", node: { ...group, image: "group.jpg" } })
  const supplement = JSON.parse(output()?.textContent ?? "null")
  expect(supplement).toMatchObject({ "@id": group["@id"], image: "group.jpg", aggregateRating: { ratingCount: 17 } })
  expect(supplement).not.toHaveProperty("hasVariant")
  const other = document.createElement("script")
  other.type = "application/ld+json"
  other.textContent = JSON.stringify(node)
  document.head.append(other)
  await vi.waitFor(() => expect(output()).toBeNull())
})

it("withholds a loyalty tier whose ID is used by another entity", () => {
  mount(jsonScript({ "@type": "Thing", "@id": "#gold" }), [], content, loyalty)
  expect(output()?.textContent).not.toContain("hasMemberProgram")
})

it.each(["Q&A", "Q and A", "Questions & Answers", "Questions and answers"])(
  "recognizes %s with one store answer per question",
  (heading) => {
    mount(
      "",
      [],
      content,
      "<section><h2>" + heading + "</h2><details><summary>How long?</summary><p>Two days.</p></details></section>"
    )
    expect(JSON.parse(output()?.textContent ?? "null")).toMatchObject({
      "@type": "FAQPage",
      mainEntity: [{ name: "How long?", acceptedAnswer: { text: "Two days." } }]
    })
  }
)
it.each(["<form><textarea></textarea></form>", "<p data-answer>Another answer</p>"])(
  "does not classify community answers as a merchant FAQ %#",
  (extra) => {
    mount(
      "",
      [],
      content,
      '<section aria-label="Q&amp;A"><h3 data-question>How long?</h3><p data-answer>Two days.</p>' +
        extra +
        "</section>"
    )
    expect(output()?.textContent).not.toContain("FAQPage")
  }
)
it("does not turn a product into an FAQ or community question page", () => {
  mount(
    "",
    [],
    { node, product: "123" },
    '<section aria-label="Q&amp;A"><h3 data-question>How long?</h3><p data-answer>Two days.</p></section>'
  )
  expect(JSON.parse(output()?.textContent ?? "null")).toMatchObject({ "@type": "Product" })
})

it("withdraws a merchant Q&A when answers become editable or the heading is removed", async () => {
  mount("", [], content, "<section><h2>Q&amp;A</h2><h3 data-question>How?</h3><p data-answer>By mail.</p></section>")
  expect(output()?.textContent).toContain("FAQPage")
  const answer = document.querySelector("[data-answer]")
  answer?.setAttribute("contenteditable", "true")
  await vi.waitFor(() => expect(output()?.textContent).not.toContain("FAQPage"))
  answer?.removeAttribute("contenteditable")
  await vi.waitFor(() => expect(output()?.textContent).toContain("FAQPage"))
  document.querySelector("section h2")?.remove()
  await vi.waitFor(() => expect(output()?.textContent).not.toContain("FAQPage"))
})

it("verifies Stamped's hydrated badge and withdraws on a conflicting count", async () => {
  mount(
    "",
    [[4.6, 172, 1, 5]],
    undefined,
    '<span class="stamped-product-reviews-badge" data-id="123"><span class="stamped-badge" data-rating="4.6"><span class="stamped-badge-starrating" aria-label="Rated 4.6 out of 5 stars 172 reviews"></span><span class="stamped-badge-caption" data-reviews="172" data-rating="4.6">172 reviews</span></span></span>'
  )
  expect(output()?.textContent).toContain("aggregateRating")
  document.querySelector(".stamped-badge-caption")?.setAttribute("data-reviews", "173")
  await vi.waitFor(() => expect(output()?.textContent).not.toContain("aggregateRating"))
})

function yotpoStars(rating: number, count: number) {
  const icons = Array.from({ length: 5 }, (_, i) => {
    const fill = Math.min(100, Math.max(0, (rating - i) * 100))
    return `<svg aria-hidden="true" class="star-container"><defs><linearGradient><stop offset="${fill}%"></stop><stop offset="${fill}%"></stop></linearGradient></defs></svg>`
  })
  return (
    '<div data-yotpo-product-id="123"><button class="yotpo-sr-bottom-line-summary">' +
    `<span aria-hidden="true">${icons.join("")}</span><span class="yotpo-sr-bottom-line-text">${count} ${count === 1 ? "Review" : "Reviews"}</span>` +
    `<span class="sr-only">${rating} out of 5 stars rating</span></button></div>`
  )
}

it("checks all five Yotpo stars when the score is only announced by a screen reader", async () => {
  mount("", rows, undefined, yotpoStars(4.5, 17))
  expect(JSON.parse(output()?.textContent ?? "null")?.aggregateRating).toMatchObject({
    ratingValue: 4.5,
    ratingCount: 17
  })
  const fill = document.querySelector("svg stop")
  fill?.setAttribute("offset", "0%")
  await vi.waitFor(() => expect(output()?.textContent).not.toContain("aggregateRating"))
  fill?.setAttribute("offset", "100%")
  await vi.waitFor(() => expect(output()?.textContent).toContain("aggregateRating"))
  document.querySelector(".sr-only")?.setAttribute("aria-hidden", "true")
  await vi.waitFor(() => expect(output()?.textContent).not.toContain("aggregateRating"))
})

const yotpoSingle = yotpoStars(3, 1)
it("requires independent fields even with a populated Yotpo widget", () => {
  mount("", [[null, 0, null, null]], undefined, yotpoSingle)
  expect(output()?.textContent).not.toContain("aggregateRating")
})
it.each([
  yotpoStars(0, 0),
  yotpoSingle.replace("1 Review", "2 Reviews"),
  yotpoSingle.replace("3 out of 5", "4 out of 5"),
  yotpoSingle.replace("3 out of 5", "3 out of 4"),
  yotpoSingle.replace('id="123"', 'id="456"'),
  yotpoSingle.replace('class="sr-only"', 'class="sr-only" hidden'),
  yotpoSingle.replace("1 Review", "1 Review, 2 ratings"),
  yotpoSingle.replace("<button", '<button aria-label="2 out of 5 stars, 1 review"'),
  yotpoSingle.replace("<svg", '<svg style="opacity:0"'),
  yotpoSingle.replace('offset="100%"', 'offset="100"'),
  yotpoSingle.replace("<span class=", "<span hidden class=")
])("withholds a mismatched or incomplete Yotpo star button %#", (widget) => {
  mount("", [[3, 1, 1, 5]], undefined, widget)
  expect(output()?.textContent).not.toContain("aggregateRating")
})

const yotpoPanels =
  '<section data-yotpo-product-id="123"><div class="yotpo-sr-bottom-line-summary"><div class="yotpo-sr-bottom-line-score" aria-label="4.7 out of 5 star rating. 91 Reviews">4.7</div><div class="yotpo-sr-bottom-line-text">91 reviews</div></div></section>'
it("requires agreement between Yotpo's visible score, count and accessible rating", async () => {
  mount("", [[4.7, 91, 1, 5]], undefined, yotpoPanels)
  expect(output()?.textContent).toContain("aggregateRating")
  document
    .querySelector(".yotpo-sr-bottom-line-score")
    ?.setAttribute("aria-label", "4.7 out of 5 star rating. 90 Reviews")
  await vi.waitFor(() => expect(output()?.textContent).not.toContain("aggregateRating"))
})
it.each([
  ["123", undefined, true],
  ["123", { resourceType: "product", resourceId: 123 }, true],
  ["999", undefined, false],
  ["123", { resourceType: "product", resourceId: 999 }, false],
  ["123", { resourceType: "collection", resourceId: 123 }, false]
] as const)("requires consistent Shopify identity on themes without a main landmark %#", async (id, page, expected) => {
  mount(yotpoPanels, [[4.7, 91, 1, 5]], undefined, "", {
    location: new URL(url),
    navigation: new EventTarget(),
    ShopifyAnalytics: { meta: { product: { id }, ...(page && { page }) } }
  })
  expect(output()?.textContent).not.toContain("aggregateRating")
  document.querySelector("main")?.remove()
  await vi.waitFor(() => expect(output()?.textContent?.includes("aggregateRating")).toBe(expected))
})
it("publishes one unconditional video source and withdraws it when selection depends on the device", async () => {
  const nested = video
    .replace(' src="https://shop.example/bread.mp4"', "")
    .replace("</video>", '<source src="https://shop.example/bread.mp4"></video>')
  mount("", [], content, nested)
  expect(output()?.textContent).toContain("https://shop.example/bread.mp4")
  document.querySelector("video source")?.setAttribute("media", "(min-width: 400px)")
  await vi.waitFor(() => expect(output()?.textContent).not.toContain("VideoObject"))
})
it.each([
  video.replace("</video>", '<source src="/other.mp4"></video>'),
  video
    .replace(' src="https://shop.example/bread.mp4"', "")
    .replace("</video>", '<source src="/a.mp4"><source src="/b.mp4"></video>')
])("leaves ambiguous video sources alone %#", (html) => {
  mount("", [], content, html)
  expect(output()?.textContent).not.toContain("VideoObject")
})

const okendoBadge =
  '<div data-oke-reviews-product-id="shopify-123"><div class="oke-sr"><span class="oke-sr-rating">4.5</span><span class="oke-sr-count-number">17</span></div></div>'
const junipSummary =
  '<span class="junip-product-summary" data-product-id="123" data-product-rating-average="4.50" data-product-rating-count="17">4.5 / 5 (17 reviews)</span>'
const themeRating =
  '<product-info data-product-id="123"><div class="rating-wrapper"><div class="rating" role="img" aria-label="4.5 out of 5 stars"><span aria-hidden="true" class="rating-star">★★★★</span></div><p class="rating-text" hidden>4.5 / 5</p><p class="rating-count"><span aria-hidden="true">(17)</span><span class="visually-hidden">17 reviews</span></p></div></product-info>'
const klaviyo = '<div class="klaviyo-star-rating-widget" data-id="123">4.5 / 5 (17 reviews)</div>'
const klaviyoStars =
  '<span class="klaviyo-star-rating-widget" data-id="123"><div class="kl_reviews__star_rating_widget" aria-label="4.3 stars, 270 reviews"><div class="kl_reviews__stars_badge" aria-hidden="true">' +
  '<svg class="kl_reviews__full_star"></svg>'.repeat(4) +
  '<svg class="kl_reviews__partial_star"></svg></div><span> </span><div class="kl_reviews__star_rating_widget__label">270 reviews</div></div></span>'

it("waits for the installed Klaviyo badge and withdraws the single-review rating when it clears", async () => {
  mount("", [["4.0", 1, 1, 5]], undefined, '<span class="klaviyo-star-rating-widget" data-id="123"></span>')
  const badge = document.querySelector(".klaviyo-star-rating-widget")
  if (!badge) {
    throw new Error("Missing Klaviyo badge")
  }
  expect(output()?.textContent).not.toContain("aggregateRating")
  badge.innerHTML =
    '<a class="kl_reviews__star_rating_widget" aria-label="4 stars, 1 review"><div class="kl_reviews__stars_badge" aria-hidden="true">' +
    '<svg class="kl_reviews__full_star"></svg>'.repeat(4) +
    '<svg class="kl_reviews__empty_star"></svg></div><div></div><div class="kl_reviews__star_rating_widget__label">1 review</div></a>'
  await vi.waitFor(() =>
    expect(JSON.parse(output()?.textContent ?? "null")?.aggregateRating).toMatchObject({
      ratingValue: 4,
      ratingCount: 1
    })
  )
  expect(document.querySelectorAll("#store-schema-supplement")).toHaveLength(1)
  badge.replaceChildren()
  await vi.waitFor(() => expect(output()?.textContent).not.toContain("aggregateRating"))
})

it("checks Klaviyo’s spoken score, star shapes and visible review count", async () => {
  mount("", [["4.3", 270, 1, 5]], undefined, klaviyoStars)
  expect(JSON.parse(output()?.textContent ?? "null")?.aggregateRating).toMatchObject({
    ratingValue: 4.3,
    ratingCount: 270
  })
  document.querySelector(".kl_reviews__partial_star")?.setAttribute("class", "kl_reviews__full_star")
  await vi.waitFor(() => expect(output()?.textContent).not.toContain("aggregateRating"))
})
it.each([
  klaviyoStars.replace("4.3 stars", "4.4 stars"),
  klaviyoStars.replace("270 reviews", "271 reviews"),
  klaviyoStars.replace(">270 reviews", ">271 reviews"),
  klaviyoStars.replace('data-id="123"', 'data-id="456"'),
  klaviyoStars.replace("<svg ", "<svg hidden "),
  klaviyoStars.replace("partial_star", "empty_star"),
  klaviyoStars.replace("270 reviews</div>", "270 reviews</div> 2"),
  klaviyoStars.replace(
    '<div class="kl_reviews__star_rating_widget__label"',
    '<div hidden class="kl_reviews__star_rating_widget__label"'
  )
])("rejects contradictory or hidden Klaviyo review values %#", (widget) => {
  mount("", [[4.3, 270, 1, 5]], undefined, widget)
  expect(output()?.textContent).not.toContain("aggregateRating")
})

const fera = '<div data-fera-container="badge" data-product_id="123">4,5 (17)</div>'
const junipStars =
  '<div class="junip-product-summary" data-product-id="123"><div class="junip-product-summary-star-ratings-container" aria-label="4.5 stars, 17 reviews"><svg aria-hidden="true"></svg><div class="junip-product-summary-review-count">(17)</div></div></div>'
const ryviu = '<ryviu-widget-total product_id="123" reviews_data="17;4.50;extra">4.5 (17 reviews)</ryviu-widget-total>'
const ryviuBadge =
  '<ryviu-widget-total product_id="123" reviews_data="1;4.0"><div class="ryviu-product-rating inline"><div class="review-count"><span class="trw-avg">4</span> <span class="trw-bracket">(</span><span class="trw-count">1</span><span class="trw-text">review</span><span class="trw-bracket">)</span></div></div></ryviu-widget-total>'

it.each([
  ryviuBadge,
  ryviuBadge
    .replace(' <span class="trw-bracket">(', ' / 5 <span class="trw-bracket">(')
    .replace(">review<", "> reviews<")
])("checks the populated Ryviu standard and custom numeric layouts %#", async (widget) => {
  mount(
    "",
    [
      ["4.0", 1, "1.0", "5.0"],
      ["4.0", "1", 1, 5]
    ],
    undefined,
    widget
  )
  expect(JSON.parse(output()?.textContent ?? "null")?.aggregateRating).toMatchObject({ ratingValue: 4, ratingCount: 1 })
  document.querySelector(".trw-count")?.setAttribute("hidden", "")
  await vi.waitFor(() => expect(output()?.textContent).not.toContain("aggregateRating"))
})
it.each([
  ryviuBadge.replace('class="trw-avg"', 'hidden class="trw-avg"'),
  ryviuBadge.replace('class="trw-count"', 'class="other"'),
  ryviuBadge.replace('class="trw-avg"', 'class="trw-count"'),
  ryviuBadge.replace("1;4.0", "2;4.0"),
  ryviuBadge.replace(">review<", ">reviews (2)<"),
  ryviuBadge.replace('<span class="trw-avg">4</span>', "<svg></svg>")
])("rejects missing, ambiguous or inconsistent Ryviu values %#", (widget) => {
  mount("", [["4.0", "1", 1, 5]], undefined, widget)
  expect(output()?.textContent).not.toContain("aggregateRating")
})

const air =
  '<div data-product-id="123"><div class="AirReviews-Widget AirReviews-Widget--Stars" data-review-avg="4.5" data-review-count="17">4.5 out of 5 from 17 reviews</div></div>'
const airStars =
  '<div data-product-id="123"><div class="AirReviews-Widget AirReviews-Widget--Stars" data-review-avg="4.5" data-review-count="17"><div class="AirReviews-StarRate" role="img" aria-label="4.5 out of 5 stars">' +
  '<div class="AirReviews-StarRate__Icon--Positive" style="width:100%"><svg></svg></div><div class="AirReviews-StarRate__Icon--Negative"><svg></svg></div>'.repeat(
    4
  ) +
  '<div class="AirReviews-StarRate__Icon--Positive" style="width:50%"><svg></svg></div><div class="AirReviews-StarRate__Icon--Negative"><svg></svg></div></div><span class="AirReviews-StarRate--Count">(17)</span></div></div>'

const ali =
  '<div class="alireviews-review-star-rating" product-id="123" product-handle="shirt"><span aria-label="4.5 out of 5"><svg></svg></span>17 reviews</div>'
const aliBadge =
  '<div class="alireviews-review-star-rating alr-wh-review-star-rating--has-reviews" product-id="123" product-handle="shirt" aria-label="4.0 (1 review)"><div class="alr-wh-review-star-rating-number">4.0 (1 review)</div></div>'

it("requires Ali's visible and spoken summaries to match the synced pair", async () => {
  mount("", [["4.0", 1, "1.0", "5.0"]], undefined, aliBadge)
  expect(JSON.parse(output()?.textContent ?? "null")?.aggregateRating).toMatchObject({ ratingValue: 4, ratingCount: 1 })
  document.querySelector(".alireviews-review-star-rating")?.setAttribute("aria-label", "4.0 (2 reviews)")
  await vi.waitFor(() => expect(output()?.textContent).not.toContain("aggregateRating"))
})
it.each([
  aliBadge.replace("shirt", "another"),
  aliBadge.replace("123", "124"),
  aliBadge.replace("--has-reviews", "--no-reviews"),
  aliBadge.replace(">4.0 (1 review)", ">4.0 (2 reviews)"),
  aliBadge.replaceAll("4.0", "4.5"),
  aliBadge.replace('<div class="alr-wh', '<div hidden class="alr-wh'),
  aliBadge.replace("</div>", "</div> 2 reviews")
])("rejects a mismatched Ali app summary %#", (widget) => {
  mount("", [[4, 1, 1, 5]], undefined, widget)
  expect(output()?.textContent).not.toContain("aggregateRating")
})

const airBlock =
  '<section class="shopify-section"><div><div class="shopify-app-block" data-block-handle="app-summary-block"><div class="AirReviews-Widget--AppBlockSummary">' +
  airStars
    .replace('<div data-product-id="123">', "")
    .replace(' data-review-avg="4.5" data-review-count="17"', "")
    .replace("4.5 out", "4 out")
    .replace("width:50%", "width:0%")
    .replace("(17)", "(1)") +
  "</div></div></section>"

const airPage = {
  location: new URL(url),
  navigation: new EventTarget(),
  ShopifyAnalytics: { meta: { product: { id: "123" } } }
}
const airData = { node, product: "123", airReviews: ["4.0", 1, 1, 5] }
it("binds one standalone Air block through Shopify page identity and the Air product pair", async () => {
  mount("", [[4, 1, 1, 5]], airData, airBlock, airPage)
  expect(JSON.parse(output()?.textContent ?? "null")?.aggregateRating).toMatchObject({ ratingValue: 4, ratingCount: 1 })
  document.querySelector("[data-block-handle]")?.setAttribute("data-block-handle", "recommendations")
  await vi.waitFor(() => expect(output()?.textContent).not.toContain("aggregateRating"))
})
it.each([
  airBlock + airBlock,
  airBlock.replace("<section ", '<section data-product-id="456" '),
  airBlock.replace("app-summary-block", "another"),
  airBlock.replace("4 out", "3 out"),
  airBlock.replace("(1)", "(11)"),
  airBlock.replace("width:0%", "width:50%"),
  airBlock.replace('AirReviews-Widget--Stars"', 'AirReviews-Widget--Stars" data-review-count="1"'),
  "<article>" + airBlock + "</article>"
])("does not bind ambiguous or inconsistent Air blocks to the current page %#", (widget) => {
  mount("", [[4, 1, 1, 5]], airData, widget, airPage)
  expect(output()?.textContent).not.toContain("aggregateRating")
})
it("requires independent Air data and Shopify product identity for a standalone block", () => {
  mount("", [[4, 1, 1, 5]], airData, airBlock)
  expect(output()?.textContent).not.toContain("aggregateRating")
  mount("", [[4, 1, 1, 5]], undefined, airBlock, airPage)
  expect(output()?.textContent).not.toContain("aggregateRating")
  mount("", [[4, 2, 1, 5]], airData, airBlock, airPage)
  expect(output()?.textContent).not.toContain("aggregateRating")
})

const reviewsIo = '<div class="ruk_rating_snippet" data-sku="123;shirt;blue;42">4.5 (17 reviews)</div>'
const reviewsIoBlock =
  '<reviewsio-product-ratings><div class="ruk_rating_snippet" data-sku="blue;42;123;shirt">4.5 (17 reviews)</div></reviewsio-product-ratings>'
const reviewsIoStars =
  '<reviewsio-product-ratings><div class="ruk_rating_snippet" data-sku="blue;42;123;shirt" role="button" aria-label="4.14 Stars - 70 Reviews">' +
  '<i class="ruk-icon-percentage-star--100" aria-hidden="true"></i>'.repeat(4) +
  '<i class="ruk-icon-percentage-star--25" aria-hidden="true"></i><span class="ruk-rating-snippet-count">(70 Reviews)</span></div></reviewsio-product-ratings>'

const reviewsIoSingle = reviewsIoStars
  .replace("4.14 Stars - 70 Reviews", "4 Star - 1 Review")
  .replace("--25", "--0")
  .replace(
    '<span class="ruk-rating-snippet-count">(70 Reviews)',
    '<span class="ruk-rating-snippet-count" aria-hidden="true">(1 Review)'
  )

it("publishes once when REVIEWS.io loads a visible count repeated in its accessible name", async () => {
  mount(
    "",
    [[4, 1, 1, 5]],
    { node, product: "123", reviewsIo: ["4.00", 1, 1, 5] },
    reviewsIoSingle.replace("(1 Review)", "")
  )
  expect(output()?.textContent).not.toContain("aggregateRating")
  const caption = document.querySelector(".ruk-rating-snippet-count")!
  caption.textContent = "(1 Review)"
  await vi.waitFor(() =>
    expect(JSON.parse(output()?.textContent ?? "null")?.aggregateRating).toMatchObject({
      ratingValue: 4,
      ratingCount: 1
    })
  )
  expect(document.querySelectorAll("#store-schema-supplement")).toHaveLength(1)
  caption.setAttribute("hidden", "")
  await vi.waitFor(() => expect(output()?.textContent).not.toContain("aggregateRating"))
})
it.each([
  reviewsIoSingle.replace("4 Star - 1 Review", "4 Star - 2 Reviews"),
  reviewsIoSingle.replace("4 Star - 1 Review", ""),
  reviewsIoSingle.replace("(1 Review)", "(2 Reviews)"),
  reviewsIoSingle.replace("<span ", '<span style="opacity:0" '),
  reviewsIoSingle.replace("</span>", '</span><span class="ruk-rating-snippet-count" hidden></span>'),
  reviewsIoSingle.replace('role="button"', 'role="button" aria-hidden="true"')
])("rejects a hidden or contradictory REVIEWS.io count %#", (widget) => {
  mount("", [[4, 1, 1, 5]], { node, product: "123", reviewsIo: ["4.00", 1, 1, 5] }, widget)
  expect(output()?.textContent).not.toContain("aggregateRating")
})

it("uses the exact REVIEWS.io score and withdraws when the rounded star changes", async () => {
  mount("", [], { node, product: "123", reviewsIo: [4.14, 70, 1, 5] }, reviewsIoStars)
  expect(JSON.parse(output()?.textContent ?? "null")?.aggregateRating).toMatchObject({
    ratingValue: 4.14,
    ratingCount: 70
  })
  document.querySelector(".ruk-icon-percentage-star--25")?.setAttribute("class", "ruk-icon-percentage-star--50")
  await vi.waitFor(() => expect(output()?.textContent).not.toContain("aggregateRating"))
})
it.each([
  reviewsIoStars.replace("4.14 Stars", "4.25 Stars"),
  reviewsIoStars.replace("70 Reviews", "72 Reviews"),
  reviewsIoStars.replace("(70 Reviews)", "(71 Reviews)"),
  reviewsIoStars.replace("blue;42;123;shirt", "example;demo;sample;42"),
  reviewsIoStars.replace("4.14 Stars - ", ""),
  reviewsIoStars.replace("<i ", "<i hidden "),
  reviewsIoStars.replace("<span ", "<span hidden "),
  reviewsIoStars.replace("--25", "--0"),
  reviewsIoStars.replace("</span>", "</span> 71 Reviews"),
  reviewsIoStars.replace("<span ", '<i class="ruk-icon-percentage-star--25"></i><span ')
])("rejects inconsistent REVIEWS.io app block evidence %#", (widget) => {
  mount("", [], { node, product: "123", reviewsIo: [4.14, 70, 1, 5] }, widget)
  expect(output()?.textContent).not.toContain("aggregateRating")
})
const feraBlock = '<div data-fera-container="badge" data-product-id="123">4.5 (17)</div>'
const feraStars =
  '<div data-fera-container="badge" data-product-id="123"><div class="fera-averageRating"><div class="fera-averageRating-average-stars" data-rating="4.5"><span style="opacity:0" class="fera--srOnly">4.5</span><span class="fera-stars-bg">★★★★★</span><span class="fera-stars-rating"><span data-fera-star-fill="0" style="width:100%"></span><span data-fera-star-fill="1" style="width:100%"></span><span data-fera-star-fill="2" style="width:100%"></span><span data-fera-star-fill="3" style="width:100%"></span><span data-fera-star-fill="4" style="width:50%"></span></span></div><div class="fera-averageRating-count"><span class="fera-averageRating-count-total">17</span><span class="fera--srOnly">17</span></div></div></div>'
const trustpilot =
  '<div class="trustpilot-widget" data-sku="TRUSTPILOT_SKU_VALUE_123,TRUSTPILOT_SKU_VALUE_42,blue">4.5 / 5 (17 reviews)</div>'
const addedWidgets = [
  ["Klaviyo", klaviyo],
  ["Fera", fera],
  ["Fera app block", feraBlock],
  ["Fera accessible stars", feraStars],
  ["Junip stars", junipStars],
  ["Ryviu", ryviu],
  ["Air Reviews", air],
  ["Air Reviews stars", airStars],
  ["Ali Reviews", ali],
  ["REVIEWS.io", reviewsIo],
  ["REVIEWS.io app block", reviewsIoBlock],
  ["Trustpilot product summary", trustpilot]
] as const

it.each(addedWidgets)("never infers a %s aggregate from widget content alone", (_, widget) => {
  mount("", [], undefined, widget)
  expect(output()?.textContent).not.toContain("aggregateRating")
})

it.each(addedWidgets)("ignores %s recommendations for a different product", (_, widget) => {
  mount("", rows, undefined, widget.replace("123", "456"))
  expect(output()?.textContent).not.toContain("aggregateRating")
})

it.each([
  [klaviyo, ".klaviyo-star-rating-widget", "data-id", "456"],
  [fera, "[data-fera-container]", "data-product_id", "456"],
  [feraBlock, "[data-fera-container]", "data-product-id", "456"],
  [feraStars, "[data-rating]", "data-rating", "4.2"],
  [feraStars, "[data-fera-star-fill]", "data-fera-star-fill", "2"],
  [feraStars, "[data-fera-star-fill]", "style", "width:20%"],
  [feraStars, ".fera--srOnly", "aria-hidden", "true"],
  [feraStars, ".fera-averageRating", "inert", ""],
  [feraStars, ".fera-averageRating-count-total", "style", "opacity:0"],
  [feraStars, ".fera-stars-bg", "style", "opacity:0"],
  [reviewsIoBlock, ".ruk_rating_snippet", "data-sku", "123;shirt;456;shirt"],
  [junipStars, "[aria-label]", "aria-label", "4.5 stars, 18 reviews"],
  [ryviu, "ryviu-widget-total", "reviews_data", "18;4.5"],
  [ryviu, "ryviu-widget-total", "product_id", "456"],
  [air, ".AirReviews-Widget--Stars", "data-review-count", "18"],
  [air, ".AirReviews-Widget--Stars", "data-review-avg", "4.4"],
  [airStars, ".AirReviews-StarRate__Icon--Positive", "style", "width:0%"],
  [airStars, ".AirReviews-StarRate__Icon--Negative", "hidden", ""],
  [airStars, ".AirReviews-StarRate--Count", "hidden", ""],
  [ali, ".alireviews-review-star-rating", "product-id", "456"],
  [ali, ".alireviews-review-star-rating", "product-handle", "shirt-sale"],
  [
    ali,
    ".alireviews-review-star-rating",
    "class",
    "alireviews-review-star-rating alr-wh-review-star-rating--no-reviews"
  ],
  [reviewsIo, ".ruk_rating_snippet", "data-sku", "123;shirt-sale;blue;42"],
  [trustpilot, ".trustpilot-widget", "data-sku", "TRUSTPILOT_SKU_VALUE_42,TRUSTPILOT_SKU_VALUE_123"]
])("withdraws after a widget changes independently of its text %#", async (widget, selector, attribute, next) => {
  mount("", rows, undefined, widget)
  expect(output()?.textContent).toContain("aggregateRating")
  document.querySelector(selector)!.setAttribute(attribute, next)
  await vi.waitFor(() => expect(output()?.textContent).not.toContain("aggregateRating"))
})

it.each([
  klaviyo.replace("4.5 / 5 (17 reviews)", "4.5 / 5 and 17 questions"),
  fera.replace("4,5 (17)", "17 reviews"),
  junipStars.replace("(17)", "(18)"),
  junipStars.replace("<svg", "<svg hidden"),
  ryviu.replace("17;4.50;extra", "4.50;17"),
  ryviu.replace("17;4.50;extra", "17;4.5junk"),
  ryviu.replace("4.5 (17 reviews)", ""),
  air.replace('data-product-id="123"', ""),
  air.replace("4.5 out", "4.6 out"),
  airStars.replace('data-product-id="123"', ""),
  airStars.replace('data-review-avg="4.5"', ""),
  airStars.replace('data-review-count="17"', ""),
  airStars.replace("width:50%", "width:0%"),
  airStars.replace("4.5 out", "4 out"),
  airStars.replace("Icon--Positive", "Icon"),
  airStars.replace("Icon--Negative", "Icon"),
  ali.replace('product-handle="shirt"', ""),
  ali.replace("4.5 out", "4.4 out"),
  ali.replace("<svg>", "<svg hidden>"),
  ali.replace("17 reviews", "18 reviews"),
  reviewsIo.replace("123;shirt", "shirt;123"),
  reviewsIo.replace("123;shirt", "123;other"),
  reviewsIoBlock.replace("123;shirt", "123;other"),
  reviewsIoBlock.replace("blue;42;123;shirt", "123;shirt;blue;42"),
  reviewsIo.replace("123;shirt;blue;42", "blue;42;123;shirt"),
  feraBlock.replace("data-product-id", 'data-product_id="456" data-product-id'),
  feraStars.replace(">4.5<", ">4.6<"),
  feraStars.replace("opacity:0", "display:none"),
  feraStars.replace("opacity:0", "visibility:hidden"),
  feraStars.replace('class="fera--srOnly"', 'hidden class="fera--srOnly"'),
  feraStars.replace(">4.5<", '>4.5</span><span class="fera--srOnly">4.5<'),
  feraStars.replace("50%", "49%"),
  feraStars.replace('class="fera-stars-bg"', 'hidden class="fera-stars-bg"'),
  feraStars.replace('class="fera-averageRating-count-total"', 'hidden class="fera-averageRating-count-total"'),
  feraStars.replace('total">17', 'total">18'),
  feraStars.replace('srOnly">17', 'srOnly">18'),
  trustpilot.replace("TRUSTPILOT_SKU_VALUE_123,", ""),
  trustpilot.replace("TRUSTPILOT_SKU_VALUE_123", "123"),
  trustpilot.replace("4.5 / 5", "TrustScore 4.5 / 5"),
  trustpilot.replace("</div>", '<iframe srcdoc=""></iframe></div>'),
  '<div class="trustpilot-widget" data-product-id="123"><span data-rating-summary>4.5 / 5 (17 reviews)</span></div>'
])("withholds a rating on incomplete or conflicting widget evidence %#", (widget) => {
  mount("", rows, undefined, widget)
  expect(output()?.textContent).not.toContain("aggregateRating")
})

it.each([
  [[], ["4.50", "17", 1, 5], true],
  [[[4.5, null, 1, 5]], ["4.50", 17, 1, 5], true],
  [rows, [4.5, 17, 1, 5], true],
  [rows, [null, 17, 1, 5], false],
  [rows, [4.5, null, 1, 5], false],
  [rows, [4.5, 18, 1, 5], false],
  [[[4.4, null, 1, 5]], [4.5, 17, 1, 5], false],
  [[[4.5, null, 0, 5]], [4.5, 17, 1, 5], false],
  [[[null, 17, 1, 5]], [4.5, 17, 1, 5], false],
  [[...rows, [4.5, null, 1, 5]], [4.5, 17, 1, 5], false],
  [[[4.5, null, 1, 5]], undefined, false]
] satisfies [(number | null)[][], unknown, boolean][])(
  "checks the complete REVIEWS.io pair without mixing fields %#",
  (standard, pair, publish) => {
    mount("", standard, { node, product: "123", reviewsIo: pair }, reviewsIo)
    const aggregate = { "@type": "AggregateRating", ratingValue: 4.5, ratingCount: 17, worstRating: 1, bestRating: 5 }
    expect(JSON.parse(output()?.textContent ?? "null")?.aggregateRating).toEqual(publish ? aggregate : undefined)
  }
)

it("checks a two-decimal Fera score against its partial star and both counts", () => {
  mount(
    "",
    [[4.29, 7, 1, 5]],
    undefined,
    feraStars.replaceAll("4.5", "4.29").replace("50%", "29%").replaceAll(">17<", ">7<")
  )
  expect(JSON.parse(output()?.textContent ?? "null")?.aggregateRating).toMatchObject({
    ratingValue: 4.29,
    ratingCount: 7
  })
})

it("preserves a late native product rating without attributing it to a provider", async () => {
  mount("", rows, undefined, themeRating)
  expect(output()?.textContent).toContain("aggregateRating")
  const native = document.createElement("script")
  native.type = "application/ld+json"
  const original = JSON.stringify({ "@type": "AggregateRating", ratingValue: 4.5, reviewCount: 17 })
  native.textContent = original
  document.head.append(native)
  await vi.waitFor(() => expect(JSON.parse(output()?.textContent ?? "null")?.aggregateRating).toBeUndefined())
  expect(native.textContent).toBe(original)
  native.remove()
  await vi.waitFor(() => expect(output()?.textContent).toContain("aggregateRating"))
})

const reviewWidgets = [
  ...addedWidgets,
  ["Shopify theme rating", themeRating],
  ["Junip textual summary", junipSummary],
  ["Judge.me", judge],
  ["Loox", loox],
  ["Yotpo", yotpoPanels.replaceAll("4.7", "4.5").replaceAll("91", "17")],
  ["Okendo", okendoBadge],
  ["Stamped", '<span class="stamped-product-reviews-badge" data-id="123">4.5 / 5 (17 reviews)</span>']
] as const

it.each(reviewWidgets)("rechecks %s after insertion, competing markup and removal", async (_, widget) => {
  mount("", rows, undefined, "<section hidden>" + widget + "</section>")
  const section = document.querySelector("section")!
  section.remove()
  expect(output()?.textContent).not.toContain("aggregateRating")
  section.hidden = false
  document.querySelector("main")!.append(section)
  const aggregate = { "@type": "AggregateRating", ratingValue: 4.5, ratingCount: 17, worstRating: 1, bestRating: 5 }
  const published = () => JSON.parse(output()?.textContent ?? "null")?.aggregateRating
  await vi.waitFor(() => expect(published()).toEqual(aggregate))
  const script = document.createElement("script")
  script.type = "application/ld+json"
  const external = JSON.stringify({ "@graph": [{ "@id": "#rating", "https://schema.org/reviewCount": 17 }] })
  script.textContent = external
  document.head.append(script)
  await vi.waitFor(() => expect(published()).toBeUndefined())
  expect(script.textContent).toBe(external)
  script.remove()
  await vi.waitFor(() => expect(published()).toEqual(aggregate))
  section.remove()
  await vi.waitFor(() => expect(published()).toBeUndefined())
})

it.each([
  themeRating.replace("17 reviews", "18 reviews"),
  themeRating.replace("(17)", "(18)"),
  themeRating.replace("4.5 out", "4.4 out"),
  themeRating.replace("hidden>4.5", ">4.1"),
  themeRating.replace('class="rating-star"', 'class="rating-star" hidden'),
  themeRating.replace('data-product-id="123"', 'data-product-id="456"'),
  junipSummary.replace("4.5 / 5 (17 reviews)", ""),
  junipSummary.replace("4.5 / 5 (17 reviews)", "17 reviews"),
  junipSummary.replace("4.50", "4.4"),
  junipSummary.replace('count="17"', 'count="18"'),
  '<div data-product-id="456">' + junipSummary + "</div>"
])("rejects unsupported standard-field summaries %#", (widget) => {
  mount("", rows, undefined, widget)
  expect(JSON.parse(output()?.textContent ?? "null")).toMatchObject(node)
  expect(output()?.textContent).not.toContain("aggregateRating")
})

it("withdraws when a Junip attribute changes independently of visible text", async () => {
  const badge = mount("", rows, undefined, junipSummary)!
  expect(output()?.textContent).toContain("aggregateRating")
  badge.setAttribute("data-product-rating-count", "18")
  await vi.waitFor(() => expect(output()?.textContent).not.toContain("aggregateRating"))
  badge.setAttribute("data-product-rating-count", "17")
  await vi.waitFor(() => expect(output()?.textContent).toContain("aggregateRating"))
  badge.setAttribute("data-product-rating-average", "4.2")
  await vi.waitFor(() => expect(output()?.textContent).not.toContain("aggregateRating"))
})

it.each([
  loox
    .replace('data-raters="17"', 'data-raters="18"')
    .replace("4,5 / 5 (17 Bewertungen)", "<span data-rating-summary>4.5 / 5 (17 reviews)</span>"),
  loox.replace("4,5 / 5 (17 Bewertungen)", "4.5 stars from 5 reviews and 17 questions"),
  judge.replace("17 avis</span>", '17 avis</span><span class="jdgm-prev-badge__text">18 avis</span>'),
  okendoBadge.replace("17</span>", '17</span><span class="oke-sr-count-number">18</span>'),
  okendoBadge.replace("4.5</span>", '4.5</span><span class="oke-sr-rating">3</span>')
])("withholds ambiguous review evidence %#", (widget) => {
  mount("", rows, undefined, '<div data-product-id="123">' + widget + "</div>")
  expect(output()?.textContent).not.toContain("aggregateRating")
})

it("skips competing product and article subclasses", () => {
  mount(jsonScript({ "@type": "Vehicle", url, name: "Car" }))
  expect(output()).toBeNull()
  mount(jsonScript({ "@type": "TechArticle", url }), [], { node: { "@type": "BlogPosting", headline: "Guide", url } })
  expect(output()).toBeNull()
})
it("uses visible video and tier descriptions and withdraws them when hidden", async () => {
  mount(
    "",
    [],
    content,
    video.replace("</div>", "<p data-description>How to bake</p></div>") +
      loyalty.replace("<b data-tier-name>", "<p data-tier-description>For frequent buyers</p><b data-tier-name>")
  )
  expect(output()?.textContent).toContain("How to bake")
  expect(output()?.textContent).toContain("For frequent buyers")
  for (const el of document.querySelectorAll("[data-tier-description],[data-mk-video] [data-description]")) {
    el.setAttribute("hidden", "")
  }
  await vi.waitFor(() => expect(output()?.textContent).not.toContain("How to bake"))
  expect(output()?.textContent).not.toContain("For frequent buyers")
  expect(output()?.textContent).toContain("VideoObject")
  expect(output()?.textContent).toContain("MemberProgramTier")
})
