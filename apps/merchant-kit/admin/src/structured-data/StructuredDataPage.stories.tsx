import { findByText } from "@testing-library/dom"
import { render } from "preact"
import { type AdminApi, createI18n } from "../adminApi"
import { StructuredDataPage } from "./StructuredDataPage"

export default { title: "Merchant Kit/Structured data", excludeStories: ["exampleApi", "openEditorSection"] }

export function exampleApi(): AdminApi {
  return {
    i18n: createI18n("en-US"),
    appId: "sample",
    intents: {},
    loading: () => undefined,
    toast: { show: () => undefined },
    idToken: async () => "sample",
    saveBar: { show: async () => undefined, hide: async () => undefined, leaveConfirmation: async () => undefined },
    pickCollections: async () => null,
    pickVariant: async () => null,
    query: async () =>
      Response.json({
        data: {
          shop: {
            id: "sample",
            name: "Example shop",
            url: "https://example.com",
            email: "help@example.com",
            currencyCode: "USD",
            ianaTimezone: "UTC",
            shopAddress: { latitude: null, longitude: null, formatted: [] },
            storeFacts: null,
            shopPolicies: [],
            vacation: null
          },
          deliveryPromiseSettings: { processingTime: null },
          deliveryProfiles: { nodes: [] },
          metafieldsSet: { userErrors: [] }
        }
      }).json()
  }
}

export const FirstUse = {
  render: () => {
    const root = document.createElement("div")
    render(<StructuredDataPage api={exampleApi()} />, root)
    return root
  },
  play: async ({ canvasElement: root }: { canvasElement: HTMLElement }) => {
    await findByText(root, "Example shop", { selector: ".sd-detail strong" })
    await findByText(root, "Review public information")
    const contact = await findByText(root, "Contact and hours", { selector: "s-button[aria-pressed]" })
    contact.click()
    await findByText(root, "Customer support", { selector: "h2" })
    const choose = (label: string, value: string) => {
      const field = root.querySelector(`s-select[label="${label}"]`)
      if (!field) {
        throw new Error(`Missing ${label} field`)
      }
      Object.assign(field, { value })
      field.dispatchEvent(new Event("change", { bubbles: true }))
    }
    choose("Support hours", "set")
    await findByText(root, "Time range")
    choose("Support hours closes", "17:30")
    await findByText(root, "9:00 AM to 5:30 PM", { selector: ".sd-summary dd" })
    const returns = await findByText(root, "Returns", { selector: "s-button[aria-pressed]" })
    returns.click()
    const add = await findByText(root, "Add return policy")
    add.click()
    await findByText(root, "Remove return policy")
    const shipping = await findByText(root, "Shipping", { selector: "s-button[aria-pressed]" })
    shipping.click()
    await findByText(root, "Add closure", { selector: "s-button[commandFor]" })
    returns.click()
    await findByText(root, "Remove return policy")
  }
}

export async function openEditorSection(root: HTMLElement, label: string) {
  const section = await findByText(root, label, { selector: "s-button[aria-pressed]" })
  section.click()
}
