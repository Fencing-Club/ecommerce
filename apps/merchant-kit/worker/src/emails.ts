// What the Emails page needs from each email the app sends, beyond its template: the values its preview and test send
// render with. Each kind in templates.ts has an entry, so a new email can't be missed. See docs/emails.md.
import { backInStockPreview } from "./restock"
import type { Env } from "./shopify"
import type { TemplateKind } from "./templates"
import { vacationPreview } from "./vacation"

/** An email's values for the preview, the shop's currency for `money`, and the shop's name and owner's address. */
export type PreviewContext = {
  values: Record<string, unknown>
  currency: string
  shopName: string
  ownerEmail: string
}

/** Each email's preview values, from what the page sent, such as the product staff picked to preview with. */
export const previews = {
  "back-in-stock": backInStockPreview,
  vacation: vacationPreview
} satisfies Record<TemplateKind, (env: Env, shop: string, input: Record<string, unknown>) => Promise<PreviewContext>>
