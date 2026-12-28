import { findByText } from "@testing-library/dom"
import { render } from "preact"
import { addDays, localDate } from "../../../shared/vacation"
import { type AdminApi, createI18n } from "../adminApi"
import { VacationPage } from "./VacationPage"

export default { title: "Merchant Kit/Vacation" }
type Canvas = { canvasElement: HTMLElement }
function page(mode: "empty" | "scheduled" | "pause" | "denied" | "repair" | "placed") {
  const root = document.createElement("div")
  const start = addDays(localDate(new Date(), "UTC"), 10)
  const api: AdminApi = {
    i18n: createI18n("en-US"),
    appId: "sample",
    loading: () => undefined,
    toast: { show: () => undefined },
    intents: {},
    idToken: async () => "sample",
    saveBar: { show: async () => undefined, hide: async () => undefined, leaveConfirmation: async () => undefined },
    pickVariant: async () => null,
    pickCollections: async () => null,
    query: async () => {
      if (mode === "denied") {
        throw new Error("Access denied")
      }
      return Response.json({
        data: {
          shop: {
            id: "sample",
            ianaTimezone: "UTC",
            myshopifyDomain: "sample.myshopify.com",
            themeNotice: { jsonValue: mode === "repair" ? "theme-id" : "app", compareDigest: "digest" },
            vacation:
              mode === "empty"
                ? null
                : {
                    compareDigest: "sample",
                    jsonValue: {
                      version: 1,
                      notice: mode === "repair" ? { link: "http://example.com" } : undefined,
                      startsOn: start,
                      endsOn: addDays(start, 4),
                      shipsOn: addDays(start, 5),
                      orders: mode === "pause" ? "pause" : "keep"
                    }
                  }
          },
          shopifyFunctions: { nodes: [] },
          deliveryCustomizations: { nodes: [] },
          validations: { nodes: [] },
          deliveryPromiseSettings: { deliveryDatesEnabled: false },
          themes: {
            nodes:
              mode === "repair" || mode === "placed"
                ? [
                    {
                      id: "theme-id",
                      name: "Sample",
                      role: "MAIN",
                      processing: false,
                      processingFailed: false,
                      updatedAt: "today",
                      files: {
                        pageInfo: { hasNextPage: false },
                        nodes: [
                          { filename: "config/settings_data.json", body: { content: '{"current":{}}' } },
                          {
                            filename: "templates/product.json",
                            body: {
                              content: JSON.stringify({
                                sections: {
                                  main: {
                                    type: "product",
                                    blocks:
                                      mode === "placed"
                                        ? {
                                            a: {
                                              type: "shopify://apps/merchant-kit/blocks/vacation-announcement/sample"
                                            },
                                            b: { type: "shopify://apps/merchant-kit/blocks/vacation-ship-date/sample" }
                                          }
                                        : {}
                                  }
                                }
                              })
                            }
                          }
                        ]
                      }
                    }
                  ]
                : []
          }
        }
      }).json()
    }
  }
  render(<VacationPage api={api} />, root)
  return root
}
export const FirstUse = {
  render: () => page("empty"),
  play: async ({ canvasElement }: Canvas) => {
    const button = await findByText(canvasElement, "Choose dates")
    if (!canvasElement.querySelector('s-section s-icon[type="calendar-time"]')) {
      throw new Error("Expected a decorative calendar beside the first-use prompt")
    }
    button.click()
    await findByText(canvasElement, "Keep taking orders")
  }
}
export const Scheduled = {
  render: () => page("scheduled"),
  play: async ({ canvasElement }: Canvas) => {
    await findByText(canvasElement, "Scheduled")
    await findByText(canvasElement, "Local delivery")
    await findByText(canvasElement, "Pickup in store")
    await findByText(canvasElement, "Notice starts")
    await findByText(canvasElement, "Checkout ship dates", { exact: false })
    if (!canvasElement.querySelector('s-icon[type="alert-circle"][tone="warning"]')) {
      throw new Error("Missing checkout warning when the delivery customization is off")
    }
    if (!canvasElement.querySelector('s-icon[type="info"][tone="info"]')) {
      throw new Error("An unverified theme needs an information icon")
    }
  }
}
export const Paused = {
  render: () => page("pause"),
  play: async ({ canvasElement }: Canvas) => {
    await findByText(canvasElement, "Customers can still add items to their cart.")
    await findByText(canvasElement, "Cancel vacation")
  }
}
export const NoAccess = {
  render: () => page("denied"),
  play: async ({ canvasElement }: Canvas) => {
    await findByText(canvasElement, /Ask the store owner/)
  }
}

export const RepairNotice = {
  render: () => page("repair"),
  play: async ({ canvasElement }: Canvas) => {
    await findByText(canvasElement, "Your theme controls the notice. Fix these saved app settings to continue.")
    if (!canvasElement.querySelector('s-text-field[name="link"]')) {
      throw new Error("Missing notice link")
    }
  }
}

export const MissingCart = {
  render: () => page("placed"),
  play: async ({ canvasElement }: Canvas) => {
    await findByText(canvasElement, /Shown only where placed/)
    const link = await findByText(canvasElement, "Add ship date to cart")
    if (!link.getAttribute("href")?.includes("template=cart&")) {
      throw new Error("Wrong cart editor link")
    }
  }
}
