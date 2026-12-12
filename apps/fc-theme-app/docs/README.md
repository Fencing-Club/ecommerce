# FC Theme

Fencing Club's own Shopify app, which goes with the Fencing Club theme. It holds what only Fencing Club needs, such as
the theme's setup (the store data the content pack creates today) and sizing. Features any store can use, such as
Bundle and save, go in [Merchant Kit](../../merchant-kit/docs/README.md) instead, which is built for the App Store.

It has no extensions yet, so `shopify.app.toml` is the whole app: its name, handle and access scopes. It asks for no
scopes until a feature needs them.

## Releasing

The app is FC Theme, on custom distribution in the Fencing Club organization on the Shopify Dev Dashboard. From the
repository root, run `pnpm exec shopify app deploy --path apps/fc-theme-app`, which releases a new app version from
`shopify.app.toml`.

Shopify runs a custom app's functions only on Shopify Plus, and fencing.club is on Basic, so a feature that needs a
function goes in Merchant Kit.
