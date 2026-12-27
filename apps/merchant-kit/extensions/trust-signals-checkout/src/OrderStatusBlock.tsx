import { renderTrustSignals } from "./TrustSignalsBlock"

export default async () => {
  renderTrustSignals(shopify, document.body, "order_status")
}
