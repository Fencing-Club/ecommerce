# The privacy policy

Merchant Kit's privacy policy, with its terms for stores, is `public/privacy.html`. The Worker serves it at `/privacy`.
The App Store listing and the Dev Dashboard's protected customer data request link to that address, so update both
when the app moves to its own domain.

The policy names Better Apps LLC as the company behind the app and gives `admin@betterapps.io` for privacy questions. Its
terms for stores are governed by Washington law.

## What it promises

The policy is a commitment the code has to keep. Change the policy in the same change as the code when any of these
stops being true:

- **What's stored.** Only the shop's domain and tokens, its sending address, templates and settings, its structured
  data checks, shoppers' back-in-stock requests, and for each order that got a Rewards reward its ID, date, subtotals
  after refunds, whether it was refunded, and rewards with the amounts they needed and their costs, and for each
  vacation email sent the order's ID and name and when it went out, with nothing that names the customer
  ([the database](database.md)). The shop's name and contact email, its sales totals from
  Shopify's reports, and every other order detail are read from Shopify when needed and never stored by the app. That
  includes the orders Rewards adds custom gifts to or tags, and the customer tags the Rewards page suggests.
- **No tracking.** No cookies, analytics, advertising, tracking or error reporting tools, and no payment details
  seen. Browser storage holds only staff choices with no personal data, such as which Rewards banners staff dismissed.
- **Use.** Data is used only to run the app's features. It isn't sold, shared for advertising, or used for decisions
  with legal or similarly significant effects, and a shopper's address is used only for their alerts.
- **Providers.** Shopify, Cloudflare, Resend and Amazon Web Services, each for what the policy says. Adding one means
  updating the policy first, since its terms promise stores that.
- **How long things are kept.** Requests stay until the shopper unsubscribes, staff delete them, or a
  `customers/redact` or `shop/redact` webhook erases them. A rewarded order stays until it's cancelled or a
  `customers/redact` names it. A vacation email sent stays until the shop's next vacation sends its first email, or a
  `customers/redact` names its order. Tokens go when the app is uninstalled, and the rest at `shop/redact`. Workers
  Logs keep 7 days, and the event queue's dead-letter queue 14 days. Any new retention limit, such as an age limit on
  requests, goes in the policy too.
- **Incidents.** Stores hear about an incident affecting their data without undue delay, and no later than 72 hours
  after Better Apps becomes aware of it. See [incident response](incident-response.md).

## Changing it

Update the "Last updated" date with every change. Before a change to how stores' data is handled takes effect, email
every store that has the app at its contact email.

## Protected customer data

The app's protected customer data request in the Dev Dashboard also asks for its data protection details. The answers
must match the policy and the code; [data protection](data-protection.md) lists them and what keeps each one true.
