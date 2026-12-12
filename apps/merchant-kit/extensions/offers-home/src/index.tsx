import { render } from "preact"
import { OffersHome } from "./OffersHome"

export default async () => {
  render(<OffersHome api={shopify} />, document.body)
}
