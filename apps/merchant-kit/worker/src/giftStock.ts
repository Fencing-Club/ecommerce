// Rewards custom gifts' stock: the counts staff set on the Rewards page, one taken by each order whose shopper chose
// the gift and put back when the order is cancelled. When a gift runs out or comes back, the Worker writes checkout's
// settings and the storefront copy again, so shoppers can't choose a gift that's gone. See docs/rewards.md.
import { and, eq, gt, inArray, sql } from "drizzle-orm"
import { type AdminQuery, request } from "../../shared/adminApi"
import {
  chosenCustomGifts,
  type GiftStock,
  maxGiftStock,
  type OrderAttribute,
  parseRewardsSettings
} from "../../shared/rewards"
import { fetchRewards, syncGiftsCheckout, syncStorefrontRewards } from "../../shared/rewardsAdmin"
import { database } from "./db"
import { customGiftStock, customGiftTakes } from "./db/schema"
import { settingsAtOrder, claimedChoices } from "./rewardHistory"
import type { Env } from "./shopify"

/** A shop's tracked custom gifts and how many of each are left. */
export async function readGiftStock(env: Env, shop: string): Promise<GiftStock> {
  const rows = await database(env)
    .select({ giftId: customGiftStock.giftId, inStock: customGiftStock.inStock })
    .from(customGiftStock)
    .where(eq(customGiftStock.shop, shop))
  return new Map(rows.map(({ giftId, inStock }) => [giftId, inStock]))
}

/** An order that lost a race for the last unit must not get an unreserved item in the order edit. */
export async function unavailableForOrder(env: Env, shop: string, orderId: string) {
  const rows = await database(env)
    .select({ id: customGiftStock.giftId })
    .from(customGiftStock)
    .leftJoin(
      customGiftTakes,
      and(
        eq(customGiftTakes.shop, customGiftStock.shop),
        eq(customGiftTakes.giftId, customGiftStock.giftId),
        eq(customGiftTakes.orderId, orderId)
      )
    )
    .where(and(eq(customGiftStock.shop, shop), sql`${customGiftTakes.giftId} IS NULL`))
  return new Set(rows.map((row) => row.id))
}

/** A stock change from the Rewards page: each gift's count, or null to stop tracking it. */
export type StockChanges = Record<string, number | null>

const isCount = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= maxGiftStock

/** The changes a request's body holds, or null when any is invalid. */
export function parseStockChanges(value: unknown): StockChanges | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null
  }
  const entries = Object.entries(value)
  return entries.length <= 250 &&
    entries.every(
      ([giftId, count]) =>
        /^[a-zA-Z0-9_-]{1,80}$/.test(giftId) &&
        !Object.hasOwn(Object.prototype, giftId) &&
        (count === null || isCount(count))
    )
    ? Object.fromEntries(entries)
    : null
}

/**
 * One D1 transaction compares all original counts before changing any. A null count is temporarily zero
 * in the upsert and removed by the second statement only if the whole first statement matched.
 * JSON parameters keep even a full page of changes under D1's bind limit.
 */
export async function replaceGiftStock(env: Env, shop: string, changes: StockChanges, expected: StockChanges) {
  const keys = Object.keys(changes)
  if (
    keys.length === 0 ||
    keys.length !== Object.keys(expected).length ||
    keys.some((key) => !Object.hasOwn(expected, key))
  ) {
    return false
  }
  const input = JSON.stringify(changes)
  const write = env.DATA.prepare(`
    INSERT INTO custom_gift_stock (shop, gift_id, in_stock)
    SELECT ?, patch.key, coalesce(patch.value, 0)
    FROM json_each(?) AS patch
    WHERE NOT EXISTS (
      SELECT 1 FROM json_each(?) AS before
      LEFT JOIN custom_gift_stock AS saved ON saved.shop = ? AND saved.gift_id = before.key
      WHERE saved.in_stock IS NOT before.value
    )
    ON CONFLICT(shop, gift_id) DO UPDATE SET in_stock = excluded.in_stock
    RETURNING gift_id
  `).bind(shop, input, JSON.stringify(expected), shop)
  const clear = env.DATA.prepare(`
    DELETE FROM custom_gift_stock WHERE shop = ? AND changes() = ?
    AND gift_id IN (SELECT key FROM json_each(?) WHERE value IS NULL)
  `).bind(shop, keys.length, input)
  const [answer] = await env.DATA.batch([write, clear])
  return (
    typeof answer === "object" &&
    answer !== null &&
    "results" in answer &&
    Array.isArray(answer.results) &&
    answer.results.length === keys.length
  )
}

/**
 * Sets the counts staff entered. A gift no longer tracked loses its row, and with it the orders that took from it, so
 * a later cancellation puts nothing back.
 */
export async function setGiftStock(env: Env, shop: string, changes: StockChanges) {
  const db = database(env)
  const statements = Object.entries(changes).map(([giftId, count]) =>
    count === null
      ? db.delete(customGiftStock).where(and(eq(customGiftStock.shop, shop), eq(customGiftStock.giftId, giftId)))
      : db
          .insert(customGiftStock)
          .values({ shop, giftId, inStock: count })
          .onConflictDoUpdate({ target: [customGiftStock.shop, customGiftStock.giftId], set: { inStock: count } })
  )
  const [first, ...rest] = statements
  if (first) {
    await db.batch([first, ...rest])
  }
}

const orderAttributesQuery = `#graphql
  query RewardsGiftStockOrder($id: ID!) {
    shop {
      currencyCode
      rewardsSettings: metafield(namespace: "$app", key: "rewards-settings") {
        updatedAt
        jsonValue
      }
    }
    order(id: $id) {
      createdAt
      cancelledAt
      customAttributes {
        key
        value
      }
    }
  }
`

type OrderAttributesData = {
  shop: { currencyCode: string; rewardsSettings: { updatedAt: string; jsonValue: unknown } | null }
  order: { createdAt: string; cancelledAt: string | null; customAttributes: OrderAttribute[] } | null
}

/**
 * Takes one of each tracked custom gift a new order's shopper chose, whether or not the gift is added to the order as
 * an item. An order takes a gift once, however often its event comes. A shop that tracks no stock reads nothing. Gives
 * the gifts that ran out.
 */
export async function takeGiftStock(env: Env, shop: string, query: AdminQuery, orderId: string) {
  const db = database(env)
  const tracked = await db
    .select({ giftId: customGiftStock.giftId })
    .from(customGiftStock)
    .where(eq(customGiftStock.shop, shop))
    .limit(1)
  if (tracked.length === 0) {
    return []
  }
  const { shop: store, order } = await request<OrderAttributesData>(query, orderAttributesQuery, { id: orderId })
  if (!order || order.cancelledAt || !settingsAtOrder(store.rewardsSettings, order.createdAt)) {
    return []
  }
  const settings = parseRewardsSettings(store.rewardsSettings?.jsonValue)
  const claims = claimedChoices(order.customAttributes)
  const chosen = chosenCustomGifts(settings.gifts, store.currencyCode, claims)
  if (!settings.gifts.on || chosen.length !== claims.length || chosen.some((gift) => !gift.on)) {
    return []
  }
  const statements = chosen.flatMap((gift) => {
    const stockRow = and(eq(customGiftStock.shop, shop), eq(customGiftStock.giftId, gift.id))
    return [
      // Records the take while the gift has stock, unless this order already took it.
      db
        .insert(customGiftTakes)
        .select(
          db
            .select({
              shop: customGiftStock.shop,
              orderId: sql`${orderId}`.as("order_id"),
              giftId: customGiftStock.giftId
            })
            .from(customGiftStock)
            .where(and(stockRow, gt(customGiftStock.inStock, 0)))
        )
        .onConflictDoNothing(),
      // Takes one only when the statement before it recorded a take: SQLite's changes() counts its rows.
      db
        .update(customGiftStock)
        .set({ inStock: sql`${customGiftStock.inStock} - 1` })
        .where(and(stockRow, gt(customGiftStock.inStock, 0), sql`changes() = 1`))
    ]
  })
  const [first, ...rest] = statements
  if (!first) {
    return []
  }
  await db.batch([first, ...rest])
  const emptied = await db
    .select({ giftId: customGiftStock.giftId })
    .from(customGiftStock)
    .innerJoin(
      customGiftTakes,
      and(eq(customGiftTakes.shop, customGiftStock.shop), eq(customGiftTakes.giftId, customGiftStock.giftId))
    )
    .where(and(eq(customGiftStock.shop, shop), eq(customGiftTakes.orderId, orderId), eq(customGiftStock.inStock, 0)))
  return emptied.map(({ giftId }) => giftId)
}

/** Puts back what a cancelled order took, once. Gives the gifts that came back from 0. */
export async function returnGiftStock(env: Env, shop: string, orderId: string) {
  const db = database(env)
  const taken = db
    .select({ giftId: customGiftTakes.giftId })
    .from(customGiftTakes)
    .where(and(eq(customGiftTakes.shop, shop), eq(customGiftTakes.orderId, orderId)))
  const [returned] = await db.batch([
    db
      .update(customGiftStock)
      .set({ inStock: sql`${customGiftStock.inStock} + 1` })
      .where(and(eq(customGiftStock.shop, shop), inArray(customGiftStock.giftId, taken)))
      .returning({ giftId: customGiftStock.giftId, inStock: customGiftStock.inStock }),
    db.delete(customGiftTakes).where(and(eq(customGiftTakes.shop, shop), eq(customGiftTakes.orderId, orderId)))
  ])
  return returned.filter((row) => row.inStock === 1).map((row) => row.giftId)
}

/**
 * Writes checkout's settings and the storefront copy again after a gift ran out or came back, so checkout stops it
 * and the storefront shows it as unavailable, or offers it again.
 */
export async function giftStockChanged(env: Env, shop: string, query: AdminQuery) {
  const state = await fetchRewards(query, () => readGiftStock(env, shop))
  await syncGiftsCheckout(query, state)
  await syncStorefrontRewards(query, state)
}

/** Drops the takes of orders Shopify erases with a customer's data. Their stock stays as it is. */
export async function forgetGiftTakes(env: Env, shop: string, orderIds: readonly string[]) {
  const db = database(env)
  const [first, ...rest] = orderIds.map((orderId) =>
    db.delete(customGiftTakes).where(and(eq(customGiftTakes.shop, shop), eq(customGiftTakes.orderId, orderId)))
  )
  if (first) {
    await db.batch([first, ...rest])
  }
}

/** Drops all of a shop's stock, for Shopify's shop redaction. */
export async function forgetShopGiftStock(env: Env, shop: string) {
  await database(env).delete(customGiftStock).where(eq(customGiftStock.shop, shop))
}
