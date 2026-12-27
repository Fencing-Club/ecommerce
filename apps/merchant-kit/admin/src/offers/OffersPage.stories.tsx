import { findByRole, findByText, getByText, queryByRole, waitFor } from "@testing-library/dom"
import { render } from "preact"
import { type AdminApi, createI18n } from "../adminApi"
import { OffersPage } from "./OffersPage"

export default { title: "Merchant Kit/Bundle and save", excludeStories: ["offerPage", "control"] }

// The story runner renders the hosts without Shopify's shadow DOM.
export function control<Tag extends "s-button" | "s-search-field" | "s-number-field" | "s-select">(
  root: HTMLElement,
  tag: Tag,
  label: string
) {
  return waitFor(() => {
    const match = Array.from(root.querySelectorAll(tag)).find(
      (element) =>
        (element.getAttribute("accessibilityLabel") ?? element.getAttribute("label") ?? element.textContent) === label
    )
    if (!match) {
      throw new Error(`Missing ${tag} named ${label}`)
    }
    return match
  })
}

export function offerPage(count: number, failure?: "denied" | "variant", rewards = false) {
  const root = document.createElement("div")
  const pageInfo = { hasNextPage: false, endCursor: null }
  const product = { id: "gid://shopify/Product/1", title: "Cotton socks", onlineStoreUrl: null, featuredImage: null }
  const nodes = Array.from({ length: count }, (_, index) => ({
    id: "gid://shopify/DiscountAutomaticNode/" + (index + 1),
    configuration: {
      jsonValue: {
        count: "product",
        defaultQuantity: null,
        popularQuantity: null,
        packs: [
          { quantity: 2, percent: 5 },
          { quantity: 5, percent: 10 }
        ],
        includeProductIds: [product.id],
        includeCollectionIds: [],
        excludeCollectionIds: [],
        excludeProductIds: []
      }
    },
    discount: {
      __typename: "DiscountAutomaticApp",
      title: "Socks " + (index + 1),
      status: index && !rewards ? "EXPIRED" : "ACTIVE",
      createdAt: "2026-01-01T00:00:00Z",
      updatedAt: "2026-01-01T00:00:00Z",
      startsAt: "2026-01-01T00:00:00Z",
      endsAt: index && !rewards ? "2026-01-02T00:00:00Z" : null,
      asyncUsageCount: 0,
      appDiscountType: { functionId: "sample" },
      combinesWith: { productDiscounts: false, orderDiscounts: false, shippingDiscounts: true }
    }
  }))
  const api: AdminApi = {
    i18n: createI18n("en-US"),
    intents: {},
    appId: "sample",
    loading: () => undefined,
    toast: { show: () => undefined },
    idToken: async () => "",
    saveBar: { show: async () => undefined, hide: async () => undefined, leaveConfirmation: async () => undefined },
    pickCollections: async () => null,
    pickVariant: async () => ({ id: "gid://shopify/ProductVariant/1", title: "M" }),
    query: async (document) => {
      if (rewards && document.includes("query ActiveRewards")) {
        const gift = { id: "gift", rewards: { id: "settings" }, discount: {} }
        return { data: { discountNodes: { nodes: [...nodes, gift], pageInfo } } }
      }
      if (
        (failure === "denied" && document.includes("query BundleDiscounts")) ||
        (failure === "variant" && document.includes("query CheckVariant"))
      ) {
        failure = undefined
        throw new Error("Access denied")
      }
      return Response.json({
        data: {
          shop: { id: "sample", currencyCode: "USD", ianaTimezone: "UTC", bundleOffers: null },
          shopifyFunctions: { nodes: [] },
          discountNodesCount: { count: count ? 1 : 0 },
          shippingDiscounts: { count: 0 },
          discountNodes: { nodes, pageInfo },
          metafieldsSet: { userErrors: [] },
          themes: { nodes: [] },
          nodes: [{ ...product, priceRangeV2: { minVariantPrice: { amount: "11.95", currencyCode: "USD" } } }],
          products: {
            nodes: [{ ...product, priceRangeV2: { minVariantPrice: { amount: "11.95", currencyCode: "USD" } } }]
          },
          product: { collections: { nodes: [], pageInfo } },
          productVariant: {
            title: "M",
            price: "11.95",
            availableForSale: true,
            sellableOnlineQuantity: 3,
            inventoryPolicy: "DENY",
            inventoryItem: { tracked: true },
            product
          }
        }
      }).json()
    }
  }
  render(<OffersPage api={api} />, root)
  return root
}

type Canvas = { canvasElement: HTMLElement }
export const RewardConflicts = {
  render: () => offerPage(4, undefined, true),
  play: async ({ canvasElement }: Canvas) => {
    const summary = await findByText(canvasElement, /store checks? needs? attention/i)
    summary.click()
    await findByText(canvasElement, "Rewards may conflict with 4 offers")
    const offers = await findByRole(canvasElement, "list")
    await findByText(offers, "Socks 3", { selector: "s-link" })
    if (offers.children.length !== 3) {
      throw new Error("Preview three affected offers")
    }
    const more = await control(canvasElement, "s-button", "Show 1 more offer")
    more.click()
    await findByText(offers, "Socks 4", { selector: "s-link" })
    const fewer = await control(canvasElement, "s-button", "Show fewer offers")
    fewer.click()
    await waitFor(() => {
      if (offers.children.length !== 3) {
        throw new Error("Collapse affected offers")
      }
    })
  }
}
export const FirstUse = {
  render: () => offerPage(0),
  play: async ({ canvasElement }: Canvas) => {
    await findByRole(canvasElement, "heading", { name: "Create your first offer" })
    if (queryByRole(canvasElement, "group", { name: "Bundle and save" })) {
      throw new Error("Wait for the first offer before showing the product check")
    }
  }
}
export const Retry = {
  render: () => offerPage(1, "denied"),
  play: async ({ canvasElement }: Canvas) => {
    await findByText(canvasElement, /Ask the store owner/)
    const reload = await control(canvasElement, "s-button", "Reload offers")
    if (!reload.closest('s-banner[tone="critical"]') || reload.slot !== "secondary-actions") {
      throw new Error("Use the critical state when offers cannot load")
    }
    reload.click()
    await findByText(canvasElement, "Socks 1")
  }
}
export const NextPage = {
  render: () => offerPage(22),
  play: async ({ canvasElement }: Canvas) => {
    const next = await control(canvasElement, "s-button", "Next")
    if (
      !canvasElement.querySelector('s-badge[icon="check-circle"][tone="success"]') ||
      !canvasElement.querySelector('s-badge[icon="clock"][tone="neutral"]')
    ) {
      throw new Error("Show distinct badges for active and expired offers")
    }
    next.click()
    await findByText(canvasElement, "Socks 21")
    await findByText(canvasElement, "21–22 of 22")
    const sections = await findByRole(canvasElement, "group", { name: "Bundle and save" })
    getByText(sections, "Check a product").click()
    await control(canvasElement, "s-search-field", "Search products")
    getByText(sections, "Offers").click()
    await findByText(canvasElement, "21–22 of 22")
    const previous = await control(canvasElement, "s-button", "Previous")
    previous.click()
    await findByText(canvasElement, "Socks 1")
    await findByText(canvasElement, "1–20 of 22")
    const filter = await control(canvasElement, "s-select", "Status")
    filter.value = "scheduled"
    filter.dispatchEvent(new Event("change"))
    const clear = await control(canvasElement, "s-button", "Clear filters")
    await findByText(canvasElement, "0 offers found", { selector: "output" })
    clear.click()
    await findByText(canvasElement, "1–20 of 22")
  }
}
