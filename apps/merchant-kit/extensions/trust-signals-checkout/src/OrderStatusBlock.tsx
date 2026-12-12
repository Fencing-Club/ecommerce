import { render } from "preact"
import { TrustSignalsBlock } from "./TrustSignalsBlock"

// No `@shopify/ui-extensions/preact` import: it only hands checkout Preact's signals, and the block reads its values
// once, as the page opens, so it doesn't need them or the `@preact/signals` package they come from.

export default async () => {
  render(<TrustSignalsBlock api={shopify} now={new Date()} />, document.body)
}
