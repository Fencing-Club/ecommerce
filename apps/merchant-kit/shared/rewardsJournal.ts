import { canonicalJson } from "./canonicalJson"
import type { FreeShippingSettings, MarketShipping } from "./rewards"
import type { RewardsCheckout, RewardsState } from "./rewardsAdmin"
import { type FreeShippingForm, isFreeRate, savedRateIds, type Zone, zoneKey } from "./rewardsShipping"
import { FreeShippingChangedError } from "./shippingModel"

export type FreeShippingSave = {
  settings: FreeShippingSettings
  form: FreeShippingForm
  /** Found rates the page takes over, and found rates to turn off. */
  takeOver?: readonly string[]
  turnOff?: readonly string[]
  /** The rates as the page read them, so the save stops when they changed since. */
  fingerprint: string
}

export type ShippingJournal = {
  market?: { target: MarketShipping; expected: Zone[] }
  pending: boolean
  started: number
  baseline: Zone[]
  active: boolean
  save?: FreeShippingSave
  digest?: string | null
  rule?: RewardsCheckout["delivery"]
}

export function methodBindings(zones: Zone[], ids: string[]) {
  const bindings: Record<string, string> = {}
  for (const zone of zones) {
    for (const rate of zone.rates) {
      if (ids.includes(rate.id) && isFreeRate(rate)) {
        bindings[rate.id] = canonicalJson([
          zoneKey(zone),
          zone.countries,
          ...(zone.regions ? [zone.regions] : []),
          rate.name,
          rate.minimum,
          rate.conditionId,
          rate.rateDefinitionId
        ])
      }
    }
  }
  if (Object.keys(bindings).length !== ids.length) {
    throw new FreeShippingChangedError()
  }
  return bindings
}

/** Recovery never replays a profile mutation. A changed profile requires explicit review.
 * A pending reservation also protects a live save from being cleared by another tab. */
export function shippingRecovery(
  state: Pick<
    RewardsState,
    "pendingShipping" | "drift" | "model" | "access" | "settings" | "checkout" | "zones" | "digest"
  >,
  now = Date.now()
) {
  const pending = state.pendingShipping
  if (state.drift && state.model === "markets" && !pending) {
    return { kind: "review" as const, settings: { ...state.settings.freeShipping, market: undefined } }
  }
  if (!pending || now - pending.started < 120000) {
    return null
  }
  if (pending.market) {
    if (state.model !== "markets" || !state.access?.read || !state.access.write) {
      return null
    }
    const previous = state.settings.freeShipping
    if ((pending.digest ?? null) !== (state.digest ?? null)) {
      return { kind: "review" as const, settings: { ...previous, market: undefined } }
    }
    if (canonicalJson(pending.market.expected) === canonicalJson(state.zones)) {
      return { kind: "finish" as const, settings: { ...previous, market: pending.market.target } }
    }
    if (canonicalJson(pending.baseline) === canonicalJson(state.zones)) {
      return { kind: "retry" as const, settings: previous }
    }
    return { kind: "review" as const, settings: { ...previous, market: undefined } }
  }
  const { baseline, save, active } = pending
  const zones = state.zones
  const previous = state.settings.freeShipping
  if (
    canonicalJson(baseline) === canonicalJson(zones) &&
    (!save || canonicalJson(state.checkout.delivery) === canonicalJson(pending.rule))
  ) {
    return { kind: "retry" as const, settings: previous }
  }
  if (previous.customers || state.checkout.delivery || pending.rule) {
    if (
      !previous.rateIds.length ||
      previous.rateIds.some(
        (id) => !zones.some((zone) => zone.rates.some((rate) => rate.id === id && !rate.active && isFreeRate(rate)))
      )
    ) {
      return { kind: "restricted" as const, settings: previous }
    }
  }
  const unmanaged = { ...previous, on: false, customers: null, rateIds: [], bindings: {}, profileVersions: {} }
  const review = { kind: "review" as const, settings: unmanaged }
  if ((pending.digest ?? null) !== state.digest) {
    return review
  }
  try {
    const before = [...previous.rateIds, ...(save?.takeOver ?? [])]
    const ids = save?.settings.on ? savedRateIds(zones, save.form, before, baseline, active) : previous.rateIds
    const changed = [...before, ...ids, ...(save?.turnOff ?? [])]
    const other = (list: Zone[]) =>
      list.map((zone) => ({ ...zone, rates: zone.rates.filter((rate) => !changed.includes(rate.id)) }))
    if (
      canonicalJson(other(baseline)) !== canonicalJson(other(zones)) ||
      zones.some((zone) =>
        zone.rates.some(
          (rate) =>
            (ids.includes(rate.id) && rate.active !== active) ||
            (save?.turnOff?.includes(rate.id) && rate.active) ||
            (before.includes(rate.id) && !ids.includes(rate.id))
        )
      )
    ) {
      return review
    }
    // After an interruption Shopify cannot attest who created a new method.
    // Require a fresh explicit adoption, even when every field happens to match.
    if (ids.some((id) => !before.includes(id))) {
      return review
    }
    const bindings = methodBindings(zones, ids)
    if (!save && canonicalJson(bindings) !== canonicalJson(previous.bindings)) {
      return review
    }
    return {
      kind: "finish" as const,
      settings: { ...(save?.settings ?? previous), market: previous.market, customers: null, rateIds: ids, bindings }
    }
  } catch {
    return review
  }
}
