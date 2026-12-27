// Back in stock: shoppers ask on a sold-out variant's product page, and the Worker emails them, from the shop's own
// domain, once the variant can be bought online again. Each shop sets how many units must be for sale and how fast
// the alerts go out. See docs/back-in-stock.md.
import { and, asc, count, desc, eq, gt, inArray, lt, max, or, sql } from "drizzle-orm"
import { numericId, request } from "../../shared/adminApi"
import type { emailKinds } from "../../shared/emailKinds"
import { type Inventory, inventoryLevels } from "../../shared/restockInventory"
import { defaultRestockSettings, marketStock, type RestockSettings } from "../../shared/restockSettings"
import { database } from "./db"
import { deliveries, restockChecks, rounds, restockRequests, restockSettings } from "./db/schema"
import { replyAddress } from "./emailIdentity"
import type { EmailContext, EmailKindData, EmailSource } from "./emails"
import { publishedMarkets, verifiedOrigin } from "./marketRoot"
import { ResendError, isRefused, type OutgoingEmail, sendBatch } from "./resend"
import { fetchVariants, type ShopInfo, type VariantInfo } from "./restockCatalog"
import {
  type Approval,
  type Round,
  failedSubmission,
  staleClaimMs,
  approvedRecipients,
  canContinue,
  canStart,
  groupProgress,
  pendingGroup,
  restartPolicy,
  roundCapacity,
  roundConditions,
  roundMarkets
} from "./restockRounds"
import { fromHeader, shopSender } from "./sender"
import { type Env, isSignedHex, NotConnectedError, requireShopAdmin, shopAdmin, signHex } from "./shopify"
import { renderTemplate, shopTemplate } from "./templates"

const settingsColumns = {
  review: restockSettings.review,
  markets: restockSettings.markets,
  minimums: restockSettings.minimums,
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

const variantQuery = `#graphql
  query RestockVariant($id: ID!, $locations:Boolean!) {
    productVariant(id: $id) {
      id
      sellableOnlineQuantity
      inventoryPolicy
      product {
        id
        status
        templateSuffix
        publishedAt
      }
      inventoryItem {
        id
        tracked
        inventoryLevels(first:20) @include(if:$locations){pageInfo{hasNextPage endCursor} nodes{location{id name fulfillsOnlineOrders} quantities(names:["available"]){quantity}}}
      }
    }
  }
`

type VariantIds = {
  productVariant: {
    id: string
    sellableOnlineQuantity: number
    inventoryPolicy: string
    product: { id: string; status: string; templateSuffix: string | null; publishedAt: string | null }
    inventoryItem: Inventory & { id: string }
  } | null
}

type Signup = {
  variantId?: unknown
  productId?: unknown
  email?: unknown
  country?: unknown
  host?: unknown
  root?: unknown
  locale?: unknown
  proxy?: unknown
}

export async function validateSignup(env: Env, shop: string, input: Signup) {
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
  const admin = await requireShopAdmin(env, shop)
  const settings = await shopRestockSettings(env, shop)
  const country = typeof input.country === "string" ? input.country : ""
  const location = settings.markets?.[country]
  const { productVariant: variant } = await request<VariantIds>(admin, variantQuery, { id, locations: !!location })
  const stock = variant
    ? marketStock(
        variant.sellableOnlineQuantity,
        location ? await inventoryLevels(admin, variant.inventoryItem) : [],
        location
      )
    : null
  if (
    !variant ||
    variant.id !== id ||
    (input.productId !== undefined && String(input.productId) !== numericId(variant.product.id)) ||
    variant.product.status !== "ACTIVE" ||
    !variant.product.publishedAt ||
    !variant.inventoryItem.tracked ||
    variant.inventoryPolicy !== "DENY" ||
    stock === null ||
    stock > 0
  ) {
    throw new RequestError("unknown-variant")
  }
  return { variant, email }
}

/** Preserve an existing waiting position. An alert that already ended can start again. */
export async function addRestockRequest(env: Env, shop: string, input: Signup, now = Date.now()) {
  const { variant, email } = await validateSignup(env, shop, input)
  const storefront = {
    host:
      typeof input.host === "string" && /^[a-z\d.-]{1,253}$/i.test(input.host) ? input.host.toLowerCase() : undefined,
    root:
      typeof input.root === "string" && /^\/[a-z]{2,3}(?:-[a-z0-9]{2,8}){0,2}\/?$/i.test(input.root)
        ? input.root.replace(/\/$/, "")
        : "",
    locale:
      typeof input.locale === "string" && /^[a-z]{2,3}(?:-[a-z0-9]{2,8}){0,2}$/i.test(input.locale)
        ? input.locale
        : "en",
    proxy:
      typeof input.proxy === "string" && /^\/(apps|a|tools|community)\/[\w-]+$/.test(input.proxy)
        ? input.proxy
        : proxyPath(env)
  }
  const again = {
    storefront,
    country: typeof input.country === "string" && /^[A-Z]{2}$/.test(input.country) ? input.country : "",
    reviewed: false,
    attemptedAt: null,
    source: null,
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

const imageUrl = (media: VariantInfo["product"]["featuredMedia"] | undefined) => media?.preview?.image?.url ?? null

/** The values an alert's template reads, which shared/emailKinds.ts lists. See docs/emails.md for each. */
export function alertValues(shop: ShopInfo, variant: VariantInfo, unsubscribeUrl: string) {
  const productUrl = new URL(
    variant.product.onlineStoreUrl ?? variant.product.onlineStorePreviewUrl ?? shop.primaryDomain.url
  )
  productUrl.searchParams.set("variant", numericId(variant.id))
  const stock = variant.inventoryItem.tracked ? variant.sellableOnlineQuantity : null
  return {
    shop: { name: shop.name, url: shop.primaryDomain.url },
    product: { title: variant.product.title },
    variant: {
      title: variant.title,
      url: productUrl.href,
      price: variant.price && Number.isFinite(Number(variant.price)) ? Number(variant.price) * 100 : null,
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
const previewUnsubscribeUrl = (env: Env, shop: ShopInfo) => `${shop.primaryDomain.url}${proxyPath(env)}/unsubscribe`

const emailContext = (shop: ShopInfo): EmailContext => ({
  currency: shop.currencyCode,
  shopName: shop.name,
  ownerEmail: shop.email,
  replyTo: shop.contactEmail?.trim() || undefined
})

/** A variant as the preview's list names it: its product, and its title when the product has options. */
const variantLabel = (variant: VariantInfo) =>
  variant.title === "Default Title" ? variant.product.title : `${variant.product.title}, ${variant.title}`

/** The alert's made-up data, with the shop's own name, address and currency: a variant low on stock, and a product without options. */
function backInStockSamples(env: Env, shop: ShopInfo) {
  const url = shop.primaryDomain.url
  const values = (title: string, quantity: number) => ({
    shop: { name: shop.name, url },
    product: { title: "Sample product" },
    variant: { title, url, price: 4500, inventory_quantity: quantity, image: null },
    unsubscribe_url: previewUnsubscribeUrl(env, shop)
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
    return { context: emailContext(found.shop), samples: backInStockSamples(env, found.shop) }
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
            values: alertValues(found.shop, variant, previewUnsubscribeUrl(env, found.shop)),
            to: asked?.email ?? sampleAddress
          }
        }
      : null
  }
}

/** The app proxy's path on every storefront, from `[app_proxy]` in shopify.app.toml. */
const proxyPath = (env: Env) => env.app?.proxyPath ?? "/apps/merchant-kit"

/** What a request's unsubscribe token signs, so its link can't be guessed from another's. */
const unsubscribeMessage = (id: number, shop?: string) =>
  shop ? JSON.stringify(["unsubscribe", shop, id]) : `unsubscribe:${id}`

/**
 * A request's unsubscribe link, on the shop's own storefront through the app proxy, so it carries no email address and
 * matches the domain the email comes from.
 */
export const unsubscribeUrl = async (env: Env, shopUrl: string, id: number, shop?: string, proxy = proxyPath(env)) =>
  `${shopUrl}${proxy}/unsubscribe?request=${id}&token=${await signHex(env.SHOPIFY_CLIENT_SECRET, unsubscribeMessage(id, shop))}`

/**
 * Stops every alert to the address behind a signed unsubscribe link, for the shop it came from. Gives false when the
 * link isn't one the app signed. A link used twice still works.
 */
export async function unsubscribe(env: Env, shop: string, id: number, token: string, confirm = true) {
  const signed =
    Number.isSafeInteger(id) &&
    id > 0 &&
    (await isSignedHex(env.SHOPIFY_CLIENT_SECRET, unsubscribeMessage(id, shop), token))
  if (
    !signed &&
    (!Number.isSafeInteger(id) ||
      id <= 0 ||
      !(await isSignedHex(env.SHOPIFY_CLIENT_SECRET, unsubscribeMessage(id), token)))
  ) {
    return false
  }
  const db = database(env)
  const found = await db
    .select({ email: restockRequests.email })
    .from(restockRequests)
    .where(and(eq(restockRequests.shop, shop), eq(restockRequests.id, id)))
    .get()
  if (!found && !signed) {
    return !!(await env.TOKENS.get(`unsubscribed:${shop}:${id}`, "json"))
  }
  if (found && confirm) {
    if (!signed) {
      await env.TOKENS.put(`unsubscribed:${shop}:${id}`, "1", { expirationTtl: 90 * 86400 })
    }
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
  await db.delete(restockChecks).where(eq(restockChecks.shop, shop))
  await db.delete(rounds).where(eq(rounds.shop, shop))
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
  held?: "uncertain" | "changed" | "unknown" | "disabled" | "not-connected"
}

type Claimed = typeof restockRequests.$inferSelect
const scope = (shop: string, variantId: string, market: string) =>
  and(eq(rounds.shop, shop), eq(rounds.variantId, variantId), eq(rounds.market, market))
const active = (run: string) => and(eq(rounds.run, run), eq(rounds.status, "sending"))

function submissionFailure(error: unknown) {
  if (isRefused(error)) {
    return "refused"
  }
  return error instanceof ResendError ? "retryable" : "unknown"
}

async function settle(
  env: Env,
  run: string,
  batch: Claimed[],
  outcome: { messages: { id: string }[] } | { error: unknown; status: "waiting" | "failed" },
  now: number
) {
  const db = database(env)
  const match = and(
    eq(restockRequests.shop, batch[0].shop),
    eq(restockRequests.claim, run),
    inArray(
      restockRequests.id,
      batch.map((row) => row.id)
    )
  )
  const released = { claim: null, claimedAt: null, reviewed: false }
  if ("messages" in outcome) {
    const messages = batch.map((row, i) => ({
      shop: row.shop,
      requestId: row.id,
      signup: row.requestedAt,
      submitted: new Date(now),
      message: outcome.messages[i].id
    }))
    for (let start = 0; start < messages.length; start += 12) {
      await db
        .insert(deliveries)
        .values(messages.slice(start, start + 12))
        .onConflictDoNothing()
    }
    await db
      .update(restockRequests)
      .set({ status: "sent", sentAt: new Date(now), failure: null, ...released })
      .where(match)
    return
  }
  const { error } = outcome
  const failure = error instanceof Error ? error.message : String(error)
  await db
    .update(restockRequests)
    .set({ status: outcome.status, failure, ...released })
    .where(match)
}

/** Acquire the market's round before claiming any recipients. A simultaneous approval cannot take the next group. */
async function startRound(
  env: Env,
  shop: string,
  variant: VariantInfo,
  settings: RestockSettings,
  market: string,
  approval: Approval | undefined,
  now: number
) {
  const db = database(env)
  const conditions = roundConditions(variant, settings, market)
  if (!canStart(conditions, approval)) {
    return
  }
  const rows = await db
    .select({ id: restockRequests.id })
    .from(restockRequests)
    .where(
      and(
        eq(restockRequests.shop, shop),
        eq(restockRequests.variantId, variant.id),
        eq(restockRequests.status, "waiting"),
        market ? eq(restockRequests.country, market) : undefined
      )
    )
    .orderBy(asc(restockRequests.requestedAt), asc(restockRequests.id))
    .limit(roundCapacity)
  const approved = approvedRecipients(rows, conditions, approval)
  if (!approved.length) {
    return
  }
  const when = new Date(now)
  const next: Round = {
    shop,
    variantId: variant.id,
    market,
    run: crypto.randomUUID(),
    status: "sending",
    approved,
    submitted: 0,
    started: when,
    updated: when,
    groups: [],
    stock: conditions.stock,
    rule: conditions.rule,
    manual: !!approval
  }
  const policy = restartPolicy(settings, now)
  const [row] = await db
    .insert(rounds)
    .values(next)
    .onConflictDoUpdate({
      target: [rounds.shop, rounds.variantId, rounds.market],
      set: next,
      setWhere: and(
        inArray(rounds.status, ["done", "paused"]),
        or(
          eq(rounds.submitted, 0),
          sql`${rounds.updated} <= ${policy.cutoff}`,
          // A sellout can end an automatic round early. Recheck the unsent queue on restock.
          policy.immediateAfterCompletionOrSellout ? or(eq(rounds.status, "done"), lt(rounds.stock, 1)) : undefined
        )
      )
    })
    .returning()
  return row
}

/** Only the approved IDs can be sent, even when customers unsubscribe between groups. */
async function submitGroup(
  env: Env,
  round: Round,
  details: ShopInfo,
  variant: VariantInfo,
  settings: RestockSettings,
  now: number
): Promise<SendResult> {
  const db = database(env)
  const { run, shop, market } = round
  const conditions = roundConditions(variant, settings, market)
  const { stock } = conditions
  const result: SendResult = { sent: 0, failed: 0 }
  const pause = async () => {
    await db
      .update(rounds)
      .set({ status: "paused", stock, updated: new Date(now) })
      .where(active(run))
    return { ...result, held: "changed" as const }
  }
  if (!canContinue(round, conditions)) {
    return pause()
  }
  const ids = pendingGroup(round)
  const sending = await Promise.all([shopTemplate(env, shop, "back-in-stock"), shopSender(env, shop)]).catch(() => null)
  if (!sending) {
    // No request has been claimed or submitted. Keep the approved group eligible for a fresh check.
    await db
      .update(rounds)
      .set({ status: "ready", updated: new Date(now) })
      .where(active(run))
    return { ...result, held: "unknown" }
  }
  const [{ template }, sender] = sending
  const claimed = await db
    .update(restockRequests)
    .set({ status: "sending", claim: run, claimedAt: new Date(now), attemptedAt: new Date(now) })
    .where(
      and(
        eq(restockRequests.shop, shop),
        eq(restockRequests.variantId, variant.id),
        eq(restockRequests.status, "waiting"),
        inArray(restockRequests.id, ids),
        market ? eq(restockRequests.country, market) : undefined,
        sql`exists (select 1 from ${rounds} where ${active(run)})`
      )
    )
    .returning()
  if (claimed.length !== ids.length) {
    await db
      .update(restockRequests)
      .set({ status: "waiting", claim: null, claimedAt: null })
      .where(and(eq(restockRequests.shop, shop), eq(restockRequests.claim, run)))
    return pause()
  }
  const from = fromHeader(env, sender, details.name)
  const deliver = async (batch: Claimed[]): Promise<void> => {
    const outcome = await sendAlerts(env, details, variant, template, from, batch, stock).then(
      (messages) => ({ messages }),
      (error: unknown) => ({ error })
    )
    if ("messages" in outcome) {
      await settle(env, run, batch, outcome, now)
      result.sent += batch.length
      return
    }
    const { error } = outcome
    const status = failedSubmission(submissionFailure(error), batch.length)
    if (status === "uncertain") {
      throw error
    }
    if (status === "split") {
      for (const row of batch) {
        await deliver([row])
      }
      return
    }
    await settle(env, run, batch, { error, status }, now)
    result.failed += batch.length
  }
  try {
    await deliver(claimed.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)))
  } catch {
    await db
      .update(rounds)
      .set({ status: "uncertain", updated: new Date(now) })
      .where(active(run))
    await reconcileRound(env, run, now)
    return { ...result, held: "uncertain" }
  }
  await db
    .update(rounds)
    .set(groupProgress(round, { kind: "settled", sent: result.sent, failed: result.failed, stock }, now))
    .where(active(run))
  return result
}

export async function sendRestockAlerts(
  env: Env,
  shop: string,
  options: { inventoryItemIds?: string[]; variantIds?: string[]; approval?: Approval } = {},
  now = Date.now()
): Promise<SendResult> {
  const settings = await shopRestockSettings(env, shop)
  const result: SendResult = { sent: 0, failed: 0 }
  if (!settings.enabled || (settings.review && !options.approval)) {
    return { ...result, held: "disabled" }
  }
  const waiting = await database(env)
    .selectDistinct({ variantId: restockRequests.variantId })
    .from(restockRequests)
    .where(
      and(
        eq(restockRequests.shop, shop),
        eq(restockRequests.status, "waiting"),
        options.inventoryItemIds ? inArray(restockRequests.inventoryItemId, options.inventoryItemIds) : undefined,
        options.variantIds ? inArray(restockRequests.variantId, options.variantIds) : undefined
      )
    )
  if (!waiting.length) {
    return { ...result, held: "changed" }
  }
  let found: Awaited<ReturnType<typeof fetchVariants>>
  try {
    found = await fetchVariants(
      env,
      shop,
      waiting.map((row) => row.variantId),
      Object.keys(settings.markets ?? {}).length > 0
    )
  } catch (error) {
    if (options.approval) {
      return { ...result, held: "unknown" }
    }
    if (error instanceof NotConnectedError) {
      return { ...result, held: "not-connected" }
    }
    throw error
  }
  const markets = roundMarkets(settings, options.approval)
  for (const variant of found.variants) {
    for (const market of markets) {
      const round = await startRound(env, shop, variant, settings, market, options.approval, now)
      if (!round) {
        continue
      }
      const group = await submitGroup(env, round, found.shop, variant, settings, now)
      if (group.held) {
        result.held = group.held
      }
      result.sent += group.sent
      result.failed += group.failed
    }
  }
  return options.approval && !result.held && !result.sent && !result.failed ? { ...result, held: "changed" } : result
}

export async function continueRounds(env: Env, now = Date.now()) {
  const db = database(env)
  await db
    .update(rounds)
    .set({ status: "uncertain" })
    .where(and(eq(rounds.status, "sending"), lt(rounds.updated, new Date(now - staleClaimMs))))
  const stale = await db
    .select({ run: rounds.run })
    .from(rounds)
    .where(eq(rounds.status, "uncertain"))
    .orderBy(asc(rounds.updated))
    .limit(10)
  for (const round of stale) {
    await reconcileRound(env, round.run, now)
    await db
      .update(rounds)
      .set({ updated: new Date(now) })
      .where(and(eq(rounds.status, "uncertain"), eq(rounds.run, round.run)))
  }
  const pending = await db
    .select()
    .from(rounds)
    .where(eq(rounds.status, "ready"))
    .orderBy(
      sql`row_number() over (partition by ${rounds.shop} order by ${rounds.updated}, ${rounds.run})`,
      asc(rounds.updated)
    )
    .limit(10)
  for (const round of pending) {
    const { shop, variantId, run } = round
    const [locked] = await db
      .update(rounds)
      .set({ status: "sending", updated: new Date(now) })
      .where(and(eq(rounds.run, run), eq(rounds.status, "ready"), eq(rounds.submitted, round.submitted)))
      .returning()
    if (!locked) {
      continue
    }
    try {
      const found = await fetchVariants(env, shop, [variantId], !!round.market)
      if (!found.variants.length) {
        await db.update(rounds).set({ status: "paused" }).where(active(run))
        continue
      }
      await submitGroup(env, round, found.shop, found.variants[0], await shopRestockSettings(env, shop), now)
    } catch (error) {
      console.error("Could not finish a restock group", error)
      await db.update(rounds).set({ status: "uncertain" }).where(active(run))
      await reconcileRound(env, run, now)
    }
  }
}

/** Signed receipts may be the only surviving evidence after a provider timeout. */
export async function reconcileRound(env: Env, run: string, now = Date.now()) {
  const db = database(env)
  const uncertain = and(eq(rounds.run, run), eq(rounds.status, "uncertain"))
  const round = await db.select().from(rounds).where(uncertain).get()
  if (!round) {
    return
  }
  await db
    .update(restockRequests)
    .set({ status: "sent", sentAt: sql`${restockRequests.attemptedAt}`, claim: null, claimedAt: null, failure: null })
    .where(
      and(
        eq(restockRequests.shop, round.shop),
        eq(restockRequests.claim, run),
        sql`exists (select 1 from ${deliveries} where ${deliveries.shop}=${restockRequests.shop} and ${deliveries.requestId}=${restockRequests.id} and ${deliveries.signup}=${restockRequests.requestedAt})`
      )
    )
  const pending = await db
    .select({ id: restockRequests.id })
    .from(restockRequests)
    .where(and(eq(restockRequests.shop, round.shop), eq(restockRequests.claim, run)))
    .get()
  if (pending) {
    return
  }
  const ids = pendingGroup(round)
  const [accepted] = await db
    .select({ n: count() })
    .from(restockRequests)
    .where(
      and(
        eq(restockRequests.shop, round.shop),
        inArray(restockRequests.id, ids),
        sql`${restockRequests.sentAt} >= ${round.started.getTime()}`
      )
    )
  await db
    .update(rounds)
    .set(groupProgress(round, { kind: "reconciled", sent: accepted.n }, now))
    .where(uncertain)
}

export async function pauseRound(env: Env, shop: string, variantId: string, market: string, run: string) {
  return database(env)
    .update(rounds)
    .set({ status: "paused" })
    .where(and(scope(shop, variantId, market), eq(rounds.run, run), eq(rounds.status, "ready")))
    .returning()
}

/** Renders and sends one batch of alerts for a variant, in one Resend request. */
async function sendAlerts(
  env: Env,
  shop: ShopInfo,
  variant: VariantInfo,
  template: { subject: string; html: string },
  from: string,
  batch: Claimed[],
  stock: number | null
) {
  const emails: OutgoingEmail[] = []
  const replyTo = await replyAddress(env, batch[0].shop, shop.contactEmail)
  const primary = new URL(shop.primaryDomain.url)
  // A posted hostname is only a hint. Match the exact language root Shopify publishes for this country.
  const alternate = batch.some((r) => r.country && r.storefront?.host && r.storefront.host !== primary.hostname)
  const marketAdmin = alternate ? await shopAdmin(env, batch[0].shop) : null
  const markets = marketAdmin ? await publishedMarkets(marketAdmin).catch(() => null) : null
  const prices = new Map<string, { amount: string; currencyCode: string } | null>()
  for (const { id, email, storefront, country, shop: domain } of batch) {
    const root = storefront?.root ?? ""
    const alternateOrigin = storefront ? verifiedOrigin(markets?.get(country), storefront) : null
    const origin = alternateOrigin ?? primary.origin
    const home = new URL(root || "/", origin).href.replace(/\/$/, "")
    const link = await unsubscribeUrl(env, home, id, domain, storefront?.proxy)
    const values = alertValues(shop, variant, link)
    values.variant.inventory_quantity = stock
    const product = new URL(values.variant.url)
    if (alternateOrigin) {
      product.protocol = "https:"
      product.host = new URL(origin).host
    }
    if (root && !product.pathname.startsWith(root + "/")) {
      product.pathname = root + product.pathname
    }
    if (country) {
      product.searchParams.set("country", country)
    }
    values.variant.url = product.href
    values.shop.url = home
    let currency = shop.currencyCode
    if (country) {
      if (!prices.has(country)) {
        const admin = await shopAdmin(env, domain)
        const quote =
          admin &&
          (await request<{
            productVariant: { contextualPricing: { price: { amount: string; currencyCode: string } } } | null
          }>(
            admin,
            "query RestockPrice($id:ID!,$country:CountryCode!){productVariant(id:$id){contextualPricing(context:{country:$country}){price{amount currencyCode}}}}",
            { id: variant.id, country }
          ).catch(() => null))
        prices.set(country, quote?.productVariant?.contextualPricing?.price ?? null)
      }
      const price = prices.get(country)
      values.variant.price = null
      if (price && /^[A-Z]{3}$/.test(price.currencyCode) && /^\d+(?:\.\d+)?$/.test(price.amount)) {
        values.variant.price = Number(price.amount) * 100
        currency = price.currencyCode
      }
    }
    const rendered = await renderTemplate(
      template,
      { ...values, locale: storefront?.locale ?? "en", country },
      currency
    )
    emails.push({
      from,
      to: email,
      replyTo,
      tags: [{ name: "restock", value: id + "_" + batch[0].claim }],
      subject: rendered.subject,
      html: rendered.html,
      headers: { "List-Unsubscribe": `<${link}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" }
    })
  }
  // The same requests sent again, after a run died before marking them, send nothing new. A shopper who asks again
  // after an alert is a new request, with a new time.
  const key = `restock-${await sha256Hex(batch.map(({ id, requestedAt }) => `${id}:${requestedAt.getTime()}`).join(","))}`
  return sendBatch(env, batch[0].shop, "restock", emails, key)
}

/** Rotate through variant IDs so sold-out products cannot block a later restock. */
export async function sweepRestock(env: Env, shop: string, now = Date.now()) {
  const key = "restock-cursor:" + shop
  const cursor = await env.TOKENS.get(key, "json")
  const rows = await database(env)
    .selectDistinct({ id: restockRequests.variantId })
    .from(restockRequests)
    .where(
      and(
        eq(restockRequests.shop, shop),
        eq(restockRequests.status, "waiting"),
        typeof cursor === "string" ? gt(restockRequests.variantId, cursor) : undefined
      )
    )
    .orderBy(asc(restockRequests.variantId))
    .limit(21)
  if (rows.length > 20) {
    await env.TOKENS.put(key, JSON.stringify(rows[19].id), { expirationTtl: 86400 })
  } else if (cursor) {
    await env.TOKENS.delete(key)
  }
  if (rows.length) {
    await sendRestockAlerts(env, shop, { variantIds: rows.slice(0, 20).map((r) => r.id) }, now)
  }
}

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
