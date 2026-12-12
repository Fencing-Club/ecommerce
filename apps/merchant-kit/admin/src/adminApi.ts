// What the admin pages use of the Shopify admin: Admin API calls, translations, the loading bar, toasts, the save
// bar, the product picker, Shopify's own forms and the ID token. Each page takes it as `api`, so pages never reach for App Bridge's `shopify` global.
import { type AdminQuery, adminApiVersion } from "../../shared/adminApi"
import type { Translate } from "../../shared/PackPriceTable"
import defaultMessages from "../locales/en.default.json"

type Messages = { [key: string]: string | Messages }

export type I18n = {
  translate: Translate
  formatNumber(value: number, options?: Intl.NumberFormatOptions): string
  formatCurrency(amount: number, options: { currency: string }): string
  formatDate(date: Date, options?: Intl.DateTimeFormatOptions): string
  /** Joins items as the language does, such as "A, B, or C". */
  formatList(items: readonly string[], type: "conjunction" | "disjunction"): string
  /** The same list in parts, so each item can be drawn as a link: the items and the words between them. */
  listParts(
    items: readonly string[],
    type: "conjunction" | "disjunction"
  ): { type: "element" | "literal"; value: string }[]
  /** A country's name from its ISO code. */
  regionName(code: string): string
}

export type AdminApi = {
  query: AdminQuery
  i18n: I18n
  /** Shows the admin's loading bar, or hides it with `false`. */
  loading(isLoading?: boolean): void
  toast: { show(message: string, options?: { isError?: boolean; action?: string; onAction?: () => void }): void }
  /** Shows or hides the admin's save bar: the `ui-save-bar` element with this ID. */
  saveBar: { show(id: string): void; hide(id: string): void }
  /** Opens Shopify's product picker for one variant, and gives its global ID, or null when nothing was picked. */
  pickVariant(): Promise<string | null>
  /** Opens Shopify's own forms in place, such as the discount form with the app's settings panel. */
  intents: { invoke?: typeof shopify.intents.invoke }
  /** The admin's ID token, which the app's Worker checks to know the shop. */
  idToken(): Promise<string>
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
    translate,
    formatNumber: (value, options) => new Intl.NumberFormat(locale, options).format(value),
    formatCurrency: (amount, { currency }) =>
      new Intl.NumberFormat(locale, { style: "currency", currency }).format(amount),
    formatDate: (date, options) => new Intl.DateTimeFormat(locale, options).format(date),
    formatList: (items, type) => new Intl.ListFormat(locale, { type }).format(items),
    listParts: (items, type) => new Intl.ListFormat(locale, { type }).formatToParts(items),
    regionName: (code) => new Intl.DisplayNames(locale, { type: "region" }).of(code) ?? code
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
    i18n: createI18n(shopify.config.locale ?? "en"),
    loading: (isLoading) => shopify.loading(isLoading),
    toast: { show: (message, options) => void shopify.toast.show(message, options) },
    saveBar: {
      show: (id) => void shopify.saveBar.show(id),
      hide: (id) => void shopify.saveBar.hide(id)
    },
    pickVariant: async () => {
      const picked = await shopify.resourcePicker({ type: "variant", action: "select", multiple: false })
      return picked?.[0]?.id ?? null
    },
    intents: { invoke: shopify.intents.invoke?.bind(shopify.intents) },
    idToken: () => shopify.idToken()
  }
}
