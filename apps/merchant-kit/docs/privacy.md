# The privacy policy

Merchant Kit's privacy policy, with its terms for stores, is `public/privacy.html`. The Worker serves it at
`https://merchantkit.io/privacy`. The App Store listing and the Dev Dashboard's protected customer data request link to
that address, so update both when it changes.

The policy names Better Apps LLC as the company behind the app and gives `admin@betterapps.io` for privacy questions. Its
terms for stores are governed by Washington law.

## What it promises

The policy is a commitment the code has to keep. Change the policy in the same change as the code when any of these
stops being true:

- **What's stored.** Only the shop's domain, tokens and crawler signatures, its sending address, templates and
  settings, its structured data checks, shoppers' back-in-stock requests, for each order that got a Rewards reward its ID, date, subtotals
  after refunds, whether it was refunded, and rewards with the amounts they needed and their costs, for each vacation
  email sent the order's ID and name and when it went out, with nothing that names the customer, and, for a store that
  connects Google services, each grant, a service-specific account hash and the [comparison data](google-comparisons.md)
  for the connected service.
  Order Merge stores shipment, order, refund, hold, tracking and alert history. Blog Writer saves drafts,
  source material and activity. Shared email settings include owner overrides and cached store branding.
  The public reply address and internal test recipient are resolved separately.
  Rewards uses the tags staff enter in the rules without requesting the store’s customer tag list.
- **No tracking.** No cookies, analytics, advertising, tracking or error reporting tools, and no payment details
  seen. Browser storage holds only staff choices with no personal data, such as a dismissed notice.
- **Use.** Data is used only to run the app's features. It isn't sold, shared for advertising, or used for decisions
  with legal or similarly significant effects, and a shopper's address is used only for their alerts.
- **Providers.** Shopify, Cloudflare, Resend, Amazon Web Services Google for connected accounts, OpenRouter and selected model providers for Blog Writer, and Langfuse when evaluations are enabled,
  each for what the policy says. Adding one means updating the policy first, since its terms promise stores that.
- **Google's data.** The policy states that the app's use of data from Google APIs follows Google's API Services User
  Data Policy, including its Limited Use requirements. Keep it true: Google data supports the store's own connections and comparisons
  on the Structured data and Issues pages, and disconnecting deletes it for that store.
- **How long things are kept.** Requests stay until the shopper unsubscribes, staff delete them, or a
  `customers/redact` or `shop/redact` webhook erases them. A rewarded order stays until it's cancelled or a
  `customers/redact` names it. Vacation receipts survive schedule changes until
  `customers/redact` names the order or the shop is erased. Tokens and crawler signatures go when the app
  is uninstalled, and the rest at `shop/redact`. Workers Logs keep 7 days, and the event queue's dead-letter queue 14 days. Any new retention limit, such as an age limit on
  requests, goes in the policy too.
- **Incidents.** Stores hear about an incident affecting their data without undue delay, and no later than 72 hours
  after Better Apps becomes aware of it. See [incident response](incident-response.md).

## Changing it

Update the "Last updated" date with every change. Before a change to how stores' data is handled takes effect, email
every store that has the app at its contact email.

## Protected customer data

The app's protected customer data request in the Dev Dashboard also asks for its data protection details. The answers
must match the policy and the code; [data protection](data-protection.md) lists them and what keeps each one true.
