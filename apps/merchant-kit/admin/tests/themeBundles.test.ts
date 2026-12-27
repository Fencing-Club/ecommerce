import { expect, it } from "vitest"
import { bundlePlacements, bundleEditorUrl, placementIssues } from "../src/offers/themeBundles"
const app = "shopify://apps/merchant-kit/blocks/bundle-offers/123"
const template = (type: string, disabled = false, order = ["product_content"]) => ({
  filename: "templates/product.alternate.json",
  content: JSON.stringify({
    order,
    sections: {
      product_content: { type: "detail", blocks: { group: { type: "column", disabled, blocks: { bundle: { type } } } } }
    }
  })
})
const main = { filename: "sections/detail.liquid", content: '{% schema %}{"blocks":[{"type":"@app"}]}{% endschema %}' }
const native = { filename: "blocks/price-breaks.liquid", content: "{% render 'tier-list' %}" }
const snippet = {
  filename: "snippets/tier-list.liquid",
  content:
    '<div data-mk-bundle-native="main" data-product="{{product.id}}">{{shop.metafields.app.storefront-bundles.value}}</div>'
}
it("checks app ownership, active ancestry and the actual section ID", () => {
  const targets = new Map<string, string>()
  const alternate = template(app)
  const base = { ...template(app, true), filename: "templates/product.json" }
  const placements = bundlePlacements([main, base, alternate], targets)
  expect(placements.get("product.alternate")).toBe("app")
  expect(placements.get("product")).toBe("missing")
  expect(bundlePlacements([template(app.replace("merchant-kit", "other")), main]).get("product.alternate")).toBe(
    "missing"
  )
  expect(bundlePlacements([template(app, false, []), main]).get("product.alternate")).toBe("unknown")
  const theme = { id: "123", name: "Example", placements, targets }
  const editor = new URL(bundleEditorUrl(theme, "product", "key", "https://shop.example/products/tee?variant=2"))
  expect(editor.searchParams.get("target")).toBe("sectionId:product_content")
  expect(editor.searchParams.get("previewPath")).toBe("/products/tee?variant=2")
  expect(bundleEditorUrl(theme, "product.alternate", "key")).not.toContain("addAppBlockId")
  const item = { id: "1", title: "Example", price: 5, collectionIds: new Set<string>() }
  expect(placementIssues(theme, [item, { ...item, template: "product.alternate" }])).toHaveLength(1)
})
it("requires an active native contract and ignores examples and comments", () => {
  const file = template("price-breaks")
  expect(bundlePlacements([file, main, native, snippet]).get("product.alternate")).toBe("native")
  for (const comment of [true, false]) {
    const source = [native, snippet].map((part, i) =>
      i === Number(comment) ? { ...part, content: "{% comment %}" + part.content + "{% endcomment %}" } : part
    )
    expect(bundlePlacements([file, main, ...source]).get("product.alternate")).toBe("missing")
  }
})
it("keeps a safe Apps-section target when the main section has no app slots", () => {
  const placements = bundlePlacements([template("text"), { ...main, content: "{% schema %}{}{% endschema %}" }])
  expect(placements.get("product.alternate")).toBe("unsupported")
  expect(bundleEditorUrl({ id: "2", name: "Test", placements }, "product.alternate", "key")).toContain(
    "target=newAppsSection"
  )
})

it("does not treat a saved block name with only commented examples as an enabled renderer", () => {
  const saved = template("_buy-bundle")
  const block = {
    filename: "blocks/_buy-bundle.liquid",
    content: "{% comment %}{% render 'product-bundle' %}{% endcomment %}"
  }
  const commented = { filename: "snippets/product-bundle.liquid", content: "<!--" + snippet.content + "-->" }
  expect(bundlePlacements([saved, main, block, commented]).get("product.alternate")).toBe("missing")
})
