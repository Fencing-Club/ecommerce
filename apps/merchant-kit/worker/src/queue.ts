// The SQS queue Shopify's events wait in (see events.ts). The queue keeps a message until the Worker removes it, and
// moves one that fails five times to its dead-letter queue, which keeps it for 14 days. See docs/events.md.
import { DeleteMessageCommand, ReceiveMessageCommand, SQSClient } from "@aws-sdk/client-sqs"
import { type ShopifyEvent, shopifyEvent } from "./events"
import type { Env } from "./shopify"

/** A message read from the queue, with the handle that removes it. */
export interface QueueMessage {
  body: string
  handle: string
  messageId?: string
  sentAt?: number
  deliveries?: number
}

export interface EventQueue {
  receive(): Promise<QueueMessage[]>
  remove(handle: string): Promise<void>
}

/** The most messages SQS returns at once. */
const batchSize = 10

// Only prefetch a few batches within the queue's 60-second visibility window.
const batchLimit = 32
const parallelShops = 3
const pollFor = 35_000
const startWithin = 45_000

/** The queue's region, from its URL: https://sqs.<region>.amazonaws.com/<account>/<name>. */
const queueRegion = (url: string) => url.match(/^https:\/\/sqs\.([a-z0-9-]+)\.amazonaws\.com\//)?.[1]

/** The Worker's queue, or null until its URL and AWS keys are set. */
export function sqsQueue(env: Env): EventQueue | null {
  const url = env.SHOPIFY_EVENTS_QUEUE_URL
  const region = url ? queueRegion(url) : undefined
  if (!url || !region || !env.AWS_ACCESS_KEY_ID || !env.AWS_SECRET_ACCESS_KEY) {
    return null
  }
  // A Worker has no AWS credential chain, so the client gets its region and keys directly.
  const sqs = new SQSClient({
    region,
    maxAttempts: 2,
    credentials: { accessKeyId: env.AWS_ACCESS_KEY_ID, secretAccessKey: env.AWS_SECRET_ACCESS_KEY }
  })
  return {
    async receive() {
      // Long polling asks every SQS server, so a message is never missed, and returns as soon as one arrives.
      const { Messages = [] } = await sqs.send(
        new ReceiveMessageCommand({
          QueueUrl: url,
          MaxNumberOfMessages: batchSize,
          WaitTimeSeconds: 1,
          MessageSystemAttributeNames: ["SentTimestamp", "ApproximateReceiveCount"]
        })
      )
      return Messages.flatMap((message) =>
        message.ReceiptHandle
          ? [
              {
                body: message.Body ?? "",
                handle: message.ReceiptHandle,
                messageId: message.MessageId,
                sentAt: Number(message.Attributes?.SentTimestamp),
                deliveries: Number(message.Attributes?.ApproximateReceiveCount)
              }
            ]
          : []
      )
    },
    async remove(handle) {
      await sqs.send(new DeleteMessageCommand({ QueueUrl: url, ReceiptHandle: handle }))
    }
  }
}

/** Normalize refund IDs and Shopify Order GIDs to the same dependency.
 * A malformed order message cannot prove independence from another order. */
function orderKey(event: ShopifyEvent | null) {
  if (
    !event ||
    !["orders/create", "orders/cancelled", "refunds/create", "fulfillments/create", "fulfillments/update"].includes(
      event.topic
    )
  ) {
    return undefined
  }
  const data = event.payload
  if (!data || typeof data !== "object") {
    return "?"
  }
  const value =
    event.topic === "refunds/create" || event.topic.startsWith("fulfillments/")
      ? Reflect.get(data, "order_id")
      : (Reflect.get(data, "admin_graphql_api_id") ?? Reflect.get(data, "id"))
  if (typeof value !== "number" && typeof value !== "string") {
    return "?"
  }
  return /^(?:gid:\/\/shopify\/Order\/)?(\d+)$/.exec(String(value))?.[1] ?? "?"
}

type Delivery = {
  message: QueueMessage
  key?: string
  rebuild: boolean
  triggeredAt?: number
  order?: string
  boundary: boolean
}

type Lane = { scope: string; shop: string; deliveries: Delivery[] }

/** A single drain keeps only a bounded lookahead. Every shop has one place in the ready queue,
 * regardless of how many events it sent. A completed handler joins the tail if more work arrived.
 * Only adjacent full rebuilds can share a call. An order or lifecycle event always breaks a run.
 */
export async function readQueue(
  queue: EventQueue,
  handle: (body: string, shop: string) => Promise<void>,
  rebuildTopics: ReadonlySet<string> = new Set()
) {
  const started = Date.now()
  const stats = {
    read: 0,
    acknowledged: 0,
    retries: 0,
    duplicates: 0,
    coalesced: 0,
    failed: 0,
    deleteFailures: 0,
    receiveFailures: 0,
    deferred: 0,
    oldestMs: 0,
    slowestMs: 0
  }
  const completed = new Set<string>()
  const failedOrders = new Map<string, Set<string>>()
  const failedBoundary = new Set<string>()
  const lanes = new Map<string, Lane>()
  const ready: Lane[] = []
  const active = new Set<Promise<void>>()
  let pending = 0
  let polls = 0
  let empty = false
  let receiving: Promise<void> | undefined

  function enqueue(message: QueueMessage) {
    stats.read++
    if (message.sentAt && Number.isFinite(message.sentAt)) {
      stats.oldestMs = Math.max(stats.oldestMs, Date.now() - message.sentAt)
    }
    if ((message.deliveries ?? 1) > 1) {
      stats.retries++
    }
    const event = shopifyEvent(message.body)
    const shop = event?.shop ?? ""
    const scope = JSON.stringify([event?.source, shop])
    const id = event?.deliveryId || message.messageId
    const key = event && id ? JSON.stringify([scope, event.topic, id]) : undefined
    let lane = lanes.get(scope)
    if (!lane) {
      lane = { scope, shop, deliveries: [] }
      lanes.set(scope, lane)
      ready.push(lane)
    }
    lane.deliveries.push({
      message,
      key,
      rebuild: !!event && rebuildTopics.has(event.topic),
      triggeredAt: event?.triggeredAt,
      order: orderKey(event),
      boundary:
        event?.topic === "app/uninstalled" || event?.topic === "shop/redact" || event?.topic === "customers/redact"
    })
    pending++
  }

  async function poll() {
    try {
      const messages = await queue.receive()
      empty = messages.length === 0
      for (const message of messages) {
        enqueue(message)
      }
    } catch {
      stats.receiveFailures++
      empty = true
    }
  }

  async function next(lane: Lane) {
    const first = lane.deliveries.shift()
    if (!first) {
      return
    }
    const group = [first]
    let current = first
    const duplicate = !!first.key && completed.has(first.key)
    if (first.rebuild && !duplicate) {
      while (lane.deliveries[0]?.rebuild) {
        const candidate = lane.deliveries.shift()
        if (!candidate) {
          break
        }
        group.push(candidate)
        // A stale pre-install event cannot stand in for a newer authorized rebuild.
        if ((candidate.triggeredAt ?? 0) > (current.triggeredAt ?? 0)) {
          current = candidate
        }
      }
    }
    pending -= group.length
    const begin = Date.now()
    if (!duplicate) {
      // Never let a failure consume a dependent receipt. A rebuild failure
      // must not prevent cancellation, and privacy work always gets a turn.
      const blocked = failedOrders.get(lane.scope)
      if (
        (!first.boundary && failedBoundary.has(lane.scope)) ||
        (first.order && blocked && (first.order === "?" || blocked.has("?") || blocked.has(first.order)))
      ) {
        stats.deferred += group.length
        return
      }
      try {
        await handle(current.message.body, lane.shop)
      } catch {
        stats.failed += group.length
        if (first.boundary) {
          failedBoundary.add(lane.scope)
        }
        if (first.order) {
          const ids = blocked ?? new Set<string>()
          ids.add(first.order)
          failedOrders.set(lane.scope, ids)
        }
        return
      } finally {
        stats.slowestMs = Math.max(stats.slowestMs, Date.now() - begin)
      }
    }
    // Record completion before acknowledging. A failed delete must never repeat
    // the effect in this drain. Later invocations still require idempotent handlers.
    for (const { key, message } of group) {
      if (key && completed.has(key)) {
        stats.duplicates++
      } else if (message !== first.message) {
        stats.coalesced++
      }
      if (key) {
        completed.add(key)
      }
      try {
        await queue.remove(message.handle)
        stats.acknowledged++
      } catch {
        stats.deleteFailures++
      }
    }
  }

  for (;;) {
    const elapsed = Date.now() - started
    if (!receiving && !empty && pending < 2 * batchSize && polls < batchLimit && elapsed < pollFor) {
      polls++
      receiving = poll().finally(() => {
        receiving = undefined
      })
    }
    while (ready.length && active.size < parallelShops && elapsed < startWithin) {
      const lane = ready.shift()
      if (!lane) {
        break
      }
      const task = next(lane).finally(() => {
        active.delete(task)
        if (lane.deliveries.length) {
          ready.push(lane)
        } else {
          lanes.delete(lane.scope)
        }
      })
      active.add(task)
    }
    if (!active.size && !receiving) {
      break
    }
    await Promise.race(receiving ? [...active, receiving] : active)
  }
  stats.deferred += pending
  if (stats.read || stats.receiveFailures) {
    const result = { ...stats, durationMs: Date.now() - started }
    if (stats.failed || stats.receiveFailures || stats.deleteFailures || stats.deferred) {
      console.error("Shopify queue needs attention", result)
    } else if (
      stats.retries ||
      stats.duplicates ||
      stats.oldestMs >= 60_000 ||
      result.durationMs >= pollFor ||
      stats.read > 100
    ) {
      console.warn("Shopify queue pressure", result)
    }
  }
  return stats.read
}
