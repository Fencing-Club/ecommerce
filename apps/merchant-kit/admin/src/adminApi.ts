// What the admin pages use of the Shopify admin: Admin API calls, translations, the loading bar, toasts, the save bar,
// the variant picker, Shopify's own forms, the ID token and the app's client ID. Each page takes it as `api`, so pages
// never reach for App Bridge's `shopify` global.
import { type AdminQuery, adminApiVersion } from "../../shared/adminApi"
import type { Translate } from "../../shared/translate"
import defaultMessages from "../locales/en.default.json"

type Messages = { [key: string]: string | Messages }

export type I18n = {
  /** The admin user's language, such as `en` or `fr-CA`, for names that `Intl` gives, such as countries. */
  locale: string
  translate: Translate
  formatNumber(value: number, options?: Intl.NumberFormatOptions): string
  formatCurrency(amount: number, options: { currency: string }): string
  formatDate(date: Date, options?: Intl.DateTimeFormatOptions): string
  /** Items joined as a phrase, such as "mail, in store, and kiosk" in English. */
  formatList(items: readonly string[], options?: Intl.ListFormatOptions): string
  /** The same list in parts, so each item can be drawn as a link: the items and the words between them. */
  listParts(
    items: readonly string[],
    options?: Intl.ListFormatOptions
  ): { type: "element" | "literal"; value: string }[]
  /** A country's name from its ISO 3166-1 alpha-2 code. */
  formatCountry(code: string): string
  /** A time zone's everyday name, such as Pacific Time, or PT when short, from its IANA name. */
  formatTimeZone(timeZone: string, length?: "long" | "short"): string
}

export type AdminApi = {
  requestReview?: typeof shopify.reviews.request
  scopes?: typeof shopify.scopes
  query: AdminQuery
  i18n: I18n
  /** Shows the admin's loading bar, or hides it with `false`. */
  loading(isLoading?: boolean): void
  toast: {
    show(message: string, options?: { isError?: boolean; action?: string; onAction?: () => void }): string | undefined
    hide?(id: string): void
  }
  /** Opens Shopify's own forms in place, such as the discount form with the app's settings panel. */
  intents: { invoke?: typeof shopify.intents.invoke }
  /** The admin's ID token, which the app's Worker checks to know the shop. */
  idToken(): Promise<string>
  /**
   * Shows or hides a page's `ui-save-bar`, by its ID, which also keeps staff from leaving with unsaved changes.
   * `leaveConfirmation` waits until the page has none before it moves to another view: while a save bar shows, the
   * admin asks staff to save or discard first, and it doesn't resolve until they do.
   */
  saveBar: { show(id: string): Promise<void>; hide(id: string): Promise<void>; leaveConfirmation(): Promise<void> }
  /** Opens Shopify's variant picker, and gives the variant chosen, or null when staff close it. */
  pickVariant(): Promise<{ id: string; title: string } | null>
  pickOrderProducts?: (ids: string[]) => Promise<string[] | null>
  /**
   * Opens the admin's collection picker with these collections chosen, up to `most`. Gives the collections chosen, or
   * null when the picker was closed without choosing.
   */
  pickCollections(chosen: readonly string[], most: number): Promise<{ id: string; title: string }[] | null>
  /** The app's client ID, which deep links to the theme editor name the app embed and blocks by. */
  appId: string
}

/** A translation file's entry, such as `prices.each`, or undefined. */
function lookup(messages: Messages, key: string) {
  let node: string | Messages | undefined = messages
  for (const part of key.split(".")) {
    node = typeof node === "object" ? node[part] : undefined
  }
  return node
}

/**
 * Translations and formats in the admin user's language, read from `locales/`. A message with `one` and `other`
 * forms picks one by `count`, and `{{name}}` takes the option of that name, numbers formatted.
 */
export function createI18n(locale: string, messages: Messages = defaultMessages): I18n {
  const plural = new Intl.PluralRules(locale)
  const number = new Intl.NumberFormat(locale)
  const translate: Translate = (key, options = {}) => {
    let message = lookup(messages, key)
    if (typeof message === "object" && typeof options.count === "number") {
      message = message[plural.select(options.count)] ?? message.other
    }
    if (typeof message !== "string") {
      return key
    }
    return message.replace(/\{\{\s*(\w+)\s*\}\}/g, (placeholder, name: string) => {
      const value = options[name]
      if (value === undefined) {
        return placeholder
      }
      return typeof value === "number" ? number.format(value) : value
    })
  }
  return {
    locale,
    translate,
    formatNumber: (value, options) => new Intl.NumberFormat(locale, options).format(value),
    formatCurrency: (amount, { currency }) =>
      new Intl.NumberFormat(locale, { style: "currency", currency }).format(amount),
    formatDate: (date, options) => new Intl.DateTimeFormat(locale, options).format(date),
    formatList: (items, options) => new Intl.ListFormat(locale, { type: "conjunction", ...options }).format(items),
    listParts: (items, options) =>
      new Intl.ListFormat(locale, { type: "conjunction", ...options }).formatToParts(items),
    formatCountry: (code) => new Intl.DisplayNames(locale, { type: "region" }).of(code) ?? code,
    formatTimeZone: (timeZone, length = "long") =>
      new Intl.DateTimeFormat(locale, { timeZone, timeZoneName: length === "long" ? "longGeneric" : "shortGeneric" })
        .formatToParts(new Date())
        .find(({ type }) => type === "timeZoneName")?.value ?? timeZone
  }
}

/** Admin API calls through App Bridge, which signs them in as the staff member viewing the page. */
const query: AdminQuery = async (document, options) => {
  const response = await fetch(`shopify:admin/api/${adminApiVersion}/graphql.json`, {
    method: "POST",
    body: JSON.stringify({ query: document, variables: options?.variables })
  })
  if (!response.ok) {
    throw new Error(`The Admin API answered ${response.status}`)
  }
  return response.json()
}

/** The admin as App Bridge gives it to the embedded app. */
export function appBridgeApi(): AdminApi {
  return {
    query,
    requestReview: () => shopify.reviews.request(),
    i18n: createI18n(shopify.config.locale ?? "en"),
    loading: (isLoading) => shopify.loading(isLoading),
    toast: {
      show: (message, options) => shopify.toast.show(message, options),
      hide: (id) => shopify.toast.hide(id)
    },
    intents: { invoke: shopify.intents.invoke?.bind(shopify.intents) },
    scopes: shopify.scopes,
    idToken: () => shopify.idToken(),
    saveBar: {
      show: (id) => shopify.saveBar.show(id),
      hide: (id) => shopify.saveBar.hide(id),
      leaveConfirmation: () => shopify.saveBar.leaveConfirmation()
    },
    pickOrderProducts: async (ids) => {
      const selected = await shopify.resourcePicker({
        type: "product",
        action: "select",
        multiple: 10,
        selectionIds: ids.map((id) => ({ id })),
        filter: { variants: false }
      })
      return selected?.map((p) => p.id) ?? null
    },
    pickVariant: async () => {
      const [variant] = (await shopify.resourcePicker({ type: "variant", action: "select", multiple: false })) ?? []
      return variant ? { id: variant.id, title: variant.displayName } : null
    },
    pickCollections: async (chosen, most) => {
      const selection = await shopify.resourcePicker({
        type: "collection",
        action: "select",
        multiple: most,
        selectionIds: chosen.map((id) => ({ id }))
      })
      return selection ? selection.map(({ id, title }) => ({ id, title })) : null
    },
    appId: shopify.config.apiKey
  }
}
