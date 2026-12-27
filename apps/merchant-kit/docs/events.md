# Events

Shopify tells the app about changes, such as a discount edited on Shopify's Discounts list or the app uninstalled, by
sending events. They don't come to the sync Worker over HTTPS. Shopify sends each one to Amazon EventBridge, which
puts it in an SQS queue, and the Worker reads the queue each minute. An event waits there until the Worker has handled
it, subject to SQS retention and dead-letter limits.

1. `shopify.app.toml` subscribes every topic, the privacy ones too, to the app's EventBridge source, `merchant-kit`,
   which the Dev Dashboard's Settings page added for AWS account `316338643347` in `us-east-1`. A subscription's
   `include_fields` trims each event to what the Worker reads, such as the order's ID for an order or a refund.
2. That source feeds the partner event bus `aws.partner/shopify.com/459324915713/merchant-kit`, whose rule
   `merchant-kit-shopify-to-sqs` forwards every event to the SQS queue `merchant-kit-shopify-events`. The queue only
   accepts messages from that rule.
3. Each minute the Worker polls up to 32 batches of 10 messages. It stops polling after 35 seconds and stops
   starting handlers after 45 seconds. These are limits, not a throughput guarantee. It acknowledges a message only
   after success. Unacknowledged messages become visible again after 60 seconds. After five receives they can move
   to `merchant-kit-shopify-events-dlq`, which keeps them for 14 days.

Each message is the EventBridge event. Its `detail.metadata` carries the webhook's headers, such as `X-Shopify-Topic`
and `X-Shopify-Shop-Domain`, and its `detail.payload` the webhook's body (`worker/src/events.ts`). A message that
isn't a Shopify event is logged and dropped. Deliveries over EventBridge carry no HMAC signature; the queue's policy is
what keeps anyone else from writing to it.

The queue must restrict writes to the approved partner event rules and forward the full envelope. In the suite,
`SHOPIFY_EVENT_SOURCE` identifies its partner source. With [independent installations](installation.md#independent-installations-on-one-backend),
the exact top-level `source` selects a registered app. Missing or unrecognized sources cannot run a handler.
Queue retries, duplicate detection and adjacent rebuilds are grouped by source and shop. Uninstall pauses
only the originating feature. Shop redaction removes its records and keeps shared branding and the sender
until the last installation is redacted. If final cleanup fails, retry the event before reconnecting.

What the Worker does with each topic is in [the sync Worker](sync-worker.md) and [back in stock](back-in-stock.md).

Shopify requires `read_fulfillments` for the `fulfillments/create` and `fulfillments/update` subscriptions.
Order Merge uses the event's `order_id` to check the shipping order again. If a label is voided after tracking
reaches the original orders, the shipment needs review. The Worker leaves the original fulfillments and refunds
in place so staff can check what shipped.

## Ordering and retries

Up to three shops run concurrently. Each shop gets one turn at a time in receive order, then rejoins the end of
the line. Adjacent discount and profile events for one shop can share a full rebuild. Orders, cancellations, privacy
and installation events always break that group. The newest change represents a group so an old installation
cannot mask a newer update. A failed rebuild leaves all its receipts in the queue. A later cancellation still runs.

After a failed order operation, dependent cancellations, refunds and creations for that order stay unacknowledged
for the rest of the run. If the order ID is missing, the reader defers the shop's remaining order work. Other shops
continue. Failed uninstall or redaction also defers that shop's operational events. Privacy cleanup can still run.
A later run may receive the cancellation first. The order handlers check Shopify's current cancellation or edit
status, and the vacation mailer checks again before using recipient data. See [SQS standard queue delivery](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/standard-queues.html).

The reader remembers successful Shopify event IDs by shop and topic for that run, using an EventBridge or message
ID when needed. Duplicate deliveries after a restart still reach the feature. Check current Shopify state and use
durable feature receipts for side effects. SQS can redeliver or reorder messages. A slow handler can outlive the
visibility window, and a shop outside the bounded lookahead may still wait behind a burst.

## Watching it

- In Worker Observability, look for `Shopify queue needs attention` or `Shopify queue pressure`. Check the oldest message age, retries,
  duplicates, deferred events, failed deliveries, receive and delete failures, slowest handler and total time.
  The summary omits payloads, identifiers and provider errors. Check SQS age and visible counts for backlog.
- **Dead letters:** a message in `merchant-kit-shopify-events-dlq` failed 5 times. Read it in the SQS console, fix the
  cause, then use **Start DLQ redrive** to send it back to the queue.

## Setting it up

The AWS resources, all in account `316338643347`, `us-east-1`:

- The partner event bus, made from the event source once the Dev Dashboard has added it.
- The queue and its dead-letter queue. The queue hides a message for 60 seconds while the Worker handles it, and its
  policy lets only the rule send to it.
- The rule, matching every event on the bus, with the queue as its target.
- The IAM user `merchant-kit-worker`, allowed only to receive and delete messages on the queue.

The Worker reads the queue at `SHOPIFY_EVENTS_QUEUE_URL` in `worker/wrangler.jsonc`, with the user's access key in the
Worker secrets `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY`. Without queue credentials, other scheduled tasks still run.

The Worker builds the AWS SDK's browser version, which sends with `fetch`; `vite.config.ts` picks it. A build that takes
the Node version fails on the first queue read.
