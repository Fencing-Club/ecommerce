// The film's demo business, the same brand, partners and products as the landing page's pictures of the app. Every
// number agrees with every other, and with the pages scripts/screens.ts photographs. The best-seller sells 61 a day and
// more takes 60 days, 25 for the supplier to make and 35 for the forwarder to ship, so with 1,140 left it sells out in
// 18, six weeks before an order placed that day could arrive. Six weeks earlier there were 3,702, enough for the 60 days
// with a day's sales to spare: that's the day to order.
export const bestSeller = { name: "Steel Bottle 32 oz", sku: "SM-3201", perDay: 61, inStock: 1140, daysLeft: 18 }
export const makes = 25
export const ships = 35
export const leadTime = makes + ships
// What the six weeks without it would lose, as the app's Restock page works it out.
const price = 30
export const lostSales = (leadTime - bestSeller.daysLeft) * bestSeller.perDay * price

// The year's last stretch, in days from the day to order, September 25. It ends when an order placed six weeks late
// would arrive.
export const season = {
  arrives: 60,
  sellsOut: 60,
  rushFrom: 60,
  rushTo: 97,
  end: 60 + leadTime - bestSeller.daysLeft,
  start: 3702,
  ordered: 2520
}

export const supplier = "Shenzhen Metalworks"
export const order = {
  number: "PO-1042",
  lines: [
    { name: "Steel Bottle 32 oz", sku: "SM-3201", units: 2520, cost: 4.5 },
    { name: "Trail Mug 12 oz", sku: "SM-1204", units: 660, cost: 3.5 },
    { name: "Steel Tumbler 20 oz", sku: "SM-2004", units: 720, cost: 3.8 },
    { name: "Camp Kettle", sku: "SM-2210", units: 360, cost: 7.2 },
    { name: "Food Jar 16 oz", sku: "SM-1603", units: 600, cost: 4.1 },
    { name: "Cook Pot 2 qt", sku: "SM-2302", units: 360, cost: 6.4 }
  ]
} as const
export const orderTotal = order.lines.reduce((sum, line) => sum + line.units * line.cost, 0)

// How the order's cartons split between Amazon's networks.
export const networks = [
  { name: "FBA", detail: "Ready to sell", units: 1320, cartons: 75 },
  { name: "AWD", detail: "Bulk storage, US", units: 1500, cartons: 80 },
  { name: "GWD", detail: "Bulk storage, China", units: 2400, cartons: 120 }
] as const

// A month's sales, and what they cost.
export const month = {
  sales: 184_920,
  costs: [
    { name: "Products", amount: 49_210 },
    { name: "Amazon fees", amount: 38_460 },
    { name: "Ads", amount: 16_080 },
    { name: "Freight and duty", amount: 9_830 }
  ],
  profit: 71_340
} as const

export const count = (value: number) => Math.round(value).toLocaleString("en-US")
export const money = (value: number) => `$${count(value)}`
export const cents = (value: number) =>
  `$${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
