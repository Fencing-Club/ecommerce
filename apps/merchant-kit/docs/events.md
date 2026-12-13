# Events

Shopify tells the app about changes, such as a discount edited on Shopify's Discounts list or the app uninstalled, by
sending events. They don't come to the sync Worker over HTTPS. Shopify sends each one to Amazon EventBridge, which
puts it in an SQS queue, and the Worker reads the queue each minute. An event waits there until the Worker has handled
it, so a Worker that's down or failing loses nothing.

1. `shopify.app.toml` subscribes every topic, the privacy ones too, to the app's EventBridge source, `merchant-kit`,
   which the Dev Dashboard's Settings page added for AWS account `316338643347` in `us-east-1`. A subscription's
   `include_fields` trims each event to what the Worker reads, such as the order's ID for an order or a refund.
2. That source feeds the partner event bus `aws.partner/shopify.com/459324915713/merchant-kit`, whose rule
   `merchant-kit-shopify-to-sqs` forwards every event to the SQS queue `merchant-kit-shopify-events`. The queue only
   accepts messages from that rule.
3. A one-minute cron runs the Worker, which reads up to 100 messages a run (`worker/src/queue.ts`). It removes a
   message once it's handled. One that fails stays in the queue, shows again a minute later, and after 5 tries moves
   to the dead-letter queue `merchant-kit-shopify-events-dlq`, which keeps it for 14 days.

Each message is the EventBridge event. Its `detail.metadata` carries the webhook's headers, such as `X-Shopify-Topic`
and `X-Shopify-Shop-Domain`, and its `detail.payload` the webhook's body (`worker/src/events.ts`). A message that
isn't a Shopify event is logged and dropped. Deliveries over EventBridge carry no HMAC signature; the queue's policy is
what keeps anyone else from writing to it.

What the Worker does with each topic is in [the sync Worker](sync-worker.md) and [back in stock](back-in-stock.md).

## Watching it

- **Failures:** the Worker logs each failed event with its topic, its shop and the error that failed it, in the
  Observability tab of the Worker in the Cloudflare dashboard.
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
Worker secrets `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY`. Until both are set, the minute cron does nothing.

The Worker builds the AWS SDK's browser version, which sends with `fetch`; `vite.config.ts` picks it. A build that takes
the Node version fails on the first queue read.
