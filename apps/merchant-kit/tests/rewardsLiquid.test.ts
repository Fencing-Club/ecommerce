import { Liquid } from "liquidjs"
import { expect, it } from "vitest"
import { shopifyParsing } from "./shopifyLiquid"

function storefront(tags?: string[]) {
  // Shopify makes customer available inside isolated render calls.
  const engine = new Liquid({
    globals: { customer: tags ? { tags } : null },
    root: "extensions/storefront/snippets",
    extname: ".liquid"
  })
  shopifyParsing(engine, { appComments: true })
  const readLiquid = engine.options.fs.readFileSync
  engine.options.fs = Object.create(engine.options.fs, {
    readFileSync: { value: (file: string) => readLiquid(file).replace(/{% doc %}[\s\S]*?{% enddoc %}/g, "") }
  })

  // Shopify serializes missing optional fields as null in the script payload.
  engine.registerFilter("json", (value: unknown) => JSON.stringify(value ?? null))

  return engine
}

it.each([
  ["/", "/apps/merchant-kit", "/apps/merchant-kit"],
  ["/fr/", "/tools/notify", "/fr/tools/notify"],
  ["/fr", "/tools/notify/", "/fr/tools/notify"],
  ["/", undefined, "/apps/merchant-kit"],
  ["/", "//invalid", "/apps/merchant-kit"],
  ["/", "/apps/..", "/apps/merchant-kit"],
  ["/", "/apps/other?x", "/apps/merchant-kit"],
  ["/fr/", "https://example.org", "/fr/apps/merchant-kit"]
])("joins %s to %s on the storefront origin", (root, path, expected) => {
  const gifts = { counting: { mode: "only", collections: [] }, tiers: [] }
  const html = storefront().renderFileSync("rewards-data", {
    routes: { root_url: root },
    proxy_path: path,
    cart: {},
    shop: { currency: "USD", metafields: { $app: { "storefront-rewards": { value: { gifts } } } } }
  })
  expect(html).toContain(JSON.stringify(expected + "/rewards-cart"))
})

const variants = Array.from({ length: 21 }, (_, i) => ({
  id: 301 + i,
  product: {
    title: `Product ${i}`,
    variants: Array.from({ length: 250 }, (_, index) => ({ id: index + 1 }))
  },
  available: true,
  price: 1100
}))
const tiers = Array.from({ length: 3 }, (_, i) => ({
  id: `tier${i}`,
  minimum: 100 * (i + 1),
  gifts: variants.slice(i * 7, i * 7 + 7).map(({ id }) => ({
    id: `gift${id}`,
    variantId: String(id),
    type: "product",
    count: 1
  }))
}))

function renderCatalog({
  tags,
  restricted = false,
  refs = variants,
  collection,
  marketId,
  validUntil = 4102444800
}: {
  tags?: string[]
  restricted?: boolean
  refs?: typeof variants
  collection?: number | null
  marketId?: number
  validUntil?: number
} = {}) {
  const members = { match: "any", tags: ["Member"] }
  const gifts = {
    tiers: tiers.map((tier, i) => ({ ...tier, customers: restricted && i === 1 ? members : null })),
    counting:
      collection === undefined ? null : { mode: "only", collections: [{ id: "8", handle: "club", title: "Club" }] }
  }
  const freeShipping = {
    validUntil,
    markets: marketId ? { "12": 75 } : null,
    customers: members,
    minimums: [{ countries: ["US"], minimum: 100 }]
  }
  const product = { id: 44, collections: [{ id: 8 }] }
  const html = storefront(tags).renderFileSync("rewards-data", {
    routes: { root_url: "/" },
    localization: { market: { id: marketId }, country: { iso_code: "US" } },
    cart: { currency: { iso_code: "USD" }, items: [{ product }, { product: { id: 45, collections: [] } }] },
    product,
    collections: collection ? { club: { id: collection } } : {},
    shop: {
      currency: "USD",
      metafields: {
        $app: {
          "storefront-rewards": { value: { gifts, freeShipping } },
          "rewards-variants": { value: refs }
        }
      }
    }
  })
  const payload = html.slice(html.indexOf(">", html.indexOf("<script")) + 1, html.lastIndexOf("</script>"))
  const result: unknown = JSON.parse(payload)
  return result
}

it("renders all unrestricted choices by reference beyond the first 250 variants and omits only a stale reference", () => {
  for (const refs of [variants, variants.filter(({ id }) => id !== 309)]) {
    expect(renderCatalog({ refs })).toMatchObject({
      gifts: {
        tiers: tiers.map(({ id, gifts }) => ({
          id,
          gifts: gifts
            .filter((gift) => refs.some((ref) => String(ref.id) === gift.variantId))
            .map(({ variantId }) => ({ variantId, available: true }))
        }))
      }
    })
  }
})

it.each([{ tags: undefined }, { tags: ["Visitor"] }, { tags: ["Member"] }])(
  "checks per-tier and shipping access for %j",
  ({ tags }) => {
    const result = renderCatalog({ tags, restricted: true })
    const permitted = tags?.includes("Member")
    expect(result).toMatchObject({
      gifts: { tiers: (permitted ? ["tier0", "tier1", "tier2"] : ["tier0", "tier2"]).map((id) => ({ id })) },
      shipping: permitted ? { minimum: 100 } : null
    })
  }
)

it("counts only verified collections and withholds gifts after a collection disappears or changes identity", () => {
  expect(renderCatalog({ collection: 8 })).toMatchObject({ gifts: { skip: { "44": false, "45": true } } })
  expect(renderCatalog({ collection: null })).toMatchObject({ gifts: null })
  expect(renderCatalog({ collection: 9 })).toMatchObject({ gifts: null })
})

it("matches the exact market and never falls back to old profile countries", () => {
  expect(renderCatalog({ marketId: 12 })).toMatchObject({ shipping: { minimum: 75 } })
  expect(renderCatalog({ marketId: 13, tags: ["Member"] })).toMatchObject({ shipping: null })
  expect(renderCatalog({ marketId: 12, validUntil: 1 })).toMatchObject({ shipping: null })
})

it("does not inspect a proxy path when no gift counting URL can be used", () => {
  const value = storefront().renderFileSync("rewards-data", {
    routes: { root_url: "/" },
    cart: {},
    get proxy_path() {
      throw new Error("Unexpected proxy lookup")
    },
    shop: { currency: "USD", metafields: { $app: {} } }
  })
  expect(value).not.toContain("rewards-cart")
})
