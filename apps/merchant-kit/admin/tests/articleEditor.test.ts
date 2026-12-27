// @vitest-environment happy-dom
import { Editor } from "@tiptap/core"
import { afterEach, beforeEach, expect, it } from "vitest"
import { articleExtensions, imageUrl, insertLink, linkAttributes, parseSource } from "../src/blogWriter/articleEditor"
import { articleFile } from "../src/blogWriter/draft"

let editor: Editor
beforeEach(() => {
  editor = new Editor({ extensions: articleExtensions, content: "<p>Original</p>" })
})
afterEach(() => editor.destroy())

it.each([
  ["product", "products/scale", "Product"],
  ["page", "pages/returns", "Page"],
  ["article", "blogs/journal/brewing", "Article"]
])("keeps %s metadata through edits, HTML export and unlink", (kind, path, type) => {
  const href = "https://shop.example/" + path
  const id = "gid://shopify/" + type + "/9876543210987654321"
  editor.commands.selectAll()
  insertLink(editor, href, "Original", id)
  for (const format of ["html", "markdown"] as const) {
    const next = parseSource(editor, format, format === "html" ? editor.getHTML() : editor.getMarkdown())
    editor.commands.setContent(next.toJSON())
    const html = articleFile("Title", editor)
    expect(html).toContain('class="mk-reference"')
    expect(html).toContain('data-reference-type="' + kind + '"')
    expect(html).toContain("data-" + kind + '-id="9876543210987654321"')
    expect(html).not.toContain("gid://")
  }
  editor.commands.selectAll()
  editor.commands.setLink(linkAttributes("https://example.net/elsewhere"))
  expect(editor.getHTML()).not.toContain("mk-reference")
  expect(editor.getHTML()).not.toContain("data-product")
  editor.commands.unsetLink()
  expect(editor.getHTML()).toBe("<p>Original</p>")
})

it("keeps ordinary links plain and drops stale IDs when editing an address in source", () => {
  editor.commands.setContent(
    '<p><a class="mk-reference" data-reference-type="product" data-product-id="17" data-product-handle="beans" href="https://shop.example/products/beans">Beans</a></p>'
  )
  expect(editor.getHTML()).toContain('data-product-id="17"')
  const next = parseSource(editor, "html", editor.getHTML().replace("shop.example", "elsewhere.example"))
  editor.commands.setContent(next.toJSON())
  expect(editor.getHTML()).not.toMatch(/mk-reference|data-product/u)
})

it("keeps images, links, lists, quotes, tables and code through Markdown and HTML edits", () => {
  const md = [
    "## Recipe",
    "",
    "> Change one thing.",
    "",
    "![A cup](https://example.org/cup.jpg)",
    "",
    "- **Filters**",
    "- [Brew guide](https://example.org/brew)",
    "",
    "| Beans | Water |",
    "| --- | --- |",
    "| 20 g | 300 g |",
    "",
    "~~~js",
    "let count = 2",
    "~~~"
  ].join("\n")
  const doc = parseSource(editor, "markdown", md)
  editor.commands.setContent(doc.toJSON())
  const html = editor.getHTML()
  for (const element of ["h2", "blockquote", "img", "ul", "strong", "a", "table", "pre"]) {
    expect(html).toContain("<" + element)
  }
  expect(html).toContain('alt="A cup"')
  const restored = parseSource(editor, "html", html)
  editor.commands.setContent(restored.toJSON())
  expect(editor.getMarkdown()).toContain("https://example.org/cup.jpg")
  expect(editor.getMarkdown()).toContain("Brew guide")
  expect(articleFile("<Recipe>", editor)).toContain("<h1>&lt;Recipe&gt;</h1>")
  expect(editor.getHTML()).toContain("<blockquote>")
})

it.each([
  "<script>alert(1)</script>",
  '<img src="javascript:bad">',
  '<a href="data:text/html,abc">bad</a>',
  '<p onclick="bad()">demo</p>',
  '<iframe src="https://example.org"></iframe>'
])("rejects unsafe HTML without changing the draft: %s", (value) => {
  expect(() => parseSource(editor, "html", value)).toThrow(/Invalid|Unsupported/)
  expect(editor.getText()).toBe("Original")
})
it("rejects unsafe Markdown targets and unsupported image sources", () => {
  expect(() => parseSource(editor, "markdown", "[bad](javascript:alert)")).toThrow("Invalid link")
  expect(() => parseSource(editor, "markdown", "![bad](data:image/svg+xml,abc)")).toThrow("Invalid image")
  expect(imageUrl("file:///test")).toBeUndefined()
  expect(imageUrl("https://user:pass@example.org/")).toBeUndefined()
  expect(imageUrl("data:image/png;base64,AA==")).toBeDefined()
})
