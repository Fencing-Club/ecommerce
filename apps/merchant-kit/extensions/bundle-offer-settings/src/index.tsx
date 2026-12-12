import { render } from "preact"
import { BundleOfferSettings } from "./BundleOfferSettings"

// No `@shopify/ui-extensions/preact` import: it only hands the admin Preact's signals, and the panel reads the
// discount's classes once, so it doesn't need them or the `@preact/signals` package they come from.
export default async () => {
  render(<BundleOfferSettings api={shopify} />, document.body)
}
