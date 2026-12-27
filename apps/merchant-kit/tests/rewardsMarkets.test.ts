import { describe, it, expect, vi } from "vitest"
import type { AdminQuery } from "../shared/adminApi"
import { emptyRewardsSettings } from "../shared/rewards"
import {
  fetchRewards,
  savedRewardsOn,
  saveRewardsSettings,
  saveFreeShipping,
  syncFreeShippingDates,
  syncStorefrontRewards,
  reconcileShipping,
  type RewardsState
} from "../shared/rewardsAdmin"
import { shippingRecovery } from "../shared/rewardsJournal"
import { readMarkets, writeMarkets } from "../shared/rewardsMarkets"
import { ratesFingerprint, zoneKey } from "../shared/rewardsShipping"
import { FreeShippingChangedError } from "../shared/shippingModel"

const parent = "gid://shopify/Market/1",
  child = "gid://shopify/Market/2"
const complete = { hasNextPage: false, endCursor: null }
const next = { hasNextPage: true, endCursor: "more" }
const stock = async () => new Map<string, number>()
function fixture() {
  const settings = {
    ...emptyRewardsSettings,
    freeShipping: { ...emptyRewardsSettings.freeShipping, on: true, rateIds: ["old-profile"] }
  }
  const shop = {
    id: "shop",
    currencyCode: "USD",
    ianaTimezone: "UTC",
    enabledPresentmentCurrencies: ["USD"],
    settings: { compareDigest: "s0", jsonValue: settings },
    shippingSave: null as unknown,
    copy: { compareDigest: "c0", jsonValue: { freeShipping: { minimums: [{ countries: ["US"], minimum: 375 }] } } }
  }
  const state = {
    model: true as boolean | null,
    grants: ["read_markets", "write_markets"],
    amount: null as null | number,
    interrupt: false,
    version: "1",
    locations: 2,
    covered: ["first", "second"],
    partial: false,
    denied: false,
    deliveryFunction: "rename",
    duplicate: false,
    split: false,
    mutations: [] as unknown[],
    calls: [] as string[],
    shop
  }
  const answer = (data: unknown) => Response.json({ data }).json()
  function market(v: Record<string, unknown>) {
    const root = state.split ? v.id !== "gid://shopify/Market/3" : v.id === parent
    const id = state.duplicate || !v.options ? "one" : "two"
    const option = {
      id: state.split ? String(v.id) + id : id,
      currency: state.split ? "NZD" : "USD",
      name: "Economy",
      __typename: "DeliveryFlatRateOptionDefinition",
      isActive: true,
      freeDeliveryMinimumValue:
        id === "one" && state.amount !== null ? { amount: String(state.amount), currencyCode: "USD" } : null,
      flat: {
        pageInfo: complete,
        nodes: [
          {
            id: "group",
            conditions: {
              originLocationsCount: { count: state.locations, precision: "EXACT" },
              originLocations: {
                nodes: state.covered.map((id) => ({ id })),
                pageInfo: state.partial ? next : complete
              },
              collectionsCount: null
            }
          }
        ]
      }
    }
    const parents = root ? [] : [{ id: v.parents ? child : parent }]
    return {
      id: v.id,
      name: root ? "Main" : "Child",
      type: "REGION",
      status: "ACTIVE",
      conditions: { conditionTypes: ["REGION"] },
      parentMarkets: {
        nodes: parents,
        pageInfo: state.split && !root && !v.parents ? next : complete
      },
      delivery: {
        shipping: root
          ? { isEnabled: true, optionDefinitions: { nodes: [option], pageInfo: v.options ? complete : next } }
          : null
      }
    }
  }
  const query: AdminQuery = async (document, options) => {
    const name = /(?:query|mutation) (\w+)/.exec(document)?.[1] ?? ""
    const v = options?.variables ?? {}
    state.calls.push(name)
    const marketRelationshipsStatus = { version: state.version }
    switch (name) {
      case "StoreFactsOrigins":
        if (state.denied) {
          return { errors: [{ message: "Access denied" }] }
        }
        return answer({
          shopifyFunctions: { nodes: [{ id: "rename", handle: "vacation-delivery" }] },
          deliveryCustomizations: {
            pageInfo: complete,
            nodes: [{ functionId: state.deliveryFunction, enabled: true }]
          },
          locations: {
            nodes: ["first", "second", "offline"].map((id) => ({
              id,
              isActive: true,
              fulfillsOnlineOrders: id !== "offline",
              inventoryLevels: { nodes: [{ id }] }
            })),
            pageInfo: complete
          }
        })
      case "ShippingModel":
        return answer({ shop: { features: { marketDrivenShipping: state.model } } })
      case "RewardsMarketAccess":
        return answer({ currentAppInstallation: { accessScopes: state.grants.map((handle) => ({ handle })) } })
      case "RewardsShop":
        return answer({ shop, deliveryCustomizations: { nodes: [] }, validations: { nodes: [] } })
      case "RewardsDiscount":
        return answer({ discountNodes: { nodes: [], pageInfo: complete } })
      case "RewardsMarkets": {
        const ids = state.split ? [1, 2, 3, 4].map((i) => "gid://shopify/Market/" + i) : [v.after ? child : parent]
        return answer({
          marketRelationshipsStatus,
          markets: { nodes: ids.map((id) => market({ id })), pageInfo: state.split || v.after ? complete : next }
        })
      }
      case "RewardsMarketOwners": {
        if (!Array.isArray(v.ids)) {
          throw new Error("Missing market IDs")
        }
        return answer({ marketRelationshipsStatus, nodes: v.ids.map((id) => market({ id })) })
      }
      case "RewardsMarket":
        return answer({ marketRelationshipsStatus, market: market(v) })
      case "RewardsMetafieldsSet": {
        for (const entry of await Response.json(v.metafields).json()) {
          const other = entry.key === "storefront-rewards" ? "copy" : "shippingSave"
          const key = entry.key === "rewards-settings" ? "settings" : other
          const prev = shop[key]
          if (
            (prev && typeof prev === "object" && "compareDigest" in prev ? prev.compareDigest : null) !==
            entry.compareDigest
          ) {
            throw new Error("stale")
          }
          Object.assign(shop, {
            [key]: { compareDigest: key + state.calls.length, jsonValue: JSON.parse(entry.value) }
          })
        }
        return answer({ metafieldsSet: { userErrors: [] } })
      }
      case "RewardsMarketUpdate": {
        state.mutations.push(v)
        const input = await Response.json(v.input).json()
        const change = input.delivery.shipping.optionDefinitionsToUpdate[0].flatRate
        state.amount = change.freeDeliveryMinimumValue ? Number(change.freeDeliveryMinimumValue.amount) : null
        if (state.interrupt) {
          throw new Error("lost response")
        }
        return answer({ marketUpdate: { market: { id: v.id }, userErrors: [] } })
      }
      default:
        throw new Error(name)
    }
  }
  return { state, query, load: () => fetchRewards(query, stock) }
}
function save(state: RewardsState, startsAt: string | null = null) {
  return {
    settings: { ...state.settings.freeShipping, on: true, startsAt },
    form: { minimum: 75, zones: [zoneKey(state.zones[0])], ownMinimums: [], name: "market" },
    fingerprint: ratesFingerprint(state.zones, state.settings.freeShipping.rateIds)
  }
}
describe("market shipping", () => {
  it.each([true, null])("withdraws the old profile claim without grants for %j", async (model) => {
    const { state, load, query } = fixture()
    state.grants = []
    state.model = model
    const current = await load()
    expect(current.shippingBlocked).toBe(true)
    expect(current.settings.freeShipping.rateIds).toEqual(["old-profile"])
    expect((await syncStorefrontRewards(query, current)).freeShipping).toBeNull()
    expect(state.shop.copy.jsonValue.freeShipping).toBeNull()
    expect(state.shop.copy.jsonValue).toMatchObject({ shippingModel: state.model ? "markets" : "unknown" })
    expect(state.calls).not.toContain("RewardsProfiles")
    expect(state.calls).not.toContain("RewardsMarkets")
    const gifts = { ...current.settings.gifts, on: true }
    await saveRewardsSettings(query, current, { ...current.settings, gifts })
    expect(state.shop.settings.jsonValue).toEqual({ ...current.settings, gifts })
    expect(state.mutations).toHaveLength(0)
  })
  it("withdraws profile-dependent facts on a new Markets installation without shipping rewards", async () => {
    const { query, state, load } = fixture()
    state.shop.settings.jsonValue.freeShipping.on = false
    state.shop.settings.jsonValue.freeShipping.rateIds = []
    Object.assign(state.shop.copy, { jsonValue: null })
    state.grants = []
    expect(await syncFreeShippingDates(query)).toBe(true)
    await syncStorefrontRewards(query, await load())
    expect(state.shop.copy.jsonValue).toMatchObject({ shippingModel: "markets", freeShipping: null })
    expect(await syncFreeShippingDates(query)).toBe(false)
    state.model = false
    expect(await syncFreeShippingDates(query)).toBe(true)
    expect(state.mutations).toEqual([])
  })
  it("paginates parents independently of options and isolates ambiguous parents from unrelated trees", async () => {
    const { state, query } = fixture()
    state.split = true
    const zones = await readMarkets(query, "NZD")
    expect(zones.map((z) => z.profileId)).toEqual(Array(2).fill("gid://shopify/Market/4"))
  })
  it("checks placement for verified market options independently of the profile switch", async () => {
    const { query, load } = fixture()
    const current = await load()
    expect(savedRewardsOn(current)).toBe(false)
    await saveFreeShipping(query, current, save(current))
    const after = await load()
    after.settings.freeShipping.on = false
    expect(savedRewardsOn(after)).toBe(true)
    expect(savedRewardsOn({ ...after, zones: [] })).toBe(false)
    expect(savedRewardsOn({ ...after, model: "unknown" })).toBe(false)
    expect(savedRewardsOn({ ...after, shippingBlocked: true })).toBe(false)
  })
  it("rechecks the first owner if an option changed while reading a later page", async () => {
    const { query, load, state } = fixture()
    const current = await load()
    const concurrent: AdminQuery = async <Data>(op: string, options?: Parameters<AdminQuery>[1]) => {
      const response = await query<Data>(op, options)
      if (op.includes("query RewardsMarket(")) {
        state.amount = 125
      }
      return response
    }
    await expect(saveFreeShipping(concurrent, current, save(current))).rejects.toThrow(FreeShippingChangedError)
    expect(state.mutations).toHaveLength(0)
  })

  it("paginates and updates only the selected option, never its sibling or inheriting child", async () => {
    const { query, state, load } = fixture()
    const current = await load()
    expect(current.zones.map((z) => z.id)).toEqual(["one", "two"])
    expect(current.zones[0].market?.inherited).toEqual(["Child"])
    const saved = await saveFreeShipping(query, current, save(current))
    expect(saved.rateIds).toEqual(["old-profile"])
    expect(state.mutations).toEqual([
      {
        id: parent,
        input: {
          delivery: {
            shipping: {
              optionDefinitionsToUpdate: [
                { flatRate: { id: "one", freeDeliveryMinimumValue: { amount: "75", currencyCode: "USD" } } }
              ]
            }
          }
        }
      }
    ])
    expect(state.shop.copy.jsonValue.freeShipping).toMatchObject({ markets: { "1": 75 } })
    expect(state.calls).not.toContain("RewardsProfiles")
    const after = await load()
    const off = save(after)
    off.settings.on = false
    await saveFreeShipping(query, after, off)
    expect(state.amount).toBeNull()
  })
  it("can read and save with write access when Shopify omits the implicit read grant", async () => {
    const { query, state, load } = fixture()
    state.grants = ["write_markets"]
    const current = await load()
    expect(current.access).toEqual({ read: true, write: true })
    expect(current.shippingBlocked).toBe(false)
    await saveFreeShipping(query, current, save(current))
    expect(state.mutations).toHaveLength(1)
  })

  it("rejects a changed model, lost access and duplicate IDs", async () => {
    const { query, state, load } = fixture()
    const current = await load()
    state.model = false
    await expect(saveFreeShipping(query, current, save(current))).rejects.toThrow(FreeShippingChangedError)
    state.model = true
    state.grants = ["read_markets"]
    await expect(saveFreeShipping(query, current, save(current))).rejects.toThrow(FreeShippingChangedError)
    expect(state.shop.shippingSave).toBeNull()
    state.duplicate = true
    await expect(readMarkets(query, "USD")).rejects.toThrow(FreeShippingChangedError)
  })
  it.each([
    { locations: 0, covered: [] },
    { locations: 1, covered: ["first"] },
    { locations: 2, covered: ["first", "offline"] },
    { locations: 2, covered: ["first", "first"] },
    { locations: 3, covered: ["first", "second"] },
    { partial: true },
    { denied: true },
    { deliveryFunction: "unknown" }
  ])("keeps management but withholds unverifiable coverage %j", async (overrides) => {
    const { query, state, load } = fixture()
    Object.assign(state, overrides)
    const current = await load()
    await saveFreeShipping(query, current, save(current))
    expect(state.shop.copy.jsonValue.freeShipping).toBeNull()
    expect(state.shop.copy.jsonValue).toMatchObject({ shippingModel: state.model ? "markets" : "unknown" })
  })
  it("withdraws the claim when a different origin replaces an eligible one without changing the count", async () => {
    const { query, state, load } = fixture()
    const current = await load()
    await saveFreeShipping(query, current, save(current))
    state.covered = ["first", "offline"]
    await syncStorefrontRewards(query, await load())
    expect(state.shop.copy.jsonValue.freeShipping).toBeNull()
    expect(state.mutations).toHaveLength(1)
  })
  it.each(["shop", "currency", "settings", "journal"])(
    "stops before mutation if %s changes during preflight",
    async (field) => {
      const { load, query, state } = fixture()
      const current = await load()
      const concurrent: AdminQuery = async <Data>(
        document: string,
        options?: { variables?: Record<string, unknown> }
      ) => {
        const response = await query<Data>(document, options)
        if (document.includes("query RewardsMarkets(") && state.shop.shippingSave) {
          if (field === "shop") {
            state.shop.id = "other"
          }
          if (field === "currency") {
            state.shop.currencyCode = "NZD"
          }
          if (field === "settings") {
            state.shop.settings.compareDigest = "other"
          }
          if (field === "journal") {
            state.shop.shippingSave = null
          }
        }
        return response
      }
      await expect(saveFreeShipping(concurrent, current, save(current))).rejects.toThrow(FreeShippingChangedError)
      expect(state.mutations).toHaveLength(0)
    }
  )
  it("resumes a verified update after a lost response, without replay", async () => {
    const { state, load, query } = fixture()
    state.amount = 85
    const current = await load()
    state.interrupt = true
    await expect(saveFreeShipping(query, current, save(current))).rejects.toThrow("lost response")
    const pending = await load()
    if (!pending.pendingShipping) {
      throw new Error("missing journal")
    }
    pending.pendingShipping.started = 1
    expect(shippingRecovery(pending)?.kind).toBe("finish")
    expect(shippingRecovery({ ...pending, digest: "concurrent-edit" })?.kind).toBe("review")
    expect(shippingRecovery({ ...pending, access: { read: false, write: true } })).toBeNull()
    state.model = null
    await expect(reconcileShipping(query, pending, "finish")).rejects.toThrow(FreeShippingChangedError)
    state.model = true
    await reconcileShipping(query, pending, "finish")
    expect(state.mutations).toHaveLength(1)
    expect(state.shop.shippingSave).toMatchObject({ jsonValue: { pending: false } })
    state.interrupt = false
    const after = await load()
    const off = save(after)
    off.settings.on = false
    await saveFreeShipping(query, after, off)
    expect(state.amount).toBe(85)
  })
  it("retains an existing minimum before a schedule, on expiry and after reactivation and deselection", async () => {
    const { query, state, load } = fixture()
    state.amount = 85
    const current = await load()
    const later = Date.now() + 60000
    const future = save(current, new Date(later).toISOString())
    future.settings.endsAt = new Date(later + 50000).toISOString()
    await saveFreeShipping(query, current, future)
    expect(state.amount).toBe(85)
    expect(state.mutations).toHaveLength(0)
    await syncFreeShippingDates(query, later + 1, stock)
    expect(state.amount).toBe(75)
    await syncFreeShippingDates(query, later + 50001, stock)
    expect(state.amount).toBe(85)
    const expired = await load()
    const active = save(expired)
    active.settings.endsAt = null
    await saveFreeShipping(query, expired, active)
    expect(state.amount).toBe(75)
    const again = await load()
    const remove = save(again)
    remove.settings.on = false
    await saveFreeShipping(query, again, remove)
    expect(state.amount).toBe(85)
  })
  it("never restores over an external edit and lets staff release management without mutating rates", async () => {
    const { query, state, load } = fixture()
    state.amount = 85
    const current = await load()
    await saveFreeShipping(query, current, save(current))
    const before = await load()
    state.amount = 90
    const off = save(before)
    off.settings.on = false
    await expect(saveFreeShipping(query, before, off)).rejects.toThrow(FreeShippingChangedError)
    expect(state.amount).toBe(90)
    const after = await load()
    if (after.pendingShipping) {
      after.pendingShipping.started = 1
    }
    expect(shippingRecovery(after)?.kind).toBe("review")
    await reconcileShipping(query, after, "review")
    expect(state.amount).toBe(90)
    expect(state.mutations).toHaveLength(1)
  })
  it("applies a scheduled threshold only on the original market option", async () => {
    const { state, load, query } = fixture()
    const current = await load()
    const later = Date.now() + 60000
    await saveFreeShipping(query, current, save(current, new Date(later).toISOString()))
    expect(state.mutations).toHaveLength(0)
    await syncFreeShippingDates(query, later + 1000, stock)
    expect(state.amount).toBe(75)
    expect(state.mutations).toHaveLength(1)
  })
})

describe("shipping diagnostics", () => {
  it.each([
    ["ShippingModel", "model", "access"],
    ["RewardsMarketAccess", "access", "transient"],
    ["RewardsMarkets", "markets", "incomplete"],
    ["RewardsMarket", "markets", "changed"],
    ["RewardsProfiles", "profiles", "incomplete"]
  ] as const)("keeps gifts available after %s fails", async (operation, stage, reason) => {
    const { query, state } = fixture()
    if (stage === "profiles") {
      state.model = false
    }
    const log = vi.spyOn(console, "warn").mockImplementation(() => undefined)
    const fail: AdminQuery = async (document, options) => {
      if (/query (\w+)/.exec(document)?.[1] !== operation) {
        return query(document, options)
      }
      if (reason === "access") {
        return { errors: [{ message: "private details", extensions: { code: "ACCESS_DENIED" } }] }
      }
      if (reason === "transient") {
        throw new TypeError("network private details")
      }
      if (reason === "changed") {
        state.version = "later"
        return query(document, options)
      }
      return Response.json({
        data: { marketRelationshipsStatus: { version: "1" }, markets: { nodes: [] }, deliveryProfiles: { nodes: [] } }
      }).json()
    }
    try {
      const loaded = await fetchRewards(fail, stock)
      const issue = { operation: stage, reason }
      expect(loaded.shippingIssue).toEqual(issue)
      expect(log.mock.calls).toEqual([["Rewards shipping", issue]])
      expect(loaded.shippingBlocked).toBe(true)
      await expect(
        saveFreeShipping(fail, loaded, {
          settings: loaded.settings.freeShipping,
          form: { name: "test", minimum: 75, zones: [], ownMinimums: [] },
          fingerprint: ""
        })
      ).rejects.toThrow(FreeShippingChangedError)
      expect(state.shop.shippingSave).toBeNull()
      expect(state.mutations).toEqual([])
      await saveRewardsSettings(fail, loaded, { ...loaded.settings, gifts: { ...loaded.settings.gifts, on: true } })
      expect(state.shop.settings.jsonValue.gifts.on).toBe(true)
    } finally {
      log.mockRestore()
    }
  })
})

function regionalMarkets(count: number) {
  const ids = Array.from({ length: count }, (_, i) => "gid://shopify/Market/" + (i + 1))
  const amounts = new Map<string, number>()
  const parents = new Map<string, string>()
  const calls: string[] = []
  const batches: string[][] = []
  const state = { version: "graph", granted: true, writes: 0, afterWrite: (): void => undefined }
  const market = (id: string) => {
    const amount = amounts.get(id)
    const parentId = parents.get(id)
    return {
      id,
      name: "Region",
      type: "REGION",
      status: "ACTIVE",
      conditions: { conditionTypes: ["REGION"] },
      parentMarkets: { nodes: parentId ? [{ id: parentId }] : [], pageInfo: complete },
      delivery: {
        shipping: parentId
          ? null
          : {
              isEnabled: true,
              optionDefinitions: {
                pageInfo: complete,
                nodes: [
                  {
                    id: "option-" + id,
                    name: "Standard",
                    __typename: "DeliveryFlatRateOptionDefinition",
                    currency: "NZD",
                    isActive: true,
                    freeDeliveryMinimumValue:
                      amount === undefined ? null : { amount: String(amount), currencyCode: "NZD" },
                    flat: {
                      nodes: [
                        {
                          id: "group-" + id,
                          conditions: { collectionsCount: null, originLocationsCount: { count: 0, precision: "EXACT" } }
                        }
                      ],
                      pageInfo: complete
                    }
                  }
                ]
              }
            }
      }
    }
  }
  const query: AdminQuery = async (document, options) => {
    const operation = /(?:query|mutation) (\w+)/.exec(document)?.[1] ?? ""
    const answer = (data: unknown) => Response.json({ data }).json()
    calls.push(operation)
    const variables = options?.variables ?? {}
    const marketRelationshipsStatus = { version: state.version }
    switch (operation) {
      case "StoreFactsOrigins":
        return answer({ locations: { nodes: [], pageInfo: complete } })
      case "RewardsMarkets": {
        const start = Number(variables.after ?? 0)
        const end = start + 10
        return answer({
          marketRelationshipsStatus,
          markets: {
            nodes: ids.slice(start, end).map(market),
            pageInfo: end < ids.length ? { hasNextPage: true, endCursor: String(end) } : complete
          }
        })
      }
      case "RewardsMarketOwners": {
        const batch = variables.ids
        if (!Array.isArray(batch)) {
          throw new Error("Missing IDs")
        }
        batches.push(batch)
        return answer({ marketRelationshipsStatus, nodes: batch.map(market) })
      }
      case "RewardsMarketUpdate": {
        const id = String(variables.id)
        const input = await Response.json(variables.input).json()
        const change = input.delivery.shipping.optionDefinitionsToUpdate[0].flatRate
        if (change.id !== "option-" + id) {
          throw new Error("Unexpected option")
        }
        amounts.set(id, Number(change.freeDeliveryMinimumValue.amount))
        state.writes++
        state.afterWrite()
        return answer({ marketUpdate: { market: { id }, userErrors: [] } })
      }
      case "ShippingModel":
        return answer({ shop: { features: { marketDrivenShipping: true } } })
      case "RewardsMarketAccess":
        return answer({
          currentAppInstallation: {
            accessScopes: state.granted ? [{ handle: "read_markets" }, { handle: "write_markets" }] : []
          }
        })
      default:
        throw new Error(operation)
    }
  }
  async function plan(changes: number) {
    const baseline = await readMarkets(query, "NZD")
    const initial = calls.splice(0)
    const expected = structuredClone(baseline)
    const owners = expected.slice(0, changes).map((z) => z.profileId)
    for (const z of expected.slice(0, changes)) {
      z.rates[0].minimum = 75
    }
    const verify = vi.fn<() => Promise<void>>().mockResolvedValue(undefined)
    return { initial, owners, verify, save: () => writeMarkets(query, baseline, expected, "NZD", verify) }
  }
  return { ids, calls, batches, parents, state, amounts, plan }
}

describe("Markets request budget", () => {
  it.each([
    [1, 1, 5],
    [10, 3, 13],
    [50, 5, 30],
    [100, 10, 60]
  ])("reads %i markets and revalidates %i owners", async (count, edits, total) => {
    const { plan, calls, batches, state } = regionalMarkets(count)
    const { initial, owners, save, verify } = await plan(edits)
    expect(initial).toHaveLength(Math.ceil(count / 10) + 1)
    await save()
    expect(calls).toHaveLength(total + 2)
    expect(state.writes).toBe(edits)
    expect(verify).toHaveBeenCalledTimes(edits + 1)
    expect(batches).toHaveLength(count > 10 ? edits : edits - 1)
    for (const batch of batches) {
      expect(batch).toEqual(owners)
    }
  })
  it.each(["version", "inheritance", "grant", "prior", "next"])(
    "halts an interrupted save on a changed %s",
    async (reason) => {
      const { plan, state, parents, ids, amounts } = regionalMarkets(20)
      parents.set(ids[19], ids[0])
      const { owners, save } = await plan(3)
      state.afterWrite = () => {
        if (reason === "version") {
          state.version = "new"
        }
        if (reason === "inheritance") {
          parents.delete(ids[19])
        }
        if (reason === "grant") {
          state.granted = false
        }
        if (reason === "prior") {
          amounts.set(owners[0], 85)
        }
        if (reason === "next") {
          amounts.set(owners[1], 85)
        }
      }
      await expect(save()).rejects.toThrow(FreeShippingChangedError)
      expect(state.writes).toBe(1)
    }
  )
})
