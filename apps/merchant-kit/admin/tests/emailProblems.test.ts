import { describe, expect, it } from "vitest"
import { createI18n } from "../src/adminApi"
import { problemMessage } from "../src/emails/problems"

const { translate } = createI18n("en")
const message = (problem: Parameters<typeof problemMessage>[2]) => problemMessage(translate, "back-in-stock", problem)

describe("a template problem in the editor's words", () => {
  it("leads a body problem with its line", () => {
    expect(message({ part: "html", code: "unclosed-block", name: "if", line: 59, column: 7 })).toBe(
      "Line 59: {% if %} needs a matching {% endif %}."
    )
  })

  it("leaves the line off a subject problem, which is one line", () => {
    expect(message({ part: "subject", code: "unknown-variable", name: "product.nme", line: 1, column: 4 })).toBe(
      "product.nme isn't a variable in this email."
    )
  })

  it("names what each email needs a required variable for", () => {
    expect(message({ part: "html", code: "required", name: "unsubscribe_url" })).toBe(
      "Add {{ unsubscribe_url }} so customers can stop these emails."
    )
  })

  it("asks for an empty part", () => {
    expect(message({ part: "subject", code: "empty" })).toBe("Add a subject.")
    expect(message({ part: "html", code: "empty" })).toBe("Add the email body.")
  })

  it("names the block an end tag would close", () => {
    expect(message({ part: "html", code: "stray-end", name: "endfor", line: 3 })).toBe(
      "Line 3: {% endfor %} has no {% for %} before it."
    )
  })

  it("names the delimiter left open", () => {
    expect(message({ part: "subject", code: "unclosed-output" })).toBe("{{ needs a matching }}.")
    expect(message({ part: "subject", code: "unclosed-tag" })).toBe("{% needs a matching %}.")
  })

  it("gives the limit for a template too long to keep", () => {
    expect(message({ part: "html", code: "too-long" })).toBe(
      "Keep the subject and body under 100,000 characters together."
    )
  })

  it("passes on Liquid's own words for anything else", () => {
    expect(message({ part: "html", code: "liquid", message: "duplicated else", line: 4 })).toBe(
      "Line 4: Liquid can't read this: duplicated else"
    )
  })
})
