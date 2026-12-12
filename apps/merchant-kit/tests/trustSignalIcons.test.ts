import { readFileSync } from "node:fs"
import { expect, it } from "vitest"
import { iconShapes as written } from "../admin/src/trustSignals/icons"
import { iconShapes, iconSnippet, iconSnippetPath } from "../scripts/trustSignalIcons"

// When these fail, run `node scripts/trustSignalIcons.ts` in apps/merchant-kit.
it("keeps the storefront snippet and the admin's icons in step with trustSignalIcons", () => {
  expect(readFileSync(iconSnippetPath, "utf8")).toBe(iconSnippet())
  expect(written).toEqual(iconShapes())
})
