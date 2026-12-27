# Incident response

What to do when someone may have accessed Merchant Kit's data or systems without permission, or personal data may
have been lost or sent to the wrong place. Better Apps LLC runs the app. Its owner, who holds the Cloudflare, Shopify,
Resend and AWS accounts, responds and can be reached at `admin@betterapps.io`.

## Signs to act on

- Workers Logs errors that don't fit a known cause, or requests the app didn't expect.
- A Worker secret, Resend key or AWS key found anywhere outside its secret store, such as a commit or a chat.
- A rise in bounces or complaints in Resend, or emails there that the app didn't send.
- Messages piling up in the AWS dead-letter queue, or activity there from anywhere but the Worker.
- A report from a store, a shopper, Shopify or a provider.

## Steps

1. **Contain.** Stop the leak first, even before knowing its size:
   - Rotate the secret involved: `SHOPIFY_CLIENT_SECRET` in the Dev Dashboard, `RESEND_API_KEY` in Resend, or the
     `merchant-kit-worker` IAM user's access key in AWS. Store the new value with `wrangler secret put`. See
     [the sync Worker](sync-worker.md).
   - For leaked shop tokens: access tokens expire on their own, and rotating `SHOPIFY_CLIENT_SECRET` stops a copied
     refresh token from getting new ones, since refreshing needs the secret. Deleting a shop's `shop:<domain>` key
     from the `TOKENS` KV namespace removes the app's own copy. Until staff open the app again, that shop's offers
     sync, back-in-stock alerts and vacation emails stop.
   - For leaked crawler signatures (`crawler:<domain>` in `TOKENS`): Shopify can't revoke one. It only lets a crawler
     read that store's storefront without being throttled, and it expires within 90 days.
   - Roll the Worker back to its last good version with `wrangler rollback` when a deploy caused it.
2. **Assess.** Export Workers Logs first, since they're kept for only 7 days. Then work out which data and systems
   were accessed, which shops and people it affects, and when it started. Cloudflare's audit log, Resend's logs and
   AWS CloudTrail show who did what.
3. **Notify.** Tell each affected store without undue delay, and no later than 72 hours after becoming aware of the
   incident, as the [privacy policy](privacy.md) promises: what happened, what data, what's been done and what they
   should do. Stores decide whether to tell their customers and regulators; help them do it. Tell Shopify through
   Partner support by the deadline in its API License and Terms of Use, which can be shorter than 72 hours, and tell
   any provider whose systems were involved.
4. **Fix.** Remove the cause, test the fix, and deploy it.
5. **Record.** Write down what happened, when each step was taken, what data was involved, who was told, and what
   will change so it doesn't happen again. Keep the record with Better Apps LLC's business records.

## Afterwards

Review the incident within two weeks. Update this plan, the privacy policy or the code where they fell short.
