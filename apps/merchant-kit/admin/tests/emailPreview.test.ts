import { describe, expect, it } from "vitest"
import { previewDocument } from "../src/emails/preview"

describe("the preview's document", () => {
  it("opens links in a new tab from the email's head", () => {
    expect(previewDocument('<!DOCTYPE html><html><head lang="en"><title>Back</title></head></html>')).toBe(
      '<!DOCTYPE html><html><head lang="en"><base target="_blank"><title>Back</title></head></html>'
    )
  })

  it("keeps the doctype first when the email has no head", () => {
    expect(previewDocument("<!doctype html>\n<p>Back</p>")).toBe('<!doctype html><base target="_blank">\n<p>Back</p>')
  })

  it("leads a fragment with it", () => {
    expect(previewDocument("<p>Back</p>")).toBe('<base target="_blank"><p>Back</p>')
  })

  it("isn't fooled by a header element", () => {
    expect(previewDocument("<header>Shop</header><p>Back</p>")).toBe(
      '<base target="_blank"><header>Shop</header><p>Back</p>'
    )
  })
})
