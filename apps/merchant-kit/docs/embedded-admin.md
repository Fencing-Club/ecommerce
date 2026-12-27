# The embedded admin

The app's pages in the Shopify admin, under **Apps > Merchant Kit**, are one small web app that Shopify shows in a
frame. The app's Worker serves it from its own address. It's built this way, rather than as an admin UI extension on
the app's home, because Shopify allows home page extensions only in custom-distribution apps, and Merchant Kit is
headed for the App Store.

## How it's put together

- `index.html` loads App Bridge and Polaris from Shopify, as Shopify requires, then `admin/src/main.tsx`.
- `admin/src/App.tsx` lists the pages. The first is the app's home, which the app's name in the admin's menu also
  opens. Every page with a `nav` key is listed under the app's name, in `s-app-nav`, the home page included. A path
  part such as `:kind` takes any value, which the page gets in `params`. App Bridge moves between pages without
  reloading, so `admin/src/router.ts` follows the address. The home page ships with the menu. Other routes use
  `deferredPage` to load their module on first visit. Only the component is reused. Parameters, drafts and merchant
  data belong to the current visit. A failed download offers a reload of the current address to get the latest build.
- Every page takes one `api` prop (`admin/src/adminApi.ts`) and uses nothing else of the admin:
  - Admin API calls go through App Bridge, as the staff member viewing the page, with that person's permissions. This
    is `[access.admin]` in `shopify.app.toml`.
  - Translations come from `admin/locales/`, in the admin user's language. A message with `one` and `other` forms
    picks one by `count`, and `{{name}}` takes an option.
  - The loading bar, toasts, the save bar, the variant picker, Shopify's own forms (such as the discount form with the
    app's settings panel) and the admin's ID token.
- Tests can hand a page any `api`, so they never need the admin.

## Adding a page

1. Write the page under `admin/src/<feature>/`, taking `{ api }: { api: AdminApi }`.
2. Add it to `pages` in `admin/src/App.tsx` with its path, and a `nav` key when the menu lists it. Add that key's name
   to `admin/locales/en.default.json`.
3. Call the app's own Worker with `callWorker` or `workerJson` from `admin/src/workerApi.ts`. They send the admin's ID
   token, which the Worker checks, and throw a `WorkerError` with the Worker's word for a refusal. See
   [the sync Worker](sync-worker.md).
4. Use `SaveBar` with a unique ID, the page API and the form’s dirty and saving states. It owns App Bridge
   visibility, cleanup and retry. The editor owns validation, discard confirmation and the outcome of each save.
   The router waits for leave confirmation before changing pages. Views within a page handle their own transitions.

## The email editor

`admin/src/emails/EmailEditor.tsx` edits any of the app's emails, and `EmailCard.tsx` puts an email on the page it
belongs to. See [the email editor](email-editor.md).

## The page's frame

Shopify requires every HTML response to say which pages may frame it. The Worker adds `frame-ancestors` with the
shop's own admin and `admin.shopify.com` to each page it serves; any other site gets a page it can't show.

## Types

The embedded admin has its own `admin/tsconfig.json`. Shopify's admin types (`@shopify/app-bridge-types` and
`@shopify/polaris-types`) and the extensions' types (`@shopify/ui-extensions`) both declare the `s-*` elements and a
`shopify` global, so they can't share one program. `check:types` checks both. App Bridge declares its own elements,
such as `s-app-nav` and `ui-save-bar`, only for React, so `admin/src/appBridge.d.ts` adds the ones the app uses to
Preact.
