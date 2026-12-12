import { readFileSync } from "node:fs"
import { expect, it } from "vitest"
import { iconSnippet, iconSnippetPath } from "../scripts/trustSignalIcons"

it("keeps the storefront icon snippet in step with trustSignalIcons", () => {
  expect(readFileSync(iconSnippetPath, "utf8"), "Run `node scripts/trustSignalIcons.ts` in apps/merchant-kit.").toBe(
    iconSnippet()
  )
})
