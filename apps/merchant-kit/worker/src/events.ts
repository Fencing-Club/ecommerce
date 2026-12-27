// Shopify's events reach the Worker through Amazon EventBridge and an SQS queue, not over HTTPS: Shopify sends each one
// to the app's EventBridge source, a rule forwards it to the queue, and the Worker reads the queue each minute (see
// queue.ts). Each message is the EventBridge event, whose detail carries the webhook's headers as metadata and its body
// as the payload. See docs/events.md.
import { isObject } from "../../shared/valueGuards"
import { shopDomain } from "./shopify"

/** One Shopify event: its topic, the shop it's for and its payload. */
export interface ShopifyEvent {
  source?: string
  topic: string
  shop: string
  payload: unknown
  triggeredAt?: number
  deliveryId?: string
}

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
  if (!isObject(event) || !isObject(event.detail) || !isObject(event.detail.metadata)) {
    return null
  }
  const topic = header(event.detail.metadata, "x-shopify-topic")
  const shop = header(event.detail.metadata, "x-shopify-shop-domain")
  if (!topic || !shopDomain.test(shop)) {
    return null
  }
  const deliveryId =
    header(event.detail.metadata, "x-shopify-event-id") || (typeof event.id === "string" ? event.id : "")
  const triggered = header(event.detail.metadata, "x-shopify-triggered-at")
  const triggeredAt = Date.parse(triggered || (typeof event.time === "string" ? event.time : ""))
  return {
    topic,
    shop,
    ...(typeof event.source === "string" ? { source: event.source } : {}),
    payload: event.detail.payload,
    deliveryId,
    triggeredAt: Number.isFinite(triggeredAt) ? triggeredAt : undefined
  }
}
