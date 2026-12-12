// Back in stock: shoppers ask on a sold-out variant's product page, and the Worker emails them, from the shop's own
// domain, once the variant can be bought online again. Each shop sets how many units must be for sale and how fast
// the alerts go out. See docs/back-in-stock.md.
import { and, asc, count, desc, eq, inArray, lt, max, min, or, type SQL, sql } from "drizzle-orm"
import { numericId, request } from "../../shared/adminApi"
import type { emailKinds } from "../../shared/emailKinds"
import { defaultRestockSettings, type RestockSettings } from "../../shared/restockSettings"
import { database } from "./db"
import { requestStatuses, restockRequests, restockSettings } from "./db/schema"
import type { EmailContext, EmailKindData, EmailSource } from "./emails"
import { batchSize, type OutgoingEmail, ResendError, sendBatch } from "./resend"
import { fromHeader, shopSender } from "./sender"
import { type Env, isSignedHex, shopAdmin, signHex } from "./shopify"
import { renderTemplate, shopTemplate } from "./templates"

const settingsColumns = {
  enabled: restockSettings.enabled,
  minimumStock: restockSettings.minimumStock,
  alertsPerUnit: restockSettings.alertsPerUnit,
  hoursBetweenRounds: restockSettings.hoursBetweenRounds
}

export async function shopRestockSettings(env: Env, shop: string): Promise<RestockSettings> {
  const stored = await database(env)
    .select(settingsColumns)
    .from(restockSettings)
    .where(eq(restockSettings.shop, shop))
    .get()
  return stored ?? defaultRestockSettings
}

export async function saveRestockSettings(env: Env, shop: string, settings: RestockSettings) {
  await database(env)
    .insert(restockSettings)
    .values({ shop, ...settings })
    .onConflictDoUpdate({ target: restockSettings.shop, set: settings })
}

/** An email address as a shopper typed it, lowercased, or null when it can't be one. */
export function normalizeEmail(value: unknown) {
  if (typeof value !== "string") {
    return null
  }
  const email = value.trim().toLowerCase()
  return email.length <= 254 && /^[^\s@<>()",;]+@[^\s@<>()",;]+\.[a-z0-9-]{2,}$/.test(email) ? email : null
}

/** A variant's global ID from its number or global ID, or null. */
export function variantGid(value: unknown) {
  if (typeof value !== "number" && typeof value !== "string") {
    return null
  }
  const id = String(value)
    .trim()
    .match(/^(?:gid:\/\/shopify\/ProductVariant\/)?(\d+)$/)?.[1]
  return id ? `gid://shopify/ProductVariant/${id}` : null
}

/** Why a shopper's request was refused. The storefront form says each in the shopper's words. */
export type RequestProblem = "invalid-email" | "unknown-variant" | "too-many"

export class RequestError extends Error {
  constructor(readonly problem: RequestProblem) {
    super(problem)
  }
}

/** The shop never opened the app, so the Worker can't reach its Admin API. */
export class NotConnectedError extends Error {}

const variantQuery = `#graphql
  query RestockVariant($id: ID!) {
    productVariant(id: $id) {
      id
      product {
        id
      }
      inventoryItem {
        id
      }
    }
  }
`

type VariantIds = {
  productVariant: { id: string; product: { id: string }; inventoryItem: { id: string } } | null
}

/**
 * Takes a shopper's request for a variant. Asking again while waiting keeps their place in line; asking again after an
 * alert, or after one failed, puts them back in line.
 */
export async function addRestockRequest(
  env: Env,
  shop: string,
  input: { variantId?: unknown; email?: unknown },
  now = Date.now()
) {
  const email = normalizeEmail(input.email)
  if (!email) {
    throw new RequestError("invalid-email")
  }
  const id = variantGid(input.variantId)
  if (!id) {
    throw new RequestError("unknown-variant")
  }
  if (!(await env.SIGNUP_LIMIT.limit({ key: `${shop}:${email}` })).success) {
    throw new RequestError("too-many")
  }
  const admin = await shopAdmin(env, shop)
  if (!admin) {
    throw new NotConnectedError(`${shop} never connected`)
  }
  const { productVariant: variant } = await request<VariantIds>(admin, variantQuery, { id })
  if (!variant) {
    throw new RequestError("unknown-variant")
  }
  const again = {
    status: "waiting",
    requestedAt: new Date(now),
    claim: null,
    claimedAt: null,
    sentAt: null,
    failure: null
  } as const
  await database(env)
    .insert(restockRequests)
    .values({
      shop,
      productId: variant.product.id,
      variantId: variant.id,
      inventoryItemId: variant.inventoryItem.id,
      email,
      ...again
    })
    .onConflictDoUpdate({
      target: [restockRequests.shop, restockRequests.variantId, restockRequests.email],
      set: again,
      setWhere: inArray(restockRequests.status, ["sent", "failed"])
    })
}

/** A run that held requests this long without finishing died, so another run may take them. */
const claimTimeout = 15 * 60 * 1000

/** Requests no run holds: waiting, or held by a run that died. */
const isUnclaimed = (now: number) =>
  or(
    eq(restockRequests.status, "waiting"),
    and(eq(restockRequests.status, "sending"), lt(restockRequests.claimedAt, new Date(now - claimTimeout)))
  )

const variantsQuery = `#graphql
  query RestockVariants($ids: [ID!]!) {
    shop {
      name
      email
      contactEmail
      currencyCode
      primaryDomain {
        url
      }
    }
    nodes(ids: $ids) {
      ... on ProductVariant {
        id
        title
        price
        sellableOnlineQuantity
        media(first: 1) {
          nodes {
            preview {
              image {
                url
              }
            }
          }
        }
        inventoryItem {
          tracked
        }
        product {
          id
          title
          status
          publishedAt
          onlineStoreUrl
          onlineStorePreviewUrl
          featuredMedia {
            preview {
              image {
                url
              }
            }
          }
        }
      }
    }
  }
`

type MediaImage = { preview: { image: { url: string } | null } | null } | null

export type ShopInfo = {
  name: string
  email: string
  contactEmail: string
  currencyCode: string
  primaryDomain: { url: string }
}

export type VariantInfo = {
  id: string
  title: string
  price: string
  sellableOnlineQuantity: number
  media: { nodes: MediaImage[] }
  inventoryItem: { tracked: boolean }
  product: {
    id: string
    title: string
    status: "ACTIVE" | "ARCHIVED" | "DRAFT"
    /** When the product went on the online store, or null while it isn't on it. */
    publishedAt: string | null
    /** Null while the product isn't on the online store, and also while the store has a password. */
    onlineStoreUrl: string | null
    /** The product's page on the store's own address, which a store with a password still has. */
    onlineStorePreviewUrl: string | null
    featuredMedia: MediaImage
  }
}

type VariantsData = { shop: ShopInfo; nodes: (Partial<VariantInfo> | null)[] }

const isVariantInfo = (node: Partial<VariantInfo> | null): node is VariantInfo => Boolean(node?.id && node.product)

/** The Admin API takes up to this many IDs in one `nodes` query. */
const nodesPerQuery = 100

/** The shop and each variant still on Shopify, a page of IDs at a time. */
export async function fetchVariants(env: Env, shop: string, ids: readonly string[]) {
  const admin = await shopAdmin(env, shop)
  if (!admin) {
    throw new NotConnectedError(`${shop} never connected`)
  }
  const page = (start: number) =>
    request<VariantsData>(admin, variantsQuery, { ids: ids.slice(start, start + nodesPerQuery) })
  const first = await page(0)
  const variants = first.nodes.filter(isVariantInfo)
  for (let start = nodesPerQuery; start < ids.length; start += nodesPerQuery) {
    variants.push(...(await page(start)).nodes.filter(isVariantInfo))
  }
  return { shop: first.shop, variants }
}

/** Units shoppers can buy online now: at the locations that fulfill online orders, or no limit when untracked. */
export const sellableStock = (variant: VariantInfo) =>
  variant.inventoryItem.tracked ? variant.sellableOnlineQuantity : Number.POSITIVE_INFINITY

/**
 * Whether shoppers can buy the variant on the online store now. A store with a password, such as every development
 * store, still sells to the shoppers who have it, and they're the ones who asked.
 */
export const isBuyableOnline = (variant: VariantInfo) =>
  variant.product.status === "ACTIVE" && variant.product.publishedAt !== null && sellableStock(variant) > 0

const imageUrl = (media: MediaImage | undefined) => media?.preview?.image?.url ?? null

/** The values an alert's template reads, which shared/emailKinds.ts lists. See docs/emails.md for each. */
export function alertValues(shop: ShopInfo, variant: VariantInfo, unsubscribeUrl: string) {
  const productUrl = variant.product.onlineStoreUrl ?? variant.product.onlineStorePreviewUrl ?? shop.primaryDomain.url
  const stock = sellableStock(variant)
  return {
    shop: { name: shop.name, url: shop.primaryDomain.url },
    product: { title: variant.product.title },
    variant: {
      title: variant.title,
      url: `${productUrl}?variant=${numericId(variant.id)}`,
      price: Math.round(Number(variant.price) * 100),
      inventory_quantity: Number.isFinite(stock) ? stock : null,
      image: imageUrl(variant.media.nodes[0]) ?? imageUrl(variant.product.featuredMedia)
    },
    unsubscribe_url: unsubscribeUrl
  }
}

/** Who a made-up alert goes to in the preview. */
const sampleAddress = "alex.rivera@example.com"

/**
 * The unsubscribe link in previews and tests: the storefront's unsubscribe page without a request, which says the link
 * doesn't work, so following it from a preview stops nobody's alerts.
 */
const previewUnsubscribeUrl = (shop: ShopInfo) => `${shop.primaryDomain.url}${proxyPath}/unsubscribe`

const emailContext = (shop: ShopInfo): EmailContext => ({
  currency: shop.currencyCode,
  shopName: shop.name,
  ownerEmail: shop.email
})

/** A variant as the preview's list names it: its product, and its title when the product has options. */
const variantLabel = (variant: VariantInfo) =>
  variant.title === "Default Title" ? variant.product.title : `${variant.product.title}, ${variant.title}`

/** The alert's made-up data, with the shop's own name, address and currency: a variant low on stock, and a product without options. */
function backInStockSamples(shop: ShopInfo) {
  const url = shop.primaryDomain.url
  const values = (title: string, quantity: number) => ({
    shop: { name: shop.name, url },
    product: { title: "Sample product" },
    variant: { title, url, price: 4500, inventory_quantity: quantity, image: null },
    unsubscribe_url: previewUnsubscribeUrl(shop)
  })
  return {
    sample: { values: values("Medium", 3), to: sampleAddress },
    "sample-no-options": { values: values("Default Title", 24), to: sampleAddress }
  } satisfies Record<(typeof emailKinds)["back-in-stock"]["samples"][number], EmailSource>
}

const requestSource = /^request:(\d+)$/
const variantSource = /^variant:(gid:\/\/shopify\/ProductVariant\/\d+)$/

/**
 * What the email editor previews the alert with: made-up samples, the variants shoppers asked about last, each with
 * its latest request's address, or any variant staff pick, as Shopify has them now.
 */
export const backInStockEmail: EmailKindData = {
  async samples(env, shop) {
    const found = await fetchVariants(env, shop, [])
    return { context: emailContext(found.shop), samples: backInStockSamples(found.shop) }
  },
  async recent(env, shop) {
    const latest = await database(env)
      .select({ id: max(restockRequests.id), variantId: restockRequests.variantId })
      .from(restockRequests)
      .where(eq(restockRequests.shop, shop))
      .groupBy(restockRequests.variantId)
      .orderBy(desc(max(restockRequests.id)))
      .limit(5)
    if (latest.length === 0) {
      return []
    }
    const { variants } = await fetchVariants(
      env,
      shop,
      latest.map(({ variantId }) => variantId)
    )
    const byId = new Map(variants.map((variant) => [variant.id, variant]))
    return latest.flatMap(({ id, variantId }) => {
      const variant = byId.get(variantId)
      return variant && id !== null ? [{ id: `request:${id}`, label: variantLabel(variant) }] : []
    })
  },
  async source(env, shop, id) {
    const requestId = Number(requestSource.exec(id)?.[1])
    const asked = Number.isSafeInteger(requestId)
      ? await database(env)
          .select({ email: restockRequests.email, variantId: restockRequests.variantId })
          .from(restockRequests)
          .where(and(eq(restockRequests.shop, shop), eq(restockRequests.id, requestId)))
          .get()
      : undefined
    const variantId = asked?.variantId ?? variantSource.exec(id)?.[1]
    if (!variantId) {
      return null
    }
    const found = await fetchVariants(env, shop, [variantId])
    const [variant] = found.variants
    return variant
      ? {
          context: emailContext(found.shop),
          source: {
            values: alertValues(found.shop, variant, previewUnsubscribeUrl(found.shop)),
            to: asked?.email ?? sampleAddress
          }
        }
      : null
  }
}

/** The app proxy's path on every storefront, from `[app_proxy]` in shopify.app.toml. */
export const proxyPath = "/apps/merchant-kit"

/** What a request's unsubscribe token signs, so its link can't be guessed from another's. */
const unsubscribeMessage = (id: number) => `unsubscribe:${id}`

/**
 * A request's unsubscribe link, on the shop's own storefront through the app proxy, so it carries no email address and
 * matches the domain the email comes from.
 */
export const unsubscribeUrl = async (env: Env, shopUrl: string, id: number) =>
  `${shopUrl}${proxyPath}/unsubscribe?request=${id}&token=${await signHex(env.SHOPIFY_CLIENT_SECRET, unsubscribeMessage(id))}`

/**
 * Stops every alert to the address behind a signed unsubscribe link, for the shop it came from. Gives false when the
 * link isn't one the app signed. A link used twice still works.
 */
export async function unsubscribe(env: Env, shop: string, id: number, token: string) {
  if (!Number.isSafeInteger(id) || !(await isSignedHex(env.SHOPIFY_CLIENT_SECRET, unsubscribeMessage(id), token))) {
    return false
  }
  const db = database(env)
  const found = await db
    .select({ email: restockRequests.email })
    .from(restockRequests)
    .where(and(eq(restockRequests.shop, shop), eq(restockRequests.id, id)))
    .get()
  if (found) {
    await forgetCustomer(env, shop, found.email)
  }
  return true
}

/** Drops every request from an address at a shop: after unsubscribing, and for Shopify's customer redaction. */
export async function forgetCustomer(env: Env, shop: string, email: string) {
  await database(env)
    .delete(restockRequests)
    .where(and(eq(restockRequests.shop, shop), eq(restockRequests.email, email.trim().toLowerCase())))
}

/** Drops all of a shop's requests and settings, for Shopify's shop redaction. */
export async function forgetShopRestock(env: Env, shop: string) {
  const db = database(env)
  await db.delete(restockRequests).where(eq(restockRequests.shop, shop))
  await db.delete(restockSettings).where(eq(restockSettings.shop, shop))
}

const sha256Hex = async (text: string) =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)))]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("")

/** What a run did. A run that couldn't send at all says why. */
export type SendResult = {
  sent: number
  failed: number
  held?: "disabled" | "no-domain" | "unverified" | "not-connected"
}

type Claimed = typeof restockRequests.$inferSelect

/**
 * Takes the oldest unclaimed requests for a variant for this run, up to a limit, in one statement, so two runs can
 * never take the same request.
 */
async function claim(env: Env, shop: string, variantId: string, limit: number | null, run: string, now: number) {
  const db = database(env)
  const oldest = db
    .select({ id: restockRequests.id })
    .from(restockRequests)
    .where(and(eq(restockRequests.shop, shop), eq(restockRequests.variantId, variantId), isUnclaimed(now)))
    .orderBy(asc(restockRequests.requestedAt), asc(restockRequests.id))
    .limit(limit ?? -1)
  return db
    .update(restockRequests)
    .set({ status: "sending", claim: run, claimedAt: new Date(now) })
    .where(inArray(restockRequests.id, oldest))
    .returning()
}

type Outcome = { sent: true } | { error: unknown }

/**
 * Whether Resend refused a message for good, such as a malformed address. Anything else, such as an outage, a rate
 * limit or a domain that lost its verification, can work later.
 */
const isRefused = (error: unknown) => error instanceof ResendError && (error.status === 400 || error.status === 422)

/** Marks a batch sent, or failed with Resend's reason. A batch that can work later goes back in line. */
async function settle(env: Env, run: string, batch: Claimed[], outcome: Outcome, now: number) {
  const ids = batch.map(({ id }) => id)
  const isRun = and(eq(restockRequests.claim, run), inArray(restockRequests.id, ids))
  const released = { claim: null, claimedAt: null }
  if ("sent" in outcome) {
    await database(env)
      .update(restockRequests)
      .set({ status: "sent", sentAt: new Date(now), failure: null, ...released })
      .where(isRun)
    return
  }
  const { error } = outcome
  const failure = error instanceof Error ? error.message : String(error)
  await database(env)
    .update(restockRequests)
    .set({ status: isRefused(error) ? "failed" : "waiting", failure, ...released })
    .where(isRun)
}

/** How many requests a variant's round may take, or null for all of them; zero holds the round. */
async function roundSize(
  env: Env,
  shop: string,
  variant: VariantInfo,
  settings: RestockSettings,
  manual: boolean,
  now: number
) {
  if (manual) {
    return null
  }
  const stock = sellableStock(variant)
  if (stock < settings.minimumStock) {
    return 0
  }
  if (settings.alertsPerUnit === null || !Number.isFinite(stock)) {
    return null
  }
  const last = await database(env)
    .select({ sentAt: max(restockRequests.sentAt) })
    .from(restockRequests)
    .where(and(eq(restockRequests.shop, shop), eq(restockRequests.variantId, variant.id)))
    .get()
  if (last?.sentAt && now - last.sentAt.getTime() < settings.hoursBetweenRounds * 60 * 60 * 1000) {
    return 0
  }
  return Math.max(1, Math.floor(stock * settings.alertsPerUnit))
}

/**
 * Emails the shoppers waiting for each variant shoppers can buy online now, oldest requests first, a round at a time
 * when the shop sends per unit. `manual` is staff pressing Send now: it sends to everyone waiting for the variants
 * named, as long as they can be bought, whatever the shop's minimum and rounds.
 */
export async function sendRestockAlerts(
  env: Env,
  shop: string,
  options: { inventoryItemIds?: string[]; variantIds?: string[]; manual?: boolean } = {},
  now = Date.now()
): Promise<SendResult> {
  const settings = await shopRestockSettings(env, shop)
  if (!settings.enabled && !options.manual) {
    return { sent: 0, failed: 0, held: "disabled" }
  }
  const sender = await shopSender(env, shop)
  if (!sender) {
    return { sent: 0, failed: 0, held: "no-domain" }
  }
  if (!sender.verified) {
    return { sent: 0, failed: 0, held: "unverified" }
  }
  const filters: (SQL | undefined)[] = [eq(restockRequests.shop, shop), isUnclaimed(now)]
  if (options.inventoryItemIds) {
    filters.push(inArray(restockRequests.inventoryItemId, options.inventoryItemIds))
  }
  if (options.variantIds) {
    filters.push(inArray(restockRequests.variantId, options.variantIds))
  }
  const waiting = await database(env)
    .selectDistinct({ variantId: restockRequests.variantId })
    .from(restockRequests)
    .where(and(...filters))
  if (waiting.length === 0) {
    return { sent: 0, failed: 0 }
  }
  let found: Awaited<ReturnType<typeof fetchVariants>>
  try {
    found = await fetchVariants(
      env,
      shop,
      waiting.map(({ variantId }) => variantId)
    )
  } catch (error) {
    if (error instanceof NotConnectedError) {
      return { sent: 0, failed: 0, held: "not-connected" }
    }
    throw error
  }
  const { template } = await shopTemplate(env, shop, "back-in-stock")
  const from = fromHeader(sender, found.shop.name)
  const run = crypto.randomUUID()
  const result: SendResult = { sent: 0, failed: 0 }
  for (const variant of found.variants.filter(isBuyableOnline)) {
    const limit = await roundSize(env, shop, variant, settings, options.manual ?? false, now)
    if (limit === 0) {
      continue
    }
    const claimed = await claim(env, shop, variant.id, limit, run, now)
    const deliver = async (batch: Claimed[]): Promise<void> => {
      const outcome: Outcome = await sendAlerts(env, found.shop, variant, template, from, batch).then(
        () => ({ sent: true }),
        (error: unknown) => ({ error })
      )
      if ("error" in outcome && isRefused(outcome.error) && batch.length > 1) {
        // Resend refuses a whole batch for one bad message, so each goes alone to find which.
        for (const one of batch) {
          await deliver([one])
        }
        return
      }
      await settle(env, run, batch, outcome, now)
      if ("sent" in outcome) {
        result.sent += batch.length
      } else {
        result.failed += batch.length
      }
    }
    for (let start = 0; start < claimed.length; start += batchSize) {
      await deliver(claimed.slice(start, start + batchSize))
    }
  }
  return result
}

/** Renders and sends one batch of alerts for a variant, in one Resend request. */
async function sendAlerts(
  env: Env,
  shop: ShopInfo,
  variant: VariantInfo,
  template: { subject: string; html: string },
  from: string,
  batch: Claimed[]
) {
  const emails: OutgoingEmail[] = []
  for (const { id, email } of batch) {
    const link = await unsubscribeUrl(env, shop.primaryDomain.url, id)
    const rendered = await renderTemplate(template, alertValues(shop, variant, link), shop.currencyCode)
    emails.push({
      from,
      to: email,
      replyTo: shop.contactEmail || shop.email,
      subject: rendered.subject,
      html: rendered.html,
      headers: { "List-Unsubscribe": `<${link}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" }
    })
  }
  // The same requests sent again, after a run died before marking them, send nothing new.
  const key = `restock-${await sha256Hex(batch.map(({ id }) => id).join(","))}`
  await sendBatch(env, emails, key)
}

/** Sends what's due at every shop with shoppers waiting, so a missed webhook never strands a request. */
export async function sweepRestock(env: Env, now = Date.now()) {
  const shops = await database(env)
    .selectDistinct({ shop: restockRequests.shop })
    .from(restockRequests)
    .where(isUnclaimed(now))
  for (const { shop } of shops) {
    await sendRestockAlerts(env, shop, {}, now).catch((error: unknown) =>
      console.error(`The back-in-stock sweep for ${shop} failed`, error)
    )
  }
}

/** Whether anyone at the shop waits for an inventory item, so a stock change needs a run. */
export async function hasWaitingFor(env: Env, shop: string, inventoryItemId: string) {
  const found = await database(env)
    .select({ id: restockRequests.id })
    .from(restockRequests)
    .where(
      and(
        eq(restockRequests.shop, shop),
        eq(restockRequests.inventoryItemId, inventoryItemId),
        eq(restockRequests.status, "waiting")
      )
    )
    .limit(1)
    .get()
  return found !== undefined
}

/** How many of the shop's requests are in each state, and the variants with the most shoppers waiting. */
export async function restockSummary(env: Env, shop: string) {
  const db = database(env)
  const byStatus = await db
    .select({ status: restockRequests.status, total: count() })
    .from(restockRequests)
    .where(eq(restockRequests.shop, shop))
    .groupBy(restockRequests.status)
  const counts = { waiting: 0, sending: 0, sent: 0, failed: 0 } satisfies Record<
    (typeof requestStatuses)[number],
    number
  >
  for (const { status, total } of byStatus) {
    counts[status] = total
  }
  const waiting = count()
  const variants = await db
    .select({
      productId: restockRequests.productId,
      variantId: restockRequests.variantId,
      waiting,
      since: min(restockRequests.requestedAt)
    })
    .from(restockRequests)
    .where(and(eq(restockRequests.shop, shop), eq(restockRequests.status, "waiting")))
    .groupBy(restockRequests.productId, restockRequests.variantId)
    .orderBy(desc(waiting))
    .limit(50)
  return { counts, variants }
}

const requestColumns = {
  id: restockRequests.id,
  productId: restockRequests.productId,
  variantId: restockRequests.variantId,
  email: restockRequests.email,
  status: restockRequests.status,
  requestedAt: restockRequests.requestedAt,
  sentAt: restockRequests.sentAt,
  failure: restockRequests.failure
}

/** Requests shown a page at a time on the Back in stock page. */
export const requestsPerPage = 50

/** A page of the shop's requests, newest first, optionally in one state or from addresses starting with `email`. */
export async function restockRequestPage(
  env: Env,
  shop: string,
  options: { status?: string; email?: string; before?: number }
) {
  const filters: (SQL | undefined)[] = [eq(restockRequests.shop, shop)]
  const status = requestStatuses.find((known) => known === options.status)
  if (status) {
    filters.push(eq(restockRequests.status, status))
  }
  const email = options.email?.trim().toLowerCase()
  if (email) {
    // Addresses starting with what staff typed, with LIKE's own wildcards taken as plain characters.
    const prefix = `${email.replace(/[\\%_]/g, (character) => `\\${character}`)}%`
    filters.push(sql`${restockRequests.email} like ${prefix} escape '\\'`)
  }
  if (options.before) {
    filters.push(lt(restockRequests.id, options.before))
  }
  const rows = await database(env)
    .select(requestColumns)
    .from(restockRequests)
    .where(and(...filters))
    .orderBy(desc(restockRequests.id))
    .limit(requestsPerPage + 1)
  return { requests: rows.slice(0, requestsPerPage), more: rows.length > requestsPerPage }
}

export async function deleteRestockRequest(env: Env, shop: string, id: number) {
  await database(env)
    .delete(restockRequests)
    .where(and(eq(restockRequests.shop, shop), eq(restockRequests.id, id)))
}

/** A CSV field, quoted when it holds a comma, quote or line break, and kept from running as a spreadsheet formula. */
const csvField = (value: string) => {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

/** Every request at the shop as CSV, with each product's and variant's title as Shopify has them now. */
export async function restockCsv(env: Env, shop: string) {
  const rows = await database(env)
    .select(requestColumns)
    .from(restockRequests)
    .where(eq(restockRequests.shop, shop))
    .orderBy(asc(restockRequests.id))
  const ids = [...new Set(rows.map(({ variantId }) => variantId))]
  const titles = new Map<string, { product: string; variant: string }>()
  if (ids.length > 0) {
    const { variants } = await fetchVariants(env, shop, ids)
    for (const variant of variants) {
      titles.set(variant.id, { product: variant.product.title, variant: variant.title })
    }
  }
  const header = ["email", "product", "variant", "variant_id", "status", "requested_at", "sent_at", "failure"]
  const lines = rows.map((row) =>
    [
      row.email,
      titles.get(row.variantId)?.product ?? "",
      titles.get(row.variantId)?.variant ?? "",
      numericId(row.variantId),
      row.status,
      row.requestedAt.toISOString(),
      row.sentAt?.toISOString() ?? "",
      row.failure ?? ""
    ]
      .map(csvField)
      .join(",")
  )
  return `${[header.join(","), ...lines].join("\r\n")}\r\n`
}
