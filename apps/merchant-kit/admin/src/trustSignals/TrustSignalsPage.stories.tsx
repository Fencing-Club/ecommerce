import { findByRole, findByText, getByText, waitFor } from "@testing-library/dom"
import { render } from "preact"
import { type AdminApi, createI18n } from "../adminApi"
import { blankSignal } from "./signalRules"
import { TrustSignalsPage } from "./TrustSignalsPage"

export default { title: "Merchant Kit/Trust signals" }

function page(count: number) {
  const root = document.createElement("div")
  const list = Array.from({ length: count }, (_, i) => ({
    ...blankSignal(String(i)),
    text: i === 0 ? "{return_days}-day returns" : "Signal " + (i + 1),
    places: ["product"]
  }))
  const shop = {
    id: "gid://shopify/Shop/1",
    shopPolicies: [],
    contactEmail: null,
    shopAddress: { countryCodeV2: "US", phone: null },
    shipsToCountries: ["US"],
    currencyCode: "USD",
    ianaTimezone: "UTC",
    trustSignals: { jsonValue: { version: 1, signals: list }, compareDigest: "sample" },
    facts: { jsonValue: { version: 1, returns: { window: "days", days: 30, countries: ["US"] } } }
  }
  const api: AdminApi = {
    query: async <Data,>(query: string, options?: { variables?: Record<string, unknown> }) => ({
      data: (query.includes("ThemeFiles")
        ? {
            themes: {
              nodes: [
                {
                  name: "Sample",
                  id: "gid://shopify/OnlineStoreTheme/1",
                  updatedAt: "2026-12-10T00:00:00Z",
                  role: "MAIN",
                  processing: false,
                  processingFailed: false,
                  files: {
                    nodes: String(options?.variables?.filenames).includes("templates/*")
                      ? [{ filename: "templates/product.json", body: { content: '{"sections":{}}' } }]
                      : [],
                    pageInfo: { hasNextPage: false }
                  }
                }
              ]
            }
          }
        : { shop, shopLocales: [{ locale: "en", name: "English", primary: true }] }) as Data
    }),
    i18n: createI18n("en"),
    appId: "sample",
    loading: () => undefined,
    intents: {},
    idToken: async () => "",
    toast: { show: () => undefined },
    saveBar: { show: async () => undefined, hide: async () => undefined, leaveConfirmation: async () => undefined },
    pickVariant: async () => null,
    pickCollections: async () => null
  }
  render(<TrustSignalsPage api={api} />, root)
  return root
}
type Context = { canvasElement: HTMLElement }
export const FirstUse = {
  render: () => page(0),
  play: async ({ canvasElement }: Context) => {
    await findByText(canvasElement, "30-day returns")
    getByText(canvasElement, "Start from scratch")
  }
}
export const AtCapacity = {
  render: () => page(30),
  play: async ({ canvasElement }: Context) => {
    const list = await findByRole(canvasElement, "list", { name: "Signals" })
    getByText(list, "Signal 30")
    await waitFor(() => {
      if (list?.children.length !== 30) {
        throw new Error("Expected all 30 signals")
      }
    })
    getByText(list, "30-day returns")
    const table = await findByRole(canvasElement, "table", { name: "Where signals show" })
    await findByText(table, "30")
    getByText(table, "Add block")
    getByText(table, "Check in checkout editor")
    getByText(table, "Order status")
    getByText(table, "Choose Order status in the editor")
  }
}
