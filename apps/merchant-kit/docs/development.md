# Development

Run these from `apps/merchant-kit`. Shopify CLI commands need a sign-in to the Fencing Club organization on the Dev
Dashboard, which owns the app.

## Automatic storefront packaging

Use `pnpm shopify app dev` to start a preview and `pnpm shopify app build` to build the app. The same command
works from the repository root with `pnpm --filter merchant-kit shopify app build`. The package script prepares
the storefront before Shopify discovers the extensions. Direct `pnpm exec shopify` calls bypass that script.

Edit the readable files in `extensions/storefront`. During a preview, saves trigger a rebuild. A failed package
build keeps the previous output in place. Fix the reported error and save again. Restart the command after
changing app configuration or adding another extension. Admin and Worker development still run from this workspace.

Each run uses its own temporary app directory. The script supplies the Shopify CLI path and writes size information
to standard error so that CLI JSON stays readable. Other Shopify commands pass through to the installed CLI.
See [releasing](releasing.md#prepare-the-storefront-extension) for package limits and rollback.

## Function types

Each function's `generated/api.ts` holds its input query's TypeScript types, generated from its `schema.graphql` and
the query. Both are committed, because CI can't sign in to Shopify. The functions are `bundle-discount` and the three
for [Rewards](rewards.md): `rewards-discount`, `rewards-validation` and `rewards-delivery`, and the two for
[vacation](vacation.md): `vacation-delivery`, which adds the ship date at checkout, and `vacation-checkout`, which
closes checkout while orders are paused. After changing a query or the API version, fetch the schema and generate the
types again, for the function you changed:

```sh
pnpm exec shopify app function schema --path extensions/bundle-discount
pnpm exec shopify app function typegen --path extensions/bundle-discount
```

Shopify CLI's own typegen needs a `package.json` in the extension folder, which pnpm then treats as a project of its
own without the codegen binary. So the extension's `typegen_command` runs codegen with its `codegen.json` instead, for
`typegen` and `build` alike.

## Building and running a function

```sh
pnpm exec shopify app function build --path extensions/bundle-discount
pnpm exec shopify app function run --path extensions/bundle-discount --input tests/inputs/by-product.json --export cart-lines-discounts-generate-run
```

Each function's `tests/inputs` holds sample carts in its input query's shape, such as
`extensions/vacation-delivery/tests/inputs/away.json`, a store away until Jan 4. `--input` is relative to the extension
folder. `--export` is the target's `export` in the extension's `shopify.extension.toml`.

## Tests

`pnpm test` runs the Vitest unit tests: the offer rules, the vacation dates, each function against its sample carts, the panel's checks, the
embedded admin's translations, the Offers page's list and filters, the pack prices, the overlap check and how it takes
products out of an offer, the storefront copy's shape, the store facts and their sync, the Structured data page's form
and wording, the structured data embed's JSON-LD, the storefront check, the structured data checks' rules and reports
and the Issues page's wording, and the sync Worker against a fake Shopify and a fake storefront. They run the
TypeScript source, not the WebAssembly build, so run a sample cart through `function run` after changing the build.

The storefront extension's Liquid renders through liquidjs, which `tests/shopifyLiquid.ts` makes read templates as
Shopify does in two ways liquidjs doesn't. When `{%-` or `{{-` trims a run of text that's only whitespace, Shopify keeps
its first character, so a snippet that starts with `{% enddoc %}` and a line break before `{%- liquid` puts that line
break before its output: strip a captured snippet before comparing it. And Shopify ends `{{` at its first `}`, even
inside quotes, so a template with a brace in an output tag fails to render.

## The settings panel and the embedded admin

Both run only inside the Shopify admin. `pnpm shopify app dev` serves them on a development store by installing
the app's development preview there, so ask before running it against a shared store. For the embedded admin, it runs
`vite dev` (from `shopify.web.toml`) behind a tunnel and points the app's address there while it runs; `vite dev` runs
the Worker locally too, with local copies of its storage under `.cloudflare/`. The settings panel's bundle must stay
under Shopify's 64 KB compressed limit; `app dev` reports the sizes.

To try the embedded admin without a preview, deploy the Worker and release the app instead; see
[releasing](releasing.md).

The preview brings its own copy of the discount function. Offers created while it runs use that copy, and Shopify
deletes them when the preview stops (`shopify app dev clean`). Make lasting offers on a released version, with no
preview running.
