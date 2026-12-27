import { appKey } from "./apps"
import { connectedShopPage, type Env, shopDomain } from "./shopify"

type Sweep = "dates" | "daily" | "signup" | "restock"
type Progress = { started: number; tick: number; cursor?: string; retry: string[] }
const minute = 60_000
const retryLimit = 12
const limits = {
  restock: { size: 2, pages: 4, interval: 60 * minute },
  signup: { size: 2, pages: 4, interval: 15 * minute },
  dates: { size: 3, pages: 64, interval: 5 * minute },
  daily: { size: 2, pages: 8, interval: 1440 * minute }
}

function progress(value: unknown): value is Progress {
  return (
    !!value &&
    typeof value === "object" &&
    "started" in value &&
    typeof value.started === "number" &&
    "tick" in value &&
    typeof value.tick === "number" &&
    (!("cursor" in value) || typeof value.cursor === "string") &&
    "retry" in value &&
    Array.isArray(value.retry) &&
    value.retry.length <= retryLimit &&
    value.retry.every((shop) => typeof shop === "string" && shopDomain.test(shop))
  )
}

/** Serialize a shop's queue and sweep effects within this invocation only. The
 * next task runs even when the previous one rejected. Unrelated shops do not wait. */
export function shopTasks() {
  const tails = new Map<string, Promise<void>>()
  return async (shop: string, work: () => Promise<void>) => {
    const previous = tails.get(shop)
    const next = previous ? previous.then(work, work) : work()
    tails.set(shop, next)
    try {
      await next
    } finally {
      if (tails.get(shop) === next) {
        tails.delete(shop)
      }
    }
  }
}

// Don't share promises or request-owned I/O across Workers contexts. This guard
// excludes concurrent runs in the isolate. KV is a checkpoint, not a lock.
const running = new Set<string>()
const busyShops = new Set<string>()

export async function runScheduled(name: string, job: () => Promise<void>) {
  if (running.has(name)) {
    console.warn("Scheduled task already running", { name })
    return
  }
  running.add(name)
  try {
    await job()
  } finally {
    running.delete(name)
  }
}

/** Continue an interrupted pass before starting a new one. Read only current
 * authorizations, and leave failed shops one bounded retry on a later tick.
 * A failed retry waits for the next regular pass instead of monopolizing it.
 */
export async function sweepShops(
  env: Env,
  name: Sweep,
  tick: number,
  due: boolean,
  run: (shop: string) => Promise<void>,
  finish?: () => Promise<void>
) {
  const key = appKey(env, "schedule:" + name)
  await runScheduled(appKey(env, name), async () => {
    const saved = await env.TOKENS.get(key, "json")
    const previous = progress(saved) ? saved : null
    if (previous && previous.tick >= tick) {
      return
    }
    const { size, pages, interval } = limits[name]
    const resume = !!previous?.cursor
    const retry = previous?.retry ?? []
    // A pass that exceeded its interval starts the next rotation promptly.
    const start = !resume && (due || (!!previous && tick - previous.started >= interval))
    if (!resume && !start && !retry.length) {
      return
    }
    const began = Date.now()
    const state: Progress = { started: start ? tick : (previous?.started ?? tick), tick, retry: [] }
    const stats = { name, attempted: 0, failed: 0, deferred: 0, retries: 0 }
    const serve = async (shop: string, second: boolean) => {
      const owner = appKey(env, shop)
      if (busyShops.has(owner)) {
        stats.deferred++
        if (state.retry.length < retryLimit) {
          state.retry.push(shop)
        }
        return
      }
      busyShops.add(owner)
      try {
        stats.attempted++
        if (second) {
          stats.retries++
        }
        await run(shop)
      } catch {
        stats.failed++
        if (!second && state.retry.length < retryLimit) {
          state.retry.push(shop)
        }
      } finally {
        busyShops.delete(owner)
      }
    }
    let cursor = previous?.cursor
    if (start || resume) {
      for (let page = 0; page < pages; page++) {
        const batch = await connectedShopPage(env, cursor, size)
        await Promise.all(batch.shops.map((shop) => serve(shop, false)))
        cursor = batch.next
        if (!cursor || Date.now() - began >= 25_000) {
          break
        }
      }
      if (!cursor) {
        await finish?.()
      }
    }
    state.cursor = cursor
    // An expired retry belongs to the new rotation. Never hold up new shops.
    if (!start) {
      for (let i = 0; i < retry.length; i += size) {
        await Promise.all(retry.slice(i, i + size).map((shop) => serve(shop, true)))
      }
    }
    await env.TOKENS.put(key, JSON.stringify(state), { expirationTtl: 2 * 86400 })
    const result = { ...stats, more: !!cursor, ageMs: tick - state.started, durationMs: Date.now() - began }
    if (stats.failed || stats.deferred) {
      console.warn("Shop sweep needs attention", result)
    } else if (result.ageMs >= interval || result.durationMs >= 25_000) {
      console.warn("Shop sweep behind schedule", result)
    }
  })
}
