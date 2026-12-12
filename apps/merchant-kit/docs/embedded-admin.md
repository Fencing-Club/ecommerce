# The embedded admin

The app's pages in the Shopify admin, under **Apps > Merchant Kit**, are one small web app that Shopify shows in a
frame. The app's Worker serves it from its own address. It's built this way, rather than as an admin UI extension on
the app's home, because Shopify allows home page extensions only in custom-distribution apps, and Merchant Kit is
headed for the App Store.

## How it's put together

- `index.html` loads App Bridge and Polaris from Shopify, as Shopify requires, then `admin/src/main.tsx`.
- `admin/src/App.tsx` lists the pages: Bundle and save at `/`, the app's home, which the app's name in the admin's
  menu also opens, and [Rewards](rewards-page.md) at `/rewards`. Every page is listed under the app's name, in
  `s-app-nav`, the home page included. Choosing one loads the app at that page's path.
- Every page takes one `api` prop (`admin/src/adminApi.ts`) and uses nothing else of the admin:
  - Admin API calls go through App Bridge, as the staff member viewing the page, with that person's permissions. This
    is `[access.admin]` in `shopify.app.toml`.
  - Translations come from `admin/locales/`, in the admin user's language. A message with `one` and `other` forms
    picks one by `count`, and `{{name}}` takes an option.
  - The loading bar, toasts, the save bar, Shopify's product picker, Shopify's own forms (such as the discount form
    with the app's settings panel) and the admin's ID token.
- Tests can hand a page any `api`, so they never need the admin.

## Adding a page

1. Write the page under `admin/src/<feature>/`, taking `{ api }: { api: AdminApi }`.
2. Add it to `pages` in `admin/src/App.tsx` with its path and a `nav` key, and add that key's name to
   `admin/locales/en.default.json`.
3. Calls to the app's own Worker go to the same address, so a relative path such as `/api/...` works. Send the ID
   token from `api.idToken()` in the `authorization` header, and the Worker checks it; see
   [the sync Worker](sync-worker.md).

## The page's frame

Shopify requires every HTML response to say which pages may frame it. The Worker adds `frame-ancestors` with the
shop's own admin and `admin.shopify.com` to each page it serves; any other site gets a page it can't show.

## Types

The embedded admin has its own `admin/tsconfig.json`. Shopify's admin types (`@shopify/app-bridge-types` and
`@shopify/polaris-types`) and the extensions' types (`@shopify/ui-extensions`) both declare the `s-*` elements and a
`shopify` global, so they can't share one program. `check:types` checks both. App Bridge declares its own elements,
such as `s-app-nav` and `ui-save-bar`, only for React, so `admin/src/appBridge.d.ts` adds the ones the app uses to
Preact.
