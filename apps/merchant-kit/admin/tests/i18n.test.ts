import { describe, expect, it } from "vitest"
import { createI18n } from "../src/adminApi"

const messages = {
  heading: "Bundle and save",
  limit: { value: "{{count}} of {{max}}" },
  products: { one: "1 product", other: "{{count}} products" },
  offer: "{{title}} is live"
}

describe("translations", () => {
  const { translate } = createI18n("en-US", messages)

  it("reads a nested message", () => {
    expect(translate("heading")).toBe("Bundle and save")
  })

  it("picks the form for the count", () => {
    expect(translate("products", { count: 1 })).toBe("1 product")
    expect(translate("products", { count: 0 })).toBe("0 products")
  })

  it("fills in each option, with numbers in the user's format", () => {
    expect(translate("products", { count: 1200 })).toBe("1,200 products")
    expect(translate("limit.value", { count: 23, max: 25 })).toBe("23 of 25")
    expect(translate("offer", { title: "Small parts" })).toBe("Small parts is live")
  })

  it("leaves a placeholder it has no option for", () => {
    expect(translate("offer")).toBe("{{title}} is live")
  })

  it("gives the key for a message it doesn't have", () => {
    expect(translate("missing.key")).toBe("missing.key")
  })

  it("formats in the user's language", () => {
    const german = createI18n("de-DE", messages)
    expect(german.translate("products", { count: 1200 })).toBe("1.200 products")
    expect(german.formatCurrency(12.5, { currency: "EUR" })).toMatch(/^12,50\s€$/)
  })
})
