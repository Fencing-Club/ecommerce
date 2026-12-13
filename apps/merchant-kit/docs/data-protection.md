# Data protection

Shopify asks every app that reads protected customer data how it protects that data. The answers are in the Dev
Dashboard, under the app's Settings, then Protected customer data access, then Data protection details. Every answer is
yes, or not applicable. This page says what keeps each one true. A change that breaks one updates the code, the
[privacy policy](privacy.md) or the answer in the same change.

## Purpose

- **Only the data the app needs.** Order and refund events carry only the order's ID. Each feature reads only the
  order fields it uses, and only the vacation email reads a customer's name and email. Of each vacation email, the
  app keeps only the order's ID and name and when it was sent. The app can also see phone
  numbers and addresses, only because Shopify gives the order status link and ShopifyQL's sales reports to apps with
  all four level 2 fields; it reads neither. A new field in an order query is a privacy change: the policy has to list
  it.
- **Merchants are told what and why.** The privacy policy lists each kind of data, why the app reads it, who else
  receives it and how long it's kept.
- **Used only for that.** Data is used only for the feature that read it.

## Consent

- **Agreements with merchants.** The privacy policy's Terms for stores, which a store accepts by installing the app.
- **Customers' choices.** Back-in-stock emails go only to shoppers who asked, and each has an unsubscribe link. The
  vacation email is about the customer's own order. The app sends no marketing, and has no cookies or tracking.
- **Opting out of data sales:** not applicable. The app sells no data.
- **Automated decisions:** not applicable. The app makes no decisions with legal or similarly significant effects.

## Storage

- **Retention.** Everything the app stores has an end, listed in the policy's How long it's kept section. A new table
  needs one too.
- **Encryption.** Cloudflare encrypts D1 and KV at rest. The SQS queues use SQS-managed encryption. Every connection
  uses HTTPS.
- **Backups.** The only backup is D1's Time Travel history, which Cloudflare keeps encrypted. Don't keep exports or
  copies of production data anywhere else.
- **Test and production apart.** Tests use local databases and made-up data. Development uses development stores.
- **Preventing data loss.** Store the least data, keep secrets only in Worker secrets, give only the owner access, erase
  data when Shopify asks, and restore D1 with Time Travel.

## Access

- **Staff access.** Only the owner of Better Apps LLC can sign in to Cloudflare, the Dev Dashboard, Google Cloud,
  Resend, AWS and GitHub. Anyone added gets only the access their work needs, and this page says who.
- **Passwords.** Every one of those accounts has a strong, unique password and two-step sign-in.
- **Access is logged.** Cloudflare's audit log, Workers Logs, Resend's logs and AWS CloudTrail record who did what.
  CloudTrail doesn't record reads of the event queues unless data events are turned on.
- **Incidents.** See [incident response](incident-response.md).
