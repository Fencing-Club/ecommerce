// The Worker's D1 database: each shop's sending address, email templates, back-in-stock settings and requests, the
// orders that got a Rewards reward, its custom gifts' stock, the vacation emails it sent, its structured data checks
// and what they found, and what Search Console says about its pages. Every row belongs to one shop, by its myshopify
// domain, directly or through its vacation, page or check. Migrations in worker/migrations are generated from this
// file; see docs/database.md.
import { foreignKey, index, integer, primaryKey, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core"
import type { Market, ProductComparison } from "../../../shared/googleComparisons"
import { checkStatuses, checkTriggers, defaultReportFrequency, reportFrequencies } from "../../../shared/issuesApi"
import { pageKinds } from "../../../shared/pageMarkup"
import type { SignupProof } from "../../../shared/restockForm"
import { unknownCostReasons } from "../../../shared/rewardsResults"
import { productAppearances, verdicts } from "../../../shared/searchConsole"
import type { EmailIdentity } from "../../../shared/sender"
import type { Manifest } from "../blogWriter/storage"

const time = (name: string) => integer(name, { mode: "timestamp_ms" })
export const mergePolicies = sqliteTable("order_merge_policy", {
  shop: text("shop").primaryKey(),
  revision: integer("revision").notNull(),
  active: integer("active").notNull(),
  settings: text("settings", { mode: "json" }).$type<import("../../../shared/orderMerge").Settings>().notNull(),
  dismissed: text("dismissed", { mode: "json" }).$type<string[]>().notNull(),
  reviewed: integer("reviewed", { mode: "boolean" }).notNull(),
  preview: text("preview"),
  lastRun: text("last_run"),
  queue: text("queue", { mode: "json" }).$type<Record<string, number>>().notNull()
})
export const mergeShipments = sqliteTable(
  "order_merge_shipment",
  {
    id: text("id").primaryKey(),
    shop: text("shop").notNull(),
    version: integer("version").notNull(),
    updated: integer("updated").notNull(),
    record: text("record", { mode: "json" }).$type<import("../../../shared/orderMerge").Shipment>().notNull()
  },
  (t) => [index("merge_by_shop").on(t.shop, t.updated)]
)
export const mergeMembers = sqliteTable(
  "order_merge_member",
  {
    shop: text("shop").notNull(),
    source: text("source").notNull(),
    shipment: text("shipment")
      .notNull()
      .references(() => mergeShipments.id, { onDelete: "cascade" })
  },
  (t) => [primaryKey({ columns: [t.shop, t.source] })]
)

/** A short-lived authorization is never an active connection until the owner confirms the scope. */
export const googleSelections = sqliteTable(
  "google_selections",
  {
    shop: text("shop").notNull(),
    service: text("service", { enum: ["merchant", "search"] }).notNull(),
    session: text("session").notNull().unique(),
    ticket: text("ticket").unique(),
    state: text("state").unique(),
    verifier: text("verifier"),
    expires: integer("expires").notNull(),
    status: text("status", { enum: ["waiting", "ready", "denied", "failed"] }).notNull(),
    refreshToken: text("refresh_token"),
    subjectHash: text("subject_hash")
  },
  (t) => [primaryKey({ columns: [t.shop, t.service] })]
)

export const merchantAccounts = sqliteTable(
  "merchant_accounts",
  {
    shop: text("shop").primaryKey(),
    generation: text("generation").notNull().unique(),
    refreshToken: text("refresh_token"),
    subjectHash: text("subject_hash"),
    scope: text("scope").notNull(),
    account: text("account").notNull(),
    name: text("name").notNull(),
    market: text("market", { mode: "json" }).$type<Market>().notNull(),
    active: text("active"),
    updatedAt: integer("updated_at"),
    job: text("job"),
    cursor: text("cursor"),
    lease: text("lease"),
    due: integer("due"),
    attempts: integer("attempts").notNull().default(0),
    failure: text("failure", { enum: ["failed", "limited"] })
  },
  (t) => [index("merchant_due").on(t.due)]
)

/** Only a completed job can become visible. Switching accounts cascades to its old snapshots. */
export const merchantListings = sqliteTable(
  "merchant_listings",
  {
    generation: text("generation")
      .notNull()
      .references(() => merchantAccounts.generation, { onDelete: "cascade" }),
    job: text("job").notNull(),
    offer: text("offer").notNull(),
    variant: text("variant"),
    data: text("data", { mode: "json" }).$type<ProductComparison>().notNull()
  },
  (t) => [
    primaryKey({ columns: [t.generation, t.job, t.offer] }),
    index("merchant_variant").on(t.generation, t.job, t.variant)
  ]
)

export const merchantCursors = sqliteTable(
  "merchant_cursors",
  {
    generation: text("generation")
      .notNull()
      .references(() => merchantAccounts.generation, { onDelete: "cascade" }),
    job: text("job").notNull(),
    cursor: text("cursor").notNull()
  },
  (t) => [primaryKey({ columns: [t.generation, t.job, t.cursor] })]
)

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

export const appInstallations = sqliteTable(
  "app_installations",
  {
    shop: text("shop").notNull(),
    clientId: text("client_id").notNull(),
    erasing: integer("erasing", { mode: "boolean" }).notNull().default(false)
  },
  (table) => [primaryKey({ columns: [table.shop, table.clientId] })]
)

export const emailIdentities = sqliteTable("email_identities", {
  shop: text("shop").primaryKey(),
  profile: text("profile", { mode: "json" }).$type<EmailIdentity>().notNull(),
  revision: text("revision").notNull()
})

// One atomic allowance per feature and shop. Failure responses close the same window early.
export const deliveryWindows = sqliteTable(
  "delivery_windows",
  {
    shop: text("shop").notNull(),
    feature: text("feature").notNull(),
    until: time("until").notNull(),
    attempted: integer("attempted").notNull(),
    failures: integer("failures").notNull().default(0)
  },
  (table) => [primaryKey({ columns: [table.shop, table.feature] })]
)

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
  review: integer("review", { mode: "boolean" }).notNull().default(false),
  minimums: text("minimums", { mode: "json" }).$type<Record<string, number>>().notNull().default({}),
  markets: text("markets", { mode: "json" }).$type<Record<string, string>>().notNull().default({}),
  /** The fewest units for sale before alerts send, so one returned unit doesn't wake the whole list. */
  minimumStock: integer("minimum_stock").notNull(),
  /** Alerts per unit for sale in each round, oldest requests first. Null sends to everyone at once. */
  alertsPerUnit: real("alerts_per_unit"),
  /** Hours between rounds for one variant while it stays in stock, when alerts go out per unit. */
  hoursBetweenRounds: integer("hours_between_rounds").notNull()
})

/** Where a request stands. A request is sending only while one run holds it; a failed one says why. */
export const requestStatuses = ["waiting", "sending", "sent", "failed", "held"] as const

/** A shopper's request to hear when a variant can be bought again. */
export const restockRequests = sqliteTable(
  "restock_requests",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    shop: text("shop").notNull(),
    productId: text("product_id").notNull(),
    variantId: text("variant_id").notNull(),
    /** The variant's inventory item, which the inventory event names. */
    inventoryItemId: text("inventory_item_id").notNull(),
    /** Lowercased. */
    email: text("email").notNull(),
    country: text("country").notNull().default(""),
    storefront: text("storefront", { mode: "json" }).$type<{
      root: string
      locale: string
      proxy: string
      host?: string
    }>(),
    source: text("source"),
    reviewed: integer("reviewed", { mode: "boolean" }).notNull().default(false),
    attemptedAt: time("attempted_at"),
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
 * ID, when it was placed, and its amounts as they stand after any refunds. A cancelled order is deleted.
 */
export const rewardOrders = sqliteTable(
  "reward_orders",
  {
    shop: text("shop").notNull(),
    /** The order's global ID. */
    orderId: text("order_id").notNull(),
    orderedAt: time("ordered_at").notNull(),
    /** The order's total after discounts and refunds, before shipping and tax, in the store's currency. */
    sales: real("sales").notNull(),
    /**
     * What gift tiers count of the order after refunds: its subtotal before discounts, leaving out gift lines and gift
     * cards. Null when it isn't known.
     */
    giftSubtotal: real("gift_subtotal"),
    /** The currency the customer paid in. Null for an order recorded before Results kept it. */
    presentmentCurrency: text("presentment_currency"),
    /** What gift tiers count of the order after refunds, like `gift_subtotal`, in the currency the customer paid in. */
    presentmentGiftSubtotal: real("presentment_gift_subtotal"),
    /** Whether the order has had a refund. */
    refunded: integer("refunded", { mode: "boolean" }).notNull().default(false)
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
    /**
     * The tier's own amount in the currency the customer paid in, when it had one then: what checkout compared the
     * order with, and what a refund is measured against. Null for free shipping and for a tier without one.
     */
    presentmentMinimum: real("presentment_minimum"),
    /** Free shipping's minimum order total when the order came in. Null for a gift, or when it isn't known. */
    shippingMinimum: real("shipping_minimum"),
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

/**
 * A line of a rewarded order whose product didn't count toward gift tiers when the order came in, by the counting rule
 * then. What gift tiers count of the order after a refund leaves it out, as checkout did.
 */
export const uncountedOrderLines = sqliteTable(
  "uncounted_order_lines",
  {
    shop: text("shop").notNull(),
    orderId: text("order_id").notNull(),
    /** The line item's global ID. */
    lineId: text("line_id").notNull()
  },
  (table) => [
    primaryKey({ columns: [table.shop, table.orderId, table.lineId] }),
    foreignKey({
      columns: [table.shop, table.orderId],
      foreignColumns: [rewardOrders.shop, rewardOrders.orderId]
    }).onDelete("cascade")
  ]
)

/**
 * A Rewards custom gift whose stock staff track, by its ID in the Rewards settings. A gift without a row isn't tracked.
 * The count lives here rather than in the settings, so saving the Rewards page never overwrites what orders took.
 */
export const customGiftStock = sqliteTable(
  "custom_gift_stock",
  {
    shop: text("shop").notNull(),
    giftId: text("gift_id").notNull(),
    /** How many are left. Orders never take it below 0. */
    inStock: integer("in_stock").notNull()
  },
  (table) => [primaryKey({ columns: [table.shop, table.giftId] })]
)

/**
 * An order that took one of a custom gift's stock, so an event delivered twice takes one, and a cancelled order puts
 * back what it took, once.
 */
export const customGiftTakes = sqliteTable(
  "custom_gift_takes",
  {
    shop: text("shop").notNull(),
    /** The order's global ID. */
    orderId: text("order_id").notNull(),
    giftId: text("gift_id").notNull()
  },
  (table) => [
    primaryKey({ columns: [table.shop, table.orderId, table.giftId] }),
    foreignKey({
      columns: [table.shop, table.giftId],
      foreignColumns: [customGiftStock.shop, customGiftStock.giftId]
    }).onDelete("cascade")
  ]
)

/**
 * A vacation that sent its email, by its first day, which can't change once the vacation starts. Receipts survive
 * later schedules until redaction. See docs/vacation-email.md.
 */
export const vacations = sqliteTable(
  "vacations",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    shop: text("shop").notNull(),
    /** The first day away, as `YYYY-MM-DD` in the store's time zone. */
    startsOn: text("starts_on").notNull()
  },
  (table) => [uniqueIndex("vacations_shop_starts_on").on(table.shop, table.startsOn)]
)

/** A vacation email Resend took, for the Vacation page's list. It keeps nothing that names the customer. */
export const vacationEmails = sqliteTable(
  "vacation_emails",
  {
    vacationId: integer("vacation_id")
      .notNull()
      .references(() => vacations.id, { onDelete: "cascade" }),
    /** The order's global ID. */
    orderId: text("order_id").notNull(),
    /** The order's name, such as `#1001`. */
    orderName: text("order_name").notNull(),
    sentAt: time("sent_at").notNull()
  },
  (table) => [
    primaryKey({ columns: [table.vacationId, table.orderId] }),
    index("vacation_emails_vacation_sent").on(table.vacationId, table.sentAt)
  ]
)

/**
 * The first check or the daily shop refresh creates the shop's check and email settings. See
 * docs/structured-data-issues.md.
 */
export const structuredDataSettings = sqliteTable("structured_data_settings", {
  shop: text("shop").primaryKey(),
  /** Whether staff get a summary when errors or warnings remain open. */
  alerts: integer("alerts", { mode: "boolean" }).notNull().default(true),
  alertFrequency: text("alert_frequency", { enum: reportFrequencies }).notNull().default(defaultReportFrequency),
  /** Where alerts go. Null sends them to the store's own email. */
  alertEmail: text("alert_email"),
  /** The password visitors type while the storefront is closed, which checks use to load its pages. */
  storefrontPassword: text("storefront_password"),
  passwordOrigin: text("password_origin"),
  /** The shop's IANA time zone, which the daily check's 6 AM and the chart's days are in. */
  timeZone: text("time_zone").notNull().default("UTC"),
  lastAlertAt: time("last_alert_at")
})

/** A storefront page checks read: the home page, or a product, collection, page or blog post from the sitemap. */
export const structuredDataPages = sqliteTable(
  "structured_data_pages",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    shop: text("shop").notNull(),
    /** The path under the storefront's address, such as `/products/club-glove`. */
    path: text("path").notNull(),
    kind: text("kind", { enum: pageKinds }).notNull(),
    /** The page's title and image, from the sitemap or the page itself. */
    title: text("title"),
    imageUrl: text("image_url"),
    /** The product, collection, page or blog post the page shows, as a global ID, for links into the admin. */
    resourceId: text("resource_id"),
    firstSeenAt: time("first_seen_at").notNull(),
    lastCheckedAt: time("last_checked_at"),
    lastAttemptAt: time("last_attempt_at"),
    template: text("template"),
    seenIn: integer("seen_in"),
    /** When the page left the sitemap or answered 404. It comes back if it returns. */
    removedAt: time("removed_at")
  },
  (table) => [
    uniqueIndex("structured_data_pages_shop_path").on(table.shop, table.path),
    index("structured_data_pages_rotation").on(table.shop, table.removedAt, table.lastAttemptAt, table.id)
  ]
)

/** One check of a shop's pages: the daily run, Check now, chosen pages, or a theme publish. */
export const structuredDataChecks = sqliteTable(
  "structured_data_checks",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    shop: text("shop").notNull(),
    trigger: text("trigger", { enum: checkTriggers }).notNull(),
    status: text("status", { enum: checkStatuses }).notNull().default("running"),
    startedAt: time("started_at").notNull(),
    finishedAt: time("finished_at"),
    /** The storefront's address the check read, such as https://example.com. */
    origin: text("origin"),
    discovery: text("discovery", { mode: "json" }).$type<{
      root: string
      file: number
      offset: number
      digest?: string
      skipped: number
      retries: number
      complete?: boolean
    }>(),
    /** The live theme and whether the app embed was on in it, when the check read the home page. */
    themeName: text("theme_name"),
    themeId: text("theme_id"),
    embedOn: integer("embed_on", { mode: "boolean" }),
    /** Whether the stored storefront password was refused. */
    wrongPassword: integer("wrong_password", { mode: "boolean" }).notNull().default(false),
    /** When a check that Shopify asked to slow down reads again, while it waits. */
    resumesAt: time("resumes_at")
  },
  (table) => [index("structured_data_checks_shop_started").on(table.shop, table.startedAt)]
)

/** Where one page stands in one check. */
export const pageCheckOutcomes = ["pending", "checked", "unreachable", "gone"] as const

/** A page a check reads, and what reading it gave. */
export const structuredDataPageChecks = sqliteTable(
  "structured_data_page_checks",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    checkId: integer("check_id")
      .notNull()
      .references(() => structuredDataChecks.id, { onDelete: "cascade" }),
    pageId: integer("page_id")
      .notNull()
      .references(() => structuredDataPages.id, { onDelete: "cascade" }),
    outcome: text("outcome", { enum: pageCheckOutcomes }).notNull().default("pending"),
    checkedAt: time("checked_at")
  },
  (table) => [
    uniqueIndex("structured_data_page_checks_check_page").on(table.checkId, table.pageId),
    index("structured_data_page_checks_page").on(table.pageId, table.checkedAt)
  ]
)

/**
 * A problem with a page's structured data, from the check that first found it until one found it gone. A rule on a
 * page from the same sources is one finding however many checks see it.
 */
export const structuredDataFindings = sqliteTable(
  "structured_data_findings",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    pageId: integer("page_id")
      .notNull()
      .references(() => structuredDataPages.id, { onDelete: "cascade" }),
    rule: text("rule").notNull(),
    /** The sources the finding is about, such as `theme+app:judge-me`, which issues are grouped by. */
    sourceKey: text("source_key").notNull(),
    openedAt: time("opened_at").notNull(),
    closedAt: time("closed_at")
  },
  (table) => [index("structured_data_findings_page").on(table.pageId, table.closedAt)]
)

/** What each source sent for an open finding, such as both prices, as the latest check found it. */
export const structuredDataFindingSources = sqliteTable(
  "structured_data_finding_sources",
  {
    findingId: integer("finding_id")
      .notNull()
      .references(() => structuredDataFindings.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    kind: text("kind", { enum: ["theme", "embed", "app", "unknown"] }).notNull(),
    /** The app's handle, for an app's script. */
    app: text("app"),
    value: text("value"),
    currency: text("currency")
  },
  (table) => [primaryKey({ columns: [table.findingId, table.position] })]
)

/** The structured data scripts a page sent when last read, for View code. */
export const structuredDataScripts = sqliteTable(
  "structured_data_scripts",
  {
    pageId: integer("page_id")
      .notNull()
      .references(() => structuredDataPages.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    kind: text("kind", { enum: ["theme", "embed", "app", "unknown"] }).notNull(),
    app: text("app"),
    body: text("body").notNull(),
    /** The theme file that wrote a theme's script, such as `sections/main-product.liquid`, when the check found it. */
    file: text("file")
  },
  (table) => [primaryKey({ columns: [table.pageId, table.position] })]
)

/** The scripts an open finding is about, by their place among the page's scripts. */
export const structuredDataFindingScripts = sqliteTable(
  "structured_data_finding_scripts",
  {
    findingId: integer("finding_id")
      .notNull()
      .references(() => structuredDataFindings.id, { onDelete: "cascade" }),
    position: integer("position").notNull()
  },
  (table) => [primaryKey({ columns: [table.findingId, table.position] })]
)

/** An issue staff chose to ignore, on one page or on every page. */
export const structuredDataIgnores = sqliteTable(
  "structured_data_ignores",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    shop: text("shop").notNull(),
    rule: text("rule").notNull(),
    sourceKey: text("source_key").notNull(),
    pageId: integer("page_id").references(() => structuredDataPages.id, { onDelete: "cascade" }),
    /** The staff member's name, or empty when Shopify didn't give it. */
    ignoredBy: text("ignored_by").notNull().default(""),
    ignoredAt: time("ignored_at").notNull()
  },
  (table) => [index("structured_data_ignores_shop").on(table.shop)]
)

/** A theme published as the live theme, which the chart marks and a publish check follows. */
export const structuredDataThemePublishes = sqliteTable(
  "structured_data_theme_publishes",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    shop: text("shop").notNull(),
    themeId: text("theme_id").notNull(),
    themeName: text("theme_name").notNull(),
    publishedAt: time("published_at").notNull()
  },
  (table) => [index("structured_data_theme_publishes_shop").on(table.shop, table.publishedAt)]
)

/**
 * A shop's Search Console connection: the Google account's refresh token and the property its storefront is in. See
 * docs/search-console.md.
 */
export const searchConsoleConnections = sqliteTable("search_console_connections", {
  shop: text("shop").primaryKey(),
  /** The connected Google account's refresh token, for read-only Search Console access. Null once Google refused it. */
  refreshToken: text("refresh_token"),
  subjectHash: text("subject_hash"),
  /** The property the storefront's pages are in, such as `sc-domain:example.com`, or null when the account has none. */
  siteUrl: text("site_url"),
  scope: text("scope"),
  connectedAt: time("connected_at").notNull(),
  /** When Merchant Kit last read the account's properties and the store's rich result impressions. */
  refreshedAt: time("refreshed_at"),
  /** When Google stopped taking the refresh token, such as when staff removed Merchant Kit's access. */
  lostAt: time("lost_at")
})

/** Google's latest URL Inspection of a page: whether it's in Google's index, and what its rich results gave. */
export const searchConsoleInspections = sqliteTable("search_console_inspections", {
  pageId: integer("page_id")
    .primaryKey()
    .references(() => structuredDataPages.id, { onDelete: "cascade" }),
  inspectedAt: time("inspected_at").notNull(),
  scope: text("scope"),
  /** PASS when the page is in Google's index. */
  indexVerdict: text("index_verdict", { enum: verdicts }).notNull(),
  lastCrawlAt: time("last_crawl_at"),
  /** Google's verdict on the page's rich results, or null when it found none. */
  richVerdict: text("rich_verdict", { enum: verdicts }),
  inspectionLink: text("inspection_link")
})

/** A problem Google found in one of a page's rich results, at its latest inspection. */
export const searchConsoleIssues = sqliteTable(
  "search_console_issues",
  {
    pageId: integer("page_id")
      .notNull()
      .references(() => searchConsoleInspections.pageId, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    /** The rich result, as Google names it, such as `Merchant listings`. */
    type: text("type").notNull(),
    severity: text("severity", { enum: ["error", "warning"] }).notNull(),
    /** Google's words, such as `Missing field "price" (in "offers")`. */
    message: text("message").notNull()
  },
  (table) => [primaryKey({ columns: [table.pageId, table.position] })]
)

/** How often a shop's pages showed in Google with a product rich result on one day, from Search Analytics. */
export const searchConsoleImpressions = sqliteTable(
  "search_console_impressions",
  {
    shop: text("shop").notNull(),
    /** The day, `YYYY-MM-DD` in Google's time (Pacific). */
    date: text("date").notNull(),
    /** The search appearance, such as `PRODUCT_SNIPPETS`. */
    appearance: text("appearance", { enum: productAppearances }).notNull(),
    scope: text("scope"),
    impressions: integer("impressions").notNull()
  },
  (table) => [primaryKey({ columns: [table.shop, table.date, table.appearance] })]
)

// Keep delivery evidence separate. Asking for the same variant again starts a fresh wait.
export const deliveries = sqliteTable(
  "restock_deliveries",
  {
    message: text("message").primaryKey(),
    shop: text("shop").notNull(),
    requestId: integer("request_id")
      .notNull()
      .references(() => restockRequests.id, { onDelete: "cascade" }),
    signup: time("signup").notNull(),
    submitted: time("submitted").notNull(),
    delivered: time("delivered"),
    bounced: time("bounced"),
    reason: text("reason")
  },
  (table) => [index("delivery_shop").on(table.shop, table.submitted), index("delivery_request").on(table.requestId)]
)

export const restockChecks = sqliteTable("restock_checks", {
  shop: text("shop").primaryKey(),
  history: text("history", { mode: "json" })
    .$type<
      {
        at: number
        form: boolean
        inventory: boolean
        sender: boolean
        sharedSender?: boolean
        tracking?: boolean
        proof?: SignupProof
      }[]
    >()
    .notNull()
})

export const rounds = sqliteTable(
  "restock_rounds",
  {
    shop: text("shop").notNull(),
    variantId: text("variant_id").notNull(),
    market: text("market").notNull(),
    run: text("run").notNull(),
    status: text("status", { enum: ["ready", "sending", "paused", "done", "uncertain"] }).notNull(),
    approved: text("approved", { mode: "json" }).$type<number[]>().notNull(),
    submitted: integer("submitted").notNull(),
    stock: integer("stock"),
    started: time("started").notNull(),
    updated: time("updated").notNull(),
    groups: text("groups", { mode: "json" }).$type<{ at: number; count: number }[]>().notNull(),
    rule: text("rule").notNull(),
    manual: integer("manual", { mode: "boolean" }).notNull()
  },
  (table) => [primaryKey({ columns: [table.shop, table.variantId, table.market] })]
)

/** One conditional write commits the private workspace head and its job outbox together. */
export const blogWorkspaces = sqliteTable(
  "blog_workspaces",
  {
    shop: text("shop").primaryKey(),
    installation: text("installation").notNull().unique(),
    version: integer("version").notNull(),
    due: integer("due"),
    paused: integer("paused", { mode: "boolean" }).notNull(),
    manifest: text("manifest", { mode: "json" }).$type<Manifest>().notNull()
  },
  (table) => [index("blog_due").on(table.paused, table.due)]
)

// One durable crawl task per installation, source and normalized URL. A workspace never holds the URL frontier.
// A full store snapshot plus short-lived daily deltas. Only generations committed by
// this installation's manifest are visible to editors. A null version withdraws a GID.
export const blogCatalog = sqliteTable(
  "blog_catalog",
  {
    installation: text("installation")
      .notNull()
      .references(() => blogWorkspaces.installation, { onDelete: "cascade" }),
    source: text("source").notNull(),
    gid: text("gid").notNull(),
    cycle: integer("cycle").notNull(),
    title: text("title").notNull(),
    url: text("url").notNull(),
    body: text("body").notNull(),
    version: text("version"),
    bytes: integer("bytes").notNull()
  },
  (t) => [
    primaryKey({ columns: [t.installation, t.source, t.gid, t.cycle] }),
    index("blog_catalog_generation").on(t.installation, t.source, t.cycle)
  ]
)

export const blogDocuments = sqliteTable(
  "blog_documents",
  {
    id: text("id").primaryKey(),
    installation: text("installation")
      .notNull()
      .references(() => blogWorkspaces.installation, { onDelete: "cascade" }),
    source: text("source").notNull(),
    owner: text("owner").notNull(),
    url: text("url").notNull(),
    cycle: integer("cycle").notNull(),
    kind: text("kind", { enum: ["map", "page", "store"] }).notNull(),
    state: text("state", {
      enum: ["fetch", "clean", "embed", "ready", "review", "skipped", "failed", "mapped"]
    }).notNull(),
    due: integer("due").notNull().default(0),
    ticket: text("ticket"),
    attempts: integer("attempts").notNull().default(0),
    cursor: integer("cursor").notNull().default(0),
    reason: text("reason"),
    lastModified: text("last_modified"),
    etag: text("etag"),
    title: text("title"),
    excerpt: text("excerpt"),
    raw: text("raw"),
    body: text("body"),
    version: text("version"),
    vector: text("vector"),
    signature: text("signature"),
    indexed: integer("indexed", { mode: "boolean" }).notNull().default(false),
    bytes: integer("bytes").notNull().default(0),
    updated: integer("updated"),
    model: text("model"),
    cost: real("cost").notNull().default(0),
    trace: text("trace")
  },
  (t) => [
    index("blog_document_dispatch").on(t.installation, t.source, t.state, t.due),
    index("blog_document_cycle").on(t.installation, t.source, t.cycle)
  ]
)

export const blogCleanupUsage = sqliteTable("blog_cleanup_usage", {
  installation: text("installation")
    .primaryKey()
    .references(() => blogWorkspaces.installation, { onDelete: "cascade" }),
  day: integer("day").notNull(),
  calls: integer("calls").notNull()
})
