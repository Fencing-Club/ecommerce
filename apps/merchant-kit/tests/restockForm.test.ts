import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import type { AdminQuery } from "../shared/adminApi"
import { placementFor, productPlacements, productPreview, signupEditor, signupTheme } from "../shared/restockForm"
import { liveThemeFiles, parseThemeJson } from "../shared/themeFiles"

const own = { type: "shopify://apps/merchant-kit/blocks/back-in-stock/fake-uuid" }
const template = (node: unknown, templateName = "product") => ({
  filename: "templates/" + templateName + ".json",
  content: JSON.stringify({ sections: { product_content: node }, order: ["product_content"] })
})
const source = {
  filename: "sections/store-detail.liquid",
  content:
    '{% liquid\n for block in section.blocks\n render block\n endfor\n%}\n{% schema %}{"blocks":[{"type":"@app"}]}{% endschema %}'
}
const group = { type: "group", blocks: { nested: own } }
const main = { type: "store-detail", blocks: { group } }
const nodes = (files: (typeof source)[]) => files.map((f) => ({ filename: f.filename, body: { content: f.content } }))
const theme = {
  id: "gid://shopify/OnlineStoreTheme/9",
  name: "Test",
  role: "MAIN",
  processing: false,
  processingFailed: false,
  updatedAt: "2026-12-01T00:00:00Z"
}
const response = (files: (typeof source)[], changes: Record<string, unknown> = {}, after: string | null = null) => ({
  themes: {
    nodes: [
      {
        ...theme,
        files: { nodes: nodes(files), pageInfo: { hasNextPage: after !== null, endCursor: after } },
        ...changes
      }
    ]
  }
})

describe("Signup placement on the published theme", () => {
  it("parses theme comments and trailing commas without touching quoted values", () => {
    expect(parseThemeJson('/*note*/{"text":"// /* ,} */",// next\n"items":[1,2,],}')).toEqual({
      text: "// /* ,} */",
      items: [1, 2]
    })
    expect(parseThemeJson('{"x":/* unfinished')).toBeUndefined()
  })
  it("uses reachable blocks, including nested placements and non-main app sections", () => {
    const inspect = (section: unknown) => productPlacements([template(section)], [source])[0]
    expect(inspect(main).installed).toBe("app")
    for (const section of [
      { ...main, disabled: true },
      { ...main, block_order: [] },
      { ...main, blocks: { group: { ...group, disabled: true } } },
      { ...main, blocks: { block: { type: own.type.replace("merchant-kit", "other") } } }
    ]) {
      expect(inspect(section).installed).toBeNull()
    }
    const empty = inspect({ type: main.type })
    expect(signupEditor("api", empty)).toBe(
      "shopify://admin/themes/current/editor?template=product&addAppBlockId=api/back-in-stock&target=sectionId:product_content"
    )
    expect(signupEditor("api", inspect(main))).not.toContain("addAppBlockId")
    expect(
      productPlacements(
        [template(main)],
        [{ ...source, content: "{% comment %}" + source.content + "{% endcomment %}" }]
      )[0].installed
    ).toBeNull()
    expect(productPlacements([template({ type: main.type })], [{ ...source, content: "<div></div>" }])[0].target).toBe(
      "newAppsSection"
    )
    expect(productPreview("https://shop.example/p?variant=1&view=full", "gid://shopify/ProductVariant/42").search).toBe(
      "?variant=42&view=full"
    )
  })
  it("reads the assigned alternate template without treating the default as installed", async () => {
    const query: AdminQuery = async (doc, opts) => {
      const files = String(opts?.variables?.filenames).includes("templates/")
        ? [template({ type: main.type }), template(main, "product.sale")]
        : [source]
      return Response.json({
        data: doc.includes("RestockSetup")
          ? {
              productVariants: {
                nodes: [
                  {
                    id: "variant",
                    sellableOnlineQuantity: 0,
                    inventoryPolicy: "DENY",
                    inventoryItem: { tracked: true },
                    product: { status: "ACTIVE", publishedAt: "today", templateSuffix: "sale" }
                  }
                ]
              }
            }
          : response(files)
      }).json()
    }
    const setup = await signupTheme(query)
    expect(placementFor(setup)?.installed).toBe("app")
    expect(placementFor(setup, "product")?.installed).toBeNull()
    expect(placementFor(setup, "product.missing")).toBeUndefined()
  })
  it("rejects incomplete pages, unreadable bodies, unpublished themes and theme changes", async () => {
    for (const changes of [
      { role: "UNPUBLISHED" },
      { processing: true },
      { processingFailed: true },
      { id: "other" },
      { updatedAt: "later" },
      { files: { nodes: [{ filename: "missing", body: null }], pageInfo: { hasNextPage: false } } },
      { files: { nodes: [], pageInfo: { hasNextPage: true, endCursor: null } } }
    ]) {
      await expect(
        liveThemeFiles(
          async (_, opts) =>
            Response.json({
              data: opts?.variables?.after ? response([], changes) : response([template(main)], {}, "next")
            }).json(),
          ["templates/*.json"]
        )
      ).rejects.toThrow(/theme/i)
    }
    expect(await signupTheme(async () => ({ errors: [{ message: "read_themes" }] }))).toBeNull()
  })
  it("honors the native section contract only on the enabled product template", () => {
    const file = (filename: string) => ({
      filename,
      content: readFileSync("../../packages/fc-theme-base/" + filename, "utf8")
    })
    const templates = [file("templates/product.json"), file("templates/product.gift-card.json")]
    expect(productPlacements(templates, [file("sections/main-product.liquid")]).map((p) => p.installed)).toEqual([
      "native",
      null
    ])
    const alternate = {
      type: "store-detail",
      settings: { enabled_here: true },
      blocks: { note: { type: "my-placement" } }
    }
    const native = {
      ...source,
      content: '<div data-mk-restock-native-section="enabled_here:my-placement"></div>' + source.content
    }
    expect(productPlacements([template(alternate)], [native])[0].installed).toBe("native")
    expect(productPlacements([template({ ...alternate, block_order: [] })], [native])[0].installed).toBeNull()
  })
})
