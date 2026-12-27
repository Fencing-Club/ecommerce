import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { localDate } from "../../shared/vacation"
import { shopifyEvent } from "../src/events"
import worker, { dailyCron, everyMinute, sweepCron } from "../src/index"
import { type QueueMessage, readQueue } from "../src/queue"
import { shopTasks, sweepShops } from "../src/schedule"
import type { Env } from "../src/shopify"
import { otherShop, shop, testEnv } from "./fakes"

const day = Date.parse("2027-03-14T07:30:00Z")
const minute = 60_000

function delivery(id: number, topic = "orders/create", store = shop, payload: unknown = { id }): QueueMessage {
  return {
    body: JSON.stringify({
      id: "transport-" + id,
      detail: {
        metadata: { "X-Shopify-Shop-Domain": store, "X-Shopify-Topic": topic, "X-Shopify-Event-Id": String(id) },
        payload
      }
    }),
    handle: "receipt-" + id + "-" + store
  }
}

function transport(messages: QueueMessage[], size = 10) {
  const removed: string[] = []
  return {
    removed,
    async receive() {
      return messages.splice(0, size)
    },
    async remove(handle: string) {
      removed.push(handle)
    }
  }
}

beforeEach(() => {
  vi.spyOn(console, "error").mockReturnValue()
  vi.spyOn(console, "warn").mockReturnValue()
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe("Shopify event scheduling", () => {
  it("keeps deduplication, rebuilds and failed uninstall boundaries separate for each app on one shop", async () => {
    const message = (source: string, id: number, topic: string) => {
      const original = delivery(id, topic)
      return { handle: source + id, body: JSON.stringify({ ...JSON.parse(original.body), source }) }
    }
    const pending = transport([
      message("one", 1, "discounts/update"),
      message("two", 1, "discounts/update"),
      message("one", 2, "app/uninstalled"),
      message("two", 2, "app/uninstalled"),
      message("one", 3, "orders/create"),
      message("two", 3, "orders/create")
    ])
    const handled: string[] = []
    await readQueue(
      pending,
      async (body, domain) => {
        const info = shopifyEvent(body)
        if (domain !== shop || !info) {
          throw new Error("Missing shop")
        }
        if (info.source === "one" && info.topic === "app/uninstalled") {
          throw new Error("Retry later")
        }
        handled.push(String(info.source) + info.deliveryId)
      },
      new Set(["discounts/update"])
    )
    expect(handled.sort()).toEqual(["one1", "two1", "two2", "two3"])
    expect(pending.removed.sort()).toEqual(handled)
  })

  it("keeps later tracking and refund events behind a failed fulfillment but processes independent orders", async () => {
    const batch = [
      delivery(1, "fulfillments/update", shop, { id: 72, order_id: 44 }),
      delivery(2, "fulfillments/create", shop, { id: 72, order_id: 44 }),
      delivery(3, "refunds/create", shop, { order_id: 44 }),
      delivery(4, "fulfillments/create", shop, { id: 73, order_id: 45 }),
      delivery(5, "fulfillments/create", otherShop, { id: 74, order_id: 44 })
    ]
    const first = transport([...batch], 1)
    await readQueue(first, async (body) => {
      if (shopifyEvent(body)?.deliveryId === "1") {
        throw new Error("Interrupted sync")
      }
    })
    expect(first.removed.sort()).toEqual([delivery(4).handle, delivery(5, "fulfillments/create", otherShop).handle])
    const retry = transport([...batch.slice(0, 3), delivery(1, "fulfillments/update", shop, { id: 72, order_id: 44 })])
    const calls: string[] = []
    await readQueue(retry, async (body) => {
      calls.push(shopifyEvent(body)?.deliveryId ?? "")
    })
    expect(retry.removed).toHaveLength(4)
    expect(calls).toEqual(["1", "2", "3"])
  })
  it("lets quiet shops through a busy shop's backlog with one active handler per shop", async () => {
    const shops = Array.from({ length: 10 }, (_, i) => "sample-" + i + ".myshopify.com")
    const burst = Array.from({ length: 260 }, (_, i) => delivery(i, "orders/create", i < 16 ? shop : shops[i % 10]))
    const queue = transport(burst)
    const busy = new Set<string>()
    let peak = 0
    let overlap = false
    const order: string[] = []
    const gate = Promise.withResolvers<void>()
    await readQueue(queue, async (body) => {
      const event = shopifyEvent(body)
      if (!event) {
        throw new Error("Expected a Shopify event")
      }
      if (busy.has(event.shop)) {
        overlap = true
      }
      busy.add(event.shop)
      peak = Math.max(peak, busy.size)
      if (event.shop === shop) {
        await gate.promise
      } else {
        await Promise.resolve()
        gate.resolve()
      }
      order.push(event.shop)
      busy.delete(event.shop)
    })
    expect(order[0]).not.toBe(shop)
    expect(peak).toBe(3)
    expect(overlap).toBe(false)
    expect(queue.removed).toHaveLength(260)
  })

  it("combines only adjacent rebuilds and honors intervening order, refund, cancellation and privacy work", async () => {
    const topics = [
      "discounts/update",
      "profiles/delete",
      "orders/create",
      "refunds/create",
      "orders/cancelled",
      "customers/redact",
      "discounts/update",
      "app/uninstalled",
      "shop/redact"
    ]
    const queue = transport(topics.map((topic, i) => delivery(i, topic)))
    const calls: string[] = []
    await readQueue(
      queue,
      async (body) => {
        calls.push(shopifyEvent(body)?.topic ?? "")
      },
      new Set(["discounts/update", "profiles/delete"])
    )
    expect(calls).toEqual([topics[0], ...topics.slice(2)])
    expect(queue.removed).toHaveLength(topics.length)
  })

  it("keeps a failed group for redelivery, still runs cancellation, and never logs provider content", async () => {
    const messages = [delivery(1, "discounts/update"), delivery(2, "profiles/delete"), delivery(3, "orders/cancelled")]
    const queue = transport(messages)
    const handle = vi.fn<(body: string) => Promise<void>>(async (body: string) => {
      if (shopifyEvent(body)?.topic === "discounts/update") {
        throw new Error("429: private@example.com")
      }
    })
    await readQueue(queue, handle, new Set(["discounts/update", "profiles/delete"]))
    expect(handle).toHaveBeenCalledTimes(2)
    expect(queue.removed).toEqual([delivery(3).handle])
    expect(console.error).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ failed: 2, acknowledged: 1 })
    )
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toMatch(/myshopify|private|receipt/)
  })

  it("deduplicates successful events by shop and topic even on a failed delete and a partial poll", async () => {
    vi.useFakeTimers({ now: day, toFake: ["Date"] })
    const repeat = { ...delivery(1), sentAt: day - 96000, deliveries: 3 }
    const queue = transport(
      [delivery(1), repeat, delivery(1, "orders/create", otherShop), delivery(1, "orders/cancelled")],
      1
    )
    vi.spyOn(queue, "remove").mockRejectedValueOnce(new Error("Network"))
    const handle = vi.fn<(body: string) => Promise<void>>(async () => {
      vi.setSystemTime(Date.now() + 20)
    })
    await readQueue(queue, handle)
    expect(handle).toHaveBeenCalledTimes(3)
    expect(queue.removed).toHaveLength(3)
    expect(console.error).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        oldestMs: expect.any(Number),
        slowestMs: 20,
        deleteFailures: 1,
        duplicates: 1,
        retries: 1,
        read: 4
      })
    )
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).toMatch(/"oldestMs":96\d{3}/)
  })

  it("does not count a failed delivery as complete or strand healthy work when receiving fails", async () => {
    const queue = transport([delivery(3, "discounts/update"), delivery(3, "discounts/update"), delivery(4)], 3)
    const receive = queue.receive
    queue.receive = vi
      .fn<typeof receive>(receive)
      .mockImplementationOnce(receive)
      .mockRejectedValueOnce(new Error("private"))
    const handle = vi
      .fn<() => Promise<void>>()
      .mockResolvedValue(undefined)
      .mockRejectedValueOnce(new Error("throttle"))
    await readQueue(queue, handle)
    expect(handle).toHaveBeenCalledTimes(3)
    expect(queue.removed).toHaveLength(2)
    expect(console.error).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ failed: 1, receiveFailures: 1, duplicates: 0 })
    )
  })

  it("keeps only dependent order operations for retry across polls and serves other orders and shops", async () => {
    const order = { admin_graphql_api_id: "gid://shopify/Order/44" }
    const batch = [
      delivery(1, "orders/create", shop, order),
      delivery(2, "orders/cancelled", shop, order),
      delivery(3, "orders/create", otherShop, order),
      delivery(4, "refunds/create", shop, { order_id: 44 }),
      delivery(5, "orders/create", shop, { id: 45 })
    ]
    const queue = transport([...batch], 1)
    const seen: string[] = []
    await readQueue(queue, async (body) => {
      const id = shopifyEvent(body)?.deliveryId ?? ""
      seen.push(id)
      if (id === "1") {
        throw new Error("Transient failure")
      }
    })
    expect(seen.sort()).toEqual(["1", "3", "5"])
    expect(queue.removed.sort()).toEqual([delivery(3, "orders/create", otherShop).handle, delivery(5).handle])
    expect(console.error).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ failed: 1, deferred: 2 }))
    const again = transport(batch.filter((message) => !queue.removed.includes(message.handle)))
    await readQueue(again, async (body) => {
      seen.push(shopifyEvent(body)?.deliveryId ?? "")
    })
    expect(seen.slice(-3)).toEqual(["1", "2", "4"])
    expect(again.removed).toHaveLength(3)
  })
  it.each(["app/uninstalled", "shop/redact", "customers/redact"])(
    "keeps operational work after failed %s but permits privacy cleanup",
    async (topic) => {
      const queue = transport([
        delivery(1, topic),
        delivery(2),
        delivery(3, "orders/create", otherShop),
        delivery(4, "customers/redact")
      ])
      const handled: string[] = []
      await readQueue(queue, async (body) => {
        const id = shopifyEvent(body)?.deliveryId ?? ""
        if (id === "1") {
          throw new Error("Cleanup failed")
        }
        handled.push(id)
      })
      expect(handled.sort()).toEqual(["3", "4"])
      expect(queue.removed).toHaveLength(2)
    }
  )
  it("uses the newest timestamp when an old install's update and a new rebuild arrive together", async () => {
    const dated = (id: number, iso: string) => {
      const next = delivery(id, "profiles/update")
      return { ...next, body: JSON.stringify({ ...JSON.parse(next.body), time: iso }) }
    }
    const first = dated(1, "2027-01-02T00:00:00Z")
    const latest = dated(2, "2027-01-04T00:00:00Z")
    const queue = transport([first, latest, dated(3, "2027-01-01T00:00:00Z")])
    const calls: string[] = []
    await readQueue(
      queue,
      async (body) => {
        calls.push(body)
      },
      new Set(["profiles/update"])
    )
    expect(calls).toEqual([latest.body])
    expect(queue.removed).toHaveLength(3)
  })
  it("leaves delayed messages unacknowledged at the visibility deadline", async () => {
    vi.useFakeTimers({ now: day, toFake: ["Date"] })
    const queue = transport(Array.from({ length: 80 }, (_, i) => delivery(i)))
    const handle = vi.fn<(body: string) => Promise<void>>(async () => {
      vi.setSystemTime(day + 46000)
    })
    const count = await readQueue(queue, handle)
    expect(count).toBeLessThanOrEqual(30)
    expect(handle).toHaveBeenCalledTimes(1)
    expect(queue.removed).toHaveLength(1)
    expect(console.error).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ deferred: count - 1 }))
  })
})

async function environment(count: number) {
  const env = await testEnv([])
  const keys = Array.from({ length: count }, (_, i) => ({ name: "shop:example-" + i + ".myshopify.com" }))
  const binding: Env = {
    ...env,
    TOKENS: {
      ...env.TOKENS,
      async list({ cursor, limit = 1000, prefix }) {
        if (prefix !== "shop:") {
          throw new Error("Unexpected prefix")
        }
        const first = Number(cursor ?? 0)
        const next = first + limit
        return { keys: keys.slice(first, next), cursor: String(next), list_complete: next >= keys.length }
      }
    }
  }
  return binding
}

describe("resumable scheduled passes", () => {
  it.each([
    [sweepCron, 7, "restock"],
    [dailyCron, 17, "daily"]
  ] as const)("leaves the first page to %s even if the minute tick arrives first", async (cron, minutes, pass) => {
    const env: Env = await testEnv([])
    const tick = Date.UTC(2027, 2, 14, 9, minutes)
    const pending: Promise<unknown>[] = []
    const context = { waitUntil: (task: Promise<unknown>) => pending.push(task) }
    worker.scheduled({ cron: everyMinute, scheduledTime: tick }, env, context)
    worker.scheduled({ cron, scheduledTime: tick }, env, context)
    await Promise.all(pending)
    expect(await env.TOKENS.get("schedule:" + pass, "json")).toMatchObject({ tick, started: tick, retry: [] })
  })
  it("prevents a sweep and an event from racing in one shop without holding other shops", async () => {
    const schedule = shopTasks()
    const gate = Promise.withResolvers<void>()
    const order: string[] = []
    const pending = schedule(shop, () => gate.promise)
    const event = schedule(shop, async () => {
      order.push("event")
    })
    await schedule(otherShop, async () => {
      order.push("other")
    })
    gate.reject(new Error("Sweep failed"))
    await expect(pending).rejects.toThrow("Sweep failed")
    await event
    expect(order).toEqual(["other", "event"])
  })
  it("serves 2400 shops across calendar boundaries without restarting every fifth minute", async () => {
    const env = await environment(2400)
    const seen = new Set<string>()
    const days = new Set<string>()
    const zones = [
      "America/Los_Angeles",
      "America/New_York",
      "Pacific/Auckland",
      "Asia/Kathmandu",
      "Europe/Berlin",
      "Pacific/Honolulu"
    ]
    let peak = 0,
      active = 0,
      attempts = 0
    for (let i = 0; i < 13; i++) {
      const tick = day + i * minute
      await sweepShops(env, "dates", tick, i % 5 === 0, async (store) => {
        active++
        peak = Math.max(peak, active)
        const zone = zones[attempts % zones.length] ?? "UTC"
        attempts++
        await Promise.resolve()
        days.add(localDate(new Date(tick), zone))
        seen.add(store)
        active--
      })
    }
    expect(seen.size).toBe(2400)
    expect(attempts).toBe(2400)
    expect(peak).toBe(3)
    expect(days).toEqual(new Set(["2027-03-13", "2027-03-14"]))
    expect(console.warn).toHaveBeenCalledWith(
      "Shop sweep behind schedule",
      expect.objectContaining({ more: false, ageMs: 12 * minute })
    )
  })
  it("resumes a daily pass on a later minute, suppresses overlapping ticks and prunes only on completion", async () => {
    const env = await environment(38)
    const gate = Promise.withResolvers<void>()
    const run = vi.fn<() => Promise<void>>(() => gate.promise)
    const finish = vi.fn<() => Promise<void>>().mockResolvedValue(undefined)
    const first = sweepShops(env, "daily", day, true, run, finish)
    await sweepShops(env, "daily", day, true, run, finish)
    gate.resolve()
    await first
    await sweepShops(env, "daily", day, true, run, finish)
    expect(run).toHaveBeenCalledTimes(16)
    expect(finish).not.toHaveBeenCalled()
    await sweepShops(env, "daily", day + minute, false, run, finish)
    await sweepShops(env, "daily", day + 2 * minute, false, run, finish)
    expect(run).toHaveBeenCalledTimes(38)
    expect(finish).toHaveBeenCalledTimes(1)
  })
  it("does not pin the cursor on a throttled provider and retries only the failed shop once", async () => {
    const env = await environment(6)
    const run = vi.fn<(body: string) => Promise<void>>(async (store: string) => {
      if (store.includes("example-1.")) {
        throw new Error("429 private")
      }
    })
    await sweepShops(env, "dates", day, true, run)
    expect(run).toHaveBeenCalledTimes(6)
    await sweepShops(env, "dates", day + minute, false, run)
    await sweepShops(env, "dates", day + 2 * minute, false, run)
    expect(run).toHaveBeenCalledTimes(7)
    expect(run).toHaveBeenLastCalledWith("example-1.myshopify.com")
    expect(JSON.stringify(vi.mocked(console.warn).mock.calls)).not.toMatch(/myshopify|private/)
  })
  it("stops pulling pages on a slow provider, resumes and handles a duplicate tick safely", async () => {
    const env = await environment(8)
    vi.useFakeTimers({ now: day, toFake: ["Date"] })
    const run = vi.fn<(body: string) => Promise<void>>(async () => {
      vi.setSystemTime(day + 26000)
    })
    await sweepShops(env, "dates", day, true, run)
    expect(run).toHaveBeenCalledTimes(3)
    await sweepShops(env, "dates", day + minute, false, run)
    await sweepShops(env, "dates", day + minute, false, run)
    expect(run).toHaveBeenCalledTimes(8)
  })
})
