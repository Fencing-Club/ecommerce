import { defaults, type Workspace, type Purchase, type Shipment } from "../../shared/orderMerge"
import { createI18n, type AdminApi } from "../src/adminApi"
export function exampleStore(now: number): Workspace {
  const rows = [
    ["Avery Reed", "Seattle, WA", "1041", "1048"],
    ["Sam Rivera", "Portland, OR", "1042", "1046"],
    ["Jules Chen", "Tacoma, WA", "1031", "1038", "1044"],
    ["Nora Patel", "Salem, OR", "1024", "1039"],
    ["Drew West", "Seattle, WA", "1019", "1021"]
  ]
  const orders: Purchase[] = rows.flatMap(([person = "", city = "", ...nums], i) =>
    nums.map((n, j) => ({
      id: "gid://shopify/Order/" + n,
      name: "#" + n,
      created: now - (i * 7 + 3 - j) * 60000,
      updated: "1",
      account: "gid://shopify/Customer/" + (100 + i),
      destination: city,
      recipient: person,
      address: "120 Pine St, " + city + ", US",
      country: "US",
      location: "main",
      locationName: "Northwind warehouse",
      service: "Ground",
      serviceCode: "GROUND",
      currency: "USD",
      tags: [],
      customerTags: [],
      refunded: 0,
      paid: j === 0 ? 4500 : 6500,
      shipping: 500,
      subtotal: j === 0 ? 4000 : 6000,
      risks:
        i === 4 && j === 0
          ? ["has fulfillment activity.", "is not fully paid.", "requires domestic parcel shipping."]
          : [],
      shippedAt: 0,
      emailKey: "",
      note: "",
      items: [
        {
          id: n,
          title: j === 0 ? "Fencing glove" : "Foil body cord",
          quantity: 1,
          sku: j === 0 ? "GLOVE-M" : "CORD",
          product: "item",
          details: j === 0 ? "Right hand, size 8" : "Two pin",
          grams: 200
        }
      ]
    }))
  )
  return {
    now,
    shippingSample: { count: 200, average: 500 },
    settings: {
      ...defaults,
      verificationLocation: "main",
      verificationReference: "Sandbox run 421",
      warehouse: true,
      shipping: true,
      integrations: true,
      otherApps: true
    },
    orders,
    shipments: [],
    zone: "America/Los_Angeles",
    currency: "USD",
    revision: 1,
    active: 0,
    dismissed: [],
    partial: false,
    missing: [],
    owner: true,
    canReadReturns: false,
    reviewed: false,
    reviewUrl: "https://apps.shopify.com/example#modal-show=WriteReviewModal",
    all: false,
    queue: {}
  }
}
export function exampleShipment(data: Workspace): Shipment {
  return {
    id: "om-example",
    stage: "packing",
    version: 1,
    created: data.now,
    updated: data.now,
    events: [],
    settings: data.settings,
    delivery: "off",
    automatic: false,
    fingerprint: "sample",
    orders: data.orders.slice(0, 2).map((o) => ({ id: o.id, name: o.name, refund: 0 })),
    shippingOrder: { id: "gid://shopify/Order/1052", name: "#1052" }
  }
}
export const exampleApi: AdminApi = {
  i18n: createI18n("en-US"),
  idToken: async () => "story",
  loading: () => undefined,
  query: async () => ({}),
  toast: { show: () => undefined },
  intents: {},
  appId: "example",
  pickCollections: async () => null,
  pickVariant: async () => null,
  saveBar: { show: async () => undefined, hide: async () => undefined, leaveConfirmation: async () => undefined }
}
