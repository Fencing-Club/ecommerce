import { findByText } from "@testing-library/dom"
import { render } from "preact"
import { emptyRewardsSettings, type Tier } from "../../shared/rewards"
import { type AdminApi, createI18n } from "../src/adminApi"
import { RewardsPage } from "../src/rewards/RewardsPage"

type Mode = "empty" | "large" | "saved" | "denied" | "market" | "incomplete"

export function rewardsApi(mode: Mode): AdminApi {
  const tiers = Array.from({ length: mode === "large" ? 10 : 1 }, (_, index): Tier => ({
    id: "tier" + index,
    minimum: 100 + index * 50,
    amounts: { CAD: 140 + index * 70 },
    customers: null,
    startsAt: null,
    endsAt: null,
    gifts: [
      {
        id: "gift" + index,
        name: "Gift " + (index + 1),
        type: "custom",
        on: true,
        count: 1,
        description: "",
        image: null,
        imageId: null,
        value: null,
        cost: 2
      }
    ]
  }))
  const settings =
    mode === "empty"
      ? emptyRewardsSettings
      : { ...emptyRewardsSettings, gifts: { ...emptyRewardsSettings.gifts, on: true, tiers } }
  const empty = { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } }
  let denied = mode === "denied"
  const api: AdminApi = {
    appId: "example",
    i18n: createI18n("en-US"),
    idToken: async () => "story",
    loading: () => undefined,
    intents: {},
    saveBar: { show: async () => undefined, hide: async () => undefined, leaveConfirmation: async () => undefined },
    toast: { show: () => undefined },
    pickCollections: async () => null,
    pickVariant: async () => null,
    query: async (document) => {
      if (mode === "incomplete" && document.includes("query RewardsMarkets")) {
        return Response.json({ data: { markets: { nodes: [] } } }).json()
      }
      if (mode === "market" || mode === "incomplete") {
        if (document.includes("query StoreFactsOrigins")) {
          return Response.json({
            data: {
              deliveryCustomizations: empty,
              locations: {
                ...empty,
                nodes: [
                  {
                    id: "warehouse",
                    isActive: true,
                    fulfillsOnlineOrders: true,
                    inventoryLevels: { nodes: [{ id: "stock" }] }
                  }
                ]
              }
            }
          }).json()
        }
        const parent = "gid://shopify/Market/10"
        const option = {
          __typename: "DeliveryFlatRateOptionDefinition",
          id: "economy",
          name: "Economy",
          isActive: true,
          currency: "USD",
          freeDeliveryMinimumValue: { amount: "85", currencyCode: "USD" },
          flat: {
            ...empty,
            nodes: [
              {
                id: "group",
                conditions: {
                  collectionsCount: null,
                  originLocationsCount: { precision: "EXACT", count: 1 },
                  originLocations: { ...empty, nodes: [{ id: "warehouse" }] }
                }
              }
            ]
          }
        }
        if (document.includes("query RewardsMarket")) {
          return Response.json({
            data: {
              currentAppInstallation: { accessScopes: [{ handle: "read_markets" }] },
              marketRelationshipsStatus: { version: "unchanged" },
              markets: {
                ...empty,
                nodes: [parent, "gid://shopify/Market/11"].map((id) => {
                  const owner = id === parent
                  return {
                    id,
                    name: owner ? "North America" : "Canada",
                    type: "REGION",
                    conditions: { conditionTypes: ["REGION"] },
                    status: "ACTIVE",
                    parentMarkets: owner ? empty : { ...empty, nodes: [{ id: parent }] },
                    delivery: {
                      shipping: owner ? { isEnabled: true, optionDefinitions: { ...empty, nodes: [option] } } : null
                    }
                  }
                })
              }
            }
          }).json()
        }
      }
      if (denied && document.includes("query RewardsShop")) {
        denied = false
        throw new Error("Access denied")
      }
      return Response.json({
        data: {
          shop: {
            features: { marketDrivenShipping: mode === "market" || mode === "incomplete" },
            id: "example",
            currencyCode: "USD",
            ianaTimezone: "UTC",
            enabledPresentmentCurrencies: ["CAD", "USD"],
            settings: { jsonValue: settings, compareDigest: "saved" },
            copy: null
          },
          validations: empty,
          deliveryCustomizations: empty,
          deliveryProfiles: empty,
          discountNodes: empty,
          themes: empty,
          metafieldsSet: { userErrors: [] }
        }
      }).json()
    }
  }
  return api
}

export function renderRewards(mode: Mode) {
  const canvas = document.createElement("div")
  render(<RewardsPage api={rewardsApi(mode)} />, canvas)
  return canvas
}
export async function visit(canvas: HTMLElement, name: string) {
  const button = await findByText(canvas, name, { selector: ".rw-nav s-button" })
  button.click()
}
