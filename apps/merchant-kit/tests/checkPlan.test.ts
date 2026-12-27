import { describe, expect, it } from "vitest"
import {
  choosePages,
  daysToReadAll,
  isCheckHour,
  type KnownPage,
  nextCheckAt,
  ownSitemaps,
  readSitemap,
  templatePages,
  sitemapDocument
} from "../shared/checkPlan"

describe("reading a sitemap", () => {
  it("lists the sitemap files of Shopify's sitemap index", () => {
    const xml = `<?xml version="1.0"?><sitemapindex><sitemap><loc>https://shop.example/sitemap_products_1.xml?from=1&amp;to=9</loc></sitemap><sitemap><loc>https://shop.example/sitemap_pages_1.xml</loc></sitemap></sitemapindex>`
    expect(readSitemap(xml, "https://shop.example").sitemaps).toEqual([
      "https://shop.example/sitemap_products_1.xml?from=1&to=9",
      "https://shop.example/sitemap_pages_1.xml"
    ])
  })

  it("lists the store's pages with each product's title and image, skipping other sites and unknown kinds", () => {
    const xml = `<urlset>
      <url><loc>https://shop.example/</loc></url>
      <url><loc>https://shop.example/products/foil</loc><image:image><image:loc>https://cdn.example/foil.jpg</image:loc><image:title><![CDATA[Foil & blade]]></image:title></image:image></url>
      <url><loc>https://shop.example/blogs/news</loc></url>
      <url><loc>https://other.example/products/foil</loc></url>
    </urlset>`
    expect(readSitemap(xml, "https://shop.example").pages).toEqual([
      { path: "/", kind: "home", title: undefined, image: undefined },
      { path: "/products/foil", kind: "product", title: "Foil & blade", image: "https://cdn.example/foil.jpg" }
    ])
  })
})

describe("choosing pages to check", () => {
  const page = (id: number, kind: KnownPage["kind"], lastCheckedAt: number | null): KnownPage => ({
    id,
    kind,
    lastCheckedAt
  })
  const pages = [
    page(1, "home", 10),
    page(2, "product", 30),
    page(3, "product", 10),
    page(4, "product", null),
    page(5, "collection", 20),
    page(6, "page", 20),
    page(7, "article", 5)
  ]

  it("takes one page of each kind, read longest ago, home first", () => {
    expect(templatePages(pages).map(({ id }) => id)).toEqual([1, 4, 5, 6, 7])
  })

  it("then takes the pages read longest ago, up to the limit", () => {
    expect(choosePages(pages).map(({ id }) => id)).toEqual([1, 4, 5, 6, 7, 3, 2])
    expect(choosePages(pages, 6).map(({ id }) => id)).toEqual([1, 4, 5, 6, 7, 3])
  })

  it("rotates home and 499 products exactly once across two checks", () => {
    const all = Array.from({ length: 500 }, (_, id) => page(id, id === 0 ? "home" : "product", null))
    const first = choosePages(all)
    for (const item of first) {
      item.lastCheckedAt = 100
    }
    const second = choosePages(all)
    expect(new Set([...first, ...second].map((item) => item.id)).size).toBe(500)
    expect(second.some((item) => item.kind === "home")).toBe(false)
    expect(templatePages([...all, { ...page(501, "product", null), template: "product.custom" }])).toHaveLength(3)
  })
  it("rejects truncated maps and leaves translated folders and URL parameters out of the page inventory", () => {
    const host = "https://shop.example"
    const xml =
      "<urlset><url><loc>/fr/products/test</loc></url><url><loc>/products/test?key=hidden</loc></url></urlset>"
    expect(sitemapDocument(xml, host)).toMatchObject({ pages: [{ path: "/products/test" }], skipped: 1 })
    expect(sitemapDocument(xml.slice(0, -5), host)).toBeNull()
    expect(sitemapDocument("<urlset><url></urlset>", host)).toBeNull()
    expect(sitemapDocument("<urlset><url><loc>https://other.shop/products/test</loc></url></urlset>", host)).toBeNull()
  })

  it("says how many days it takes to read every page", () => {
    expect(daysToReadAll(1840)).toBe(8)
    expect(daysToReadAll(128)).toBe(1)
    expect(daysToReadAll(0)).toBe(1)
  })
})

describe("the daily check's schedule", () => {
  const pacific = "America/Los_Angeles"

  it("starts at 6 AM in the shop's time zone", () => {
    expect(isCheckHour(Date.parse("2026-12-12T14:07:00Z"), pacific)).toBe(true)
    expect(isCheckHour(Date.parse("2026-12-12T06:07:00Z"), pacific)).toBe(false)
    expect(isCheckHour(Date.parse("2026-12-12T06:07:00Z"), "UTC")).toBe(true)
  })

  it("comes next today before 6 AM and tomorrow after it", () => {
    expect(nextCheckAt(Date.parse("2026-12-12T10:00:00Z"), pacific)).toBe(Date.parse("2026-12-12T14:00:00Z"))
    expect(nextCheckAt(Date.parse("2026-12-12T15:00:00Z"), pacific)).toBe(Date.parse("2026-12-13T14:00:00Z"))
  })

  it("keeps to 6 AM across a daylight saving change", () => {
    expect(nextCheckAt(Date.parse("2026-03-07T20:00:00Z"), pacific)).toBe(Date.parse("2026-03-08T13:00:00Z"))
  })
})

describe("the sitemaps a check reads", () => {
  it("keeps the store's own in its default language", () => {
    const listed = [
      "https://fencing.club/sitemap_products_1.xml?from=1&to=99",
      "https://fencing.club/fr/sitemap_products_1.xml?from=1&to=99",
      "https://fencing.club/en-ca/sitemap_pages_1.xml",
      "https://elsewhere.test/sitemap_products_1.xml"
    ]
    expect(ownSitemaps(listed, "https://fencing.club")).toEqual([
      "https://fencing.club/sitemap_products_1.xml?from=1&to=99"
    ])
  })
})
