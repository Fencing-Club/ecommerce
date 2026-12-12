// Shopify's events reach the Worker through Amazon EventBridge and an SQS queue, not over HTTPS: Shopify sends each one
// to the app's EventBridge source, a rule forwards it to the queue, and the Worker reads the queue each minute (see
// queue.ts). Each message is the EventBridge event, whose detail carries the webhook's headers as metadata and its body
// as the payload. See docs/events.md.
import { shopDomain } from "./shopify"

/** One Shopify event: its topic, the shop it's for and its payload. */
export interface ShopifyEvent {
  topic: string
  shop: string
  payload: unknown
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null

/** A metadata value by header name, which Shopify may send in any case. */
function header(metadata: Record<string, unknown>, name: string) {
  const entry = Object.entries(metadata).find(([key]) => key.toLowerCase() === name)
  return typeof entry?.[1] === "string" ? entry[1] : ""
}

/** The Shopify event in a queue message, or null when the message isn't one, such as one sent to the queue by hand. */
export function shopifyEvent(body: string): ShopifyEvent | null {
  let event: unknown
  try {
    event = JSON.parse(body)
  } catch {
    return null
  }
  if (!isRecord(event) || !isRecord(event.detail) || !isRecord(event.detail.metadata)) {
    return null
  }
  const topic = header(event.detail.metadata, "x-shopify-topic")
  const shop = header(event.detail.metadata, "x-shopify-shop-domain")
  if (!topic || !shopDomain.test(shop)) {
    return null
  }
  return { topic, shop, payload: event.detail.payload }
}
