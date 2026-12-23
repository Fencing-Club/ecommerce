import type { SalesChannel } from "./store-marks"

// A sample month's costs, by the store each belongs to, in dollars. Every one is a cost Copacker reads from a store, a
// purchase order or a monthly bill. Credits, such as reimbursements, are negative. Each cost's name is its key under
// marketing.profit.costs.

export type Cost = {
  key: string
  // The store that charges it, where only one does.
  from?: SalesChannel
  amazon: number
  shopify: number
  ebay: number
}

const shared = <K extends string>(key: K, amazon: number, shopify: number, ebay: number) => ({
  key,
  amazon,
  shopify,
  ebay
})
const only = <K extends string>(from: SalesChannel, key: K, amount: number) => ({
  ...shared(key, 0, 0, 0),
  from,
  [from]: amount
})

export const costGroups = [
  {
    key: "goods",
    costs: [
      shared("unitCost", 23_400, 11_140, 2350),
      shared("freight", 3120, 1480, 310),
      shared("customsDuties", 1040, 500, 100),
      shared("tariffs", 3350, 1590, 340),
      shared("insurance", 210, 100, 20),
      shared("labeling", 640, 300, 60),
      shared("packing", 720, 340, 70),
      shared("rushFees", 260, 120, 30),
      shared("foreignTransactionFees", 330, 160, 30),
      shared("surcharges", 310, 150, 30),
      shared("supplierDiscounts", -1090, -510, -100)
    ]
  },
  {
    key: "fees",
    costs: [
      only("amazon", "referralFees", 17_520),
      only("amazon", "fbaFees", 10_440),
      only("amazon", "storageFees", 1180),
      only("amazon", "adjustments", -410),
      only("shopify", "amazonFulfillment", 1980),
      only("shopify", "paymentsFees", 1610),
      only("shopify", "planAndApps", 410),
      only("ebay", "sellingFees", 1610),
      only("ebay", "storeSubscription", 60),
      only("ebay", "listingFees", 40),
      only("ebay", "financeCharges", 30)
    ]
  },
  {
    key: "advertising",
    costs: [only("amazon", "amazonAds", 12_240), only("ebay", "payPerClick", 450)]
  },
  {
    key: "shipping",
    costs: [
      only("amazon", "transport", 2220),
      only("amazon", "amazonFreight", 1900),
      only("amazon", "inboundPlacement", 1340),
      only("amazon", "importTaxes", 620),
      only("shopify", "shippingLabels", 4430),
      only("shopify", "carrierAdjustments", 260),
      only("ebay", "shippingLabels", 710),
      only("ebay", "carrierAdjustments", 50)
    ]
  },
  {
    key: "refunds",
    costs: [
      only("amazon", "refunds", 2960),
      only("shopify", "refunds", 250),
      only("shopify", "disputes", 80),
      only("ebay", "refunds", 60)
    ]
  },
  { key: "monthly", costs: [shared("monthlyBills", 180, 380, 80)] }
] as const satisfies { key: string; costs: Cost[] }[]

export type CostGroup = (typeof costGroups)[number]
export const costCount = costGroups.reduce((sum, { costs }) => sum + costs.length, 0)

const sales: Record<SalesChannel, number> = { amazon: 121_480, shopify: 51_260, ebay: 12_180 }
export type Channel = SalesChannel | "all"

// What a cost comes to for one store, or for all of them.
export const amountFor = (cost: Cost, channel: Channel) =>
  channel === "all" ? cost.amazon + cost.shopify + cost.ebay : cost[channel]

// A channel's sales, less each group of costs in turn, down to what's left.
export function breakdown(channel: Channel) {
  const total = channel === "all" ? sales.amazon + sales.shopify + sales.ebay : sales[channel]
  let left = total
  const groups = costGroups.map(({ key, costs }) => {
    const amount = costs.reduce((sum, cost) => sum + amountFor(cost, channel), 0)
    left -= amount
    return { key, amount, left }
  })
  return { sales: total, groups, profit: left }
}
