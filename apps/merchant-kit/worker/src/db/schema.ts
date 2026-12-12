// The Worker's D1 database: each shop's sending address, email templates, back-in-stock settings and requests, and the
// orders that got a Rewards reward. Every row belongs to one shop, by its myshopify domain. Migrations in
// worker/migrations are generated from this file; see docs/database.md.
import { foreignKey, index, integer, primaryKey, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core"
import { unknownCostReasons } from "../../../shared/rewardsResults"

const time = (name: string) => integer(name, { mode: "timestamp_ms" })

/** A shop's sending address: a domain it added and verified, and the name and mailbox its email comes from. */
export const senders = sqliteTable("senders", {
  shop: text("shop").primaryKey(),
  /** One shop per domain, so no shop can send as another's. */
  domain: text("domain").notNull().unique(),
  /** The domain's ID in Resend, which verifies it and sends from it. */
  resendDomainId: text("resend_domain_id").notNull(),
  /** Resend's last word on the domain, refreshed whenever the shop checks. Only a verified domain sends. */
  verified: integer("verified", { mode: "boolean" }).notNull().default(false),
  /** The name shoppers see. Empty uses the shop's name. */
  fromName: text("from_name").notNull().default(""),
  /** The part before the @, such as `alerts`. */
  mailbox: text("mailbox").notNull().default("alerts"),
  createdAt: time("created_at").notNull()
})

/** A shop's own version of one of the app's emails. A shop without one gets the app's default. */
export const emailTemplates = sqliteTable(
  "email_templates",
  {
    shop: text("shop").notNull(),
    /** Which email, such as `back-in-stock`. */
    kind: text("kind").notNull(),
    /** Liquid, rendered to one line. */
    subject: text("subject").notNull(),
    /** Liquid, rendered to the email's HTML. */
    html: text("html").notNull(),
    updatedAt: time("updated_at").notNull()
  },
  (table) => [primaryKey({ columns: [table.shop, table.kind] })]
)

/** How a shop sends back-in-stock alerts. A shop without a row gets the defaults in `restock.ts`. */
export const restockSettings = sqliteTable("restock_settings", {
  shop: text("shop").primaryKey(),
  /** Whether alerts send at all. Requests are taken either way. */
  enabled: integer("enabled", { mode: "boolean" }).notNull(),
  /** The fewest units for sale before alerts send, so one returned unit doesn't wake the whole list. */
  minimumStock: integer("minimum_stock").notNull(),
  /** Alerts per unit for sale in each round, oldest requests first. Null sends to everyone at once. */
  alertsPerUnit: real("alerts_per_unit"),
  /** Hours between rounds for one variant while it stays in stock, when alerts go out per unit. */
  hoursBetweenRounds: integer("hours_between_rounds").notNull()
})

/** Where a request stands. A request is sending only while one run holds it; a failed one says why. */
export const requestStatuses = ["waiting", "sending", "sent", "failed"] as const

/** A shopper's request to hear when a variant can be bought again. */
export const restockRequests = sqliteTable(
  "restock_requests",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    shop: text("shop").notNull(),
    productId: text("product_id").notNull(),
    variantId: text("variant_id").notNull(),
    /** The variant's inventory item, which the inventory webhook names. */
    inventoryItemId: text("inventory_item_id").notNull(),
    /** Lowercased. */
    email: text("email").notNull(),
    status: text("status", { enum: requestStatuses }).notNull().default("waiting"),
    requestedAt: time("requested_at").notNull(),
    /** The run that holds a sending request, and since when, so a run that died lets go. */
    claim: text("claim"),
    claimedAt: time("claimed_at"),
    sentAt: time("sent_at"),
    /** Why the last try failed, in Resend's or the app's words. */
    failure: text("failure")
  },
  (table) => [
    uniqueIndex("restock_requests_shop_variant_email").on(table.shop, table.variantId, table.email),
    index("restock_requests_shop_status_variant").on(table.shop, table.status, table.variantId, table.requestedAt),
    index("restock_requests_shop_item").on(table.shop, table.inventoryItemId),
    index("restock_requests_shop_email").on(table.shop, table.email)
  ]
)

/**
 * An order that got a Rewards reward, for the Rewards page's results. It keeps no customer details: only the order's
 * ID, when it was placed and its sales. A cancelled order is deleted.
 */
export const rewardOrders = sqliteTable(
  "reward_orders",
  {
    shop: text("shop").notNull(),
    /** The order's global ID. */
    orderId: text("order_id").notNull(),
    orderedAt: time("ordered_at").notNull(),
    /** The order's total after discounts, before shipping and tax, in the store's currency. */
    sales: real("sales").notNull()
  },
  (table) => [
    primaryKey({ columns: [table.shop, table.orderId] }),
    index("reward_orders_shop_ordered").on(table.shop, table.orderedAt)
  ]
)

/** A reward an order got, and what it cost the store when the order came in. */
export const orderRewards = sqliteTable(
  "order_rewards",
  {
    shop: text("shop").notNull(),
    orderId: text("order_id").notNull(),
    /** `free-shipping`, or the ID of the tier whose gift the order got. */
    reward: text("reward").notNull(),
    /** The tier's amount when the order came in, or null for free shipping. Results group tiers by it. */
    tierMinimum: real("tier_minimum"),
    /** In the store's currency, or null when it couldn't be priced. */
    cost: real("cost"),
    /** Why the cost couldn't be priced. */
    unknownCost: text("unknown_cost", { enum: unknownCostReasons })
  },
  (table) => [
    primaryKey({ columns: [table.shop, table.orderId, table.reward] }),
    foreignKey({
      columns: [table.shop, table.orderId],
      foreignColumns: [rewardOrders.shop, rewardOrders.orderId]
    }).onDelete("cascade")
  ]
)
