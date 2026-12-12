// The SQS queue Shopify's events wait in (see events.ts). The queue keeps a message until the Worker removes it, and
// moves one that fails five times to its dead-letter queue, which keeps it for 14 days. See docs/events.md.
import { DeleteMessageCommand, ReceiveMessageCommand, SQSClient } from "@aws-sdk/client-sqs"
import type { Env } from "./shopify"

/** A message read from the queue, with the handle that removes it. */
export interface QueueMessage {
  body: string
  handle: string
}

export interface EventQueue {
  receive(): Promise<QueueMessage[]>
  remove(handle: string): Promise<void>
}

/** The most messages SQS returns at once. */
const batchSize = 10

/** The most batches one run reads, so a burst is worked through over a few minutes rather than in one long run. */
const batchLimit = 10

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
    credentials: { accessKeyId: env.AWS_ACCESS_KEY_ID, secretAccessKey: env.AWS_SECRET_ACCESS_KEY }
  })
  return {
    async receive() {
      // Long polling asks every SQS server, so a message is never missed, and returns as soon as one arrives.
      const { Messages = [] } = await sqs.send(
        new ReceiveMessageCommand({ QueueUrl: url, MaxNumberOfMessages: batchSize, WaitTimeSeconds: 1 })
      )
      return Messages.flatMap((message) =>
        message.ReceiptHandle ? [{ body: message.Body ?? "", handle: message.ReceiptHandle }] : []
      )
    },
    async remove(handle) {
      await sqs.send(new DeleteMessageCommand({ QueueUrl: url, ReceiptHandle: handle }))
    }
  }
}

/** An error and what caused it, for a log: Workers logs show an error's message and stack, but not its cause. */
const withCause = (error: unknown) =>
  error instanceof Error && error.cause !== undefined ? [error, error.cause] : [error]

/**
 * Reads the queue until it's empty, or for at most 100 messages, handling each. A message is removed only once it's
 * handled. One that fails is logged with its cause and stays in the queue, which shows it again a minute later, and
 * the rest of the batch is still handled. Returns how many messages it read.
 */
export async function readQueue(queue: EventQueue, handle: (body: string) => Promise<void>) {
  let read = 0
  for (let batch = 0; batch < batchLimit; batch += 1) {
    const messages = await queue.receive()
    for (const message of messages) {
      try {
        await handle(message.body)
      } catch (error) {
        console.error("An event failed and stays in the queue", ...withCause(error))
        continue
      }
      await queue.remove(message.handle)
    }
    read += messages.length
    if (messages.length < batchSize) {
      break
    }
  }
  return read
}
