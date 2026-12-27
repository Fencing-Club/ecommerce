import { findByText } from "@testing-library/dom"
import { render } from "preact"
import { StructuredDataPage } from "./StructuredDataPage"
import { FirstUse, openEditorSection, exampleApi } from "./StructuredDataPage.stories"

export default { title: "Merchant Kit/Structured data/Shipping" }

export const ProductProfiles = {
  render: () => {
    const api = exampleApi()
    const query = api.query
    const pageInfo = { hasNextPage: false, endCursor: null }
    const profiles = ["Standard", "Oversize"].map((name, index) => ({
      name,
      id: String(index + 1),
      version: 1,
      default: index === 0,
      profileLocationGroups: [
        {
          locationGroup: { id: "group" + index },
          locationGroupZones: {
            pageInfo,
            nodes: [
              {
                zone: {
                  id: "zone" + index,
                  name: "Domestic",
                  countries: [{ code: { countryCode: "US", restOfWorld: false } }]
                },
                methodDefinitions: {
                  pageInfo,
                  nodes: [
                    {
                      id: "method" + index,
                      name: "Flat",
                      active: true,
                      methodConditions: [],
                      rateProvider: {
                        __typename: "DeliveryRateDefinition",
                        price: { amount: index ? "17" : "8", currencyCode: "USD" }
                      }
                    }
                  ]
                }
              }
            ]
          }
        }
      ]
    }))
    api.query = async (document, options) => {
      const response = await query<{ shop: Record<string, unknown> }>(document, options)
      const id = options?.variables?.id
      const variants = id === "1" ? [{ id: "20" }, { id: "21" }] : [{ id: "22" }]
      return Response.json({
        data: {
          ...response.data,
          shop: { ...response.data?.shop, features: { marketDrivenShipping: false } },
          deliveryCustomizations: { pageInfo, nodes: [] },
          shopifyFunctions: { nodes: [] },
          currentAppInstallation: { accessScopes: [{ handle: "read_products" }] },
          deliveryProfiles: { pageInfo, nodes: profiles },
          deliveryProfile: {
            id,
            version: 1,
            sellingPlanGroups: { nodes: [] },
            profileItems: {
              pageInfo,
              edges: [{ cursor: "item", node: { product: { id: "product" }, variants: { pageInfo, nodes: variants } } }]
            }
          }
        }
      }).json()
    }
    const root = document.createElement("div")
    render(<StructuredDataPage api={api} />, root)
    return root
  },
  play: async ({ canvasElement: root }: { canvasElement: HTMLElement }) => {
    await openEditorSection(root, "Shipping")
    await findByText(root, "Standard (2 variants)", { selector: "s-text" })
    await findByText(root, "Oversize (1 variant)", { selector: "s-text" })
    await findByText(root, /United States for \$17/, { selector: "s-text" })
  }
}

export const MissingLocations = {
  render: () => {
    const api = exampleApi()
    const query = api.query
    api.query = async (document, options) => {
      const response = await query<{ shop: Record<string, unknown> }>(document, options)
      return Response.json({
        data: {
          ...response.data,
          shop: { ...response.data?.shop, features: { marketDrivenShipping: true } },
          deliveryCustomizations: { pageInfo: { hasNextPage: false }, nodes: [] },
          currentAppInstallation: { accessScopes: [{ handle: "read_markets" }] }
        }
      }).json()
    }
    const root = document.createElement("div")
    render(<StructuredDataPage api={api} />, root)
    return root
  },
  play: async ({ canvasElement: root }: { canvasElement: HTMLElement }) => {
    await openEditorSection(root, "Shipping")
    await findByText(root, /Allow Structured Data to read locations/)
  }
}

export const EmptyProfile = {
  render: FirstUse.render,
  play: async ({ canvasElement: root }: { canvasElement: HTMLElement }) => {
    await openEditorSection(root, "Shipping")
    await findByText(root, "No shipping zones yet. Add them in Shipping and delivery.")
    await findByText(root, "Add closure", { selector: "s-button[commandFor]" })
  }
}
