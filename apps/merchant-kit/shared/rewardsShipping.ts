/**
 * Free shipping's rates: a $0 rate with a minimum order price in each chosen zone of every shipping profile. The rates
 * are free shipping's source of truth, so the page reads its minimum, name and zones from them, and saving plans the
 * profile changes that make them match the page. See docs/rewards.md.
 */

/** A rate in a zone of a shipping profile, as the Rewards page reads it. Prices are in the store's currency. */
export type Rate = {
  /** The method definition, which the page keeps in `rateIds`. */
  id: string
  /** The rate definition, which a price update names. */
  rateDefinitionId: string | null
  name: string
  active: boolean
  price: number
  /** The minimum order price, or null when the rate has none. */
  minimum: number | null
  /** The minimum's condition, which a new minimum replaces. */
  conditionId: string | null
}

/** A zone of a shipping profile. Two profiles can have zones of the same name; the page treats them as one. */
export type Zone = {
  profileId: string
  locationGroupId: string
  id: string
  name: string
  /** ISO country codes, and `*` for a Rest of world zone. */
  countries: string[]
  rates: Rate[]
}

/** A $0 rate with a minimum order price: free shipping over an amount. */
export const isFreeRate = (rate: Rate) => rate.price === 0 && rate.minimum !== null

/** What the Free shipping section edits. */
export type FreeShippingForm = {
  minimum: number | null
  name: string
  /** The chosen zones, by name. */
  zones: string[]
  /** Chosen zones that keep the minimum they were given in the shipping settings. */
  ownMinimums: string[]
}

export const emptyFreeShippingForm: FreeShippingForm = { minimum: null, name: "", zones: [], ownMinimums: [] }

/** The value most of the list has; on a tie, the first of them in `order`. */
function mostCommon<Value>(values: readonly Value[], order: (a: Value, b: Value) => number): Value | undefined {
  const counts = new Map<Value, number>()
  for (const value of values) {
    counts.set(value, (counts.get(value) ?? 0) + 1)
  }
  return [...counts].sort(([a, countA], [b, countB]) => countB - countA || order(a, b))[0]?.[0]
}

/** Each zone's rate among `ids`, with its zone. */
export function ratesIn(zones: readonly Zone[], ids: ReadonlySet<string>) {
  return zones.flatMap((zone) => zone.rates.filter((rate) => ids.has(rate.id)).map((rate) => ({ zone, rate })))
}

/**
 * The Free shipping section as the rates have it. The minimum and name are those most of the rates have, so a zone
 * changed in the shipping settings keeps its own minimum and its row says so.
 */
export function readFreeShippingForm(zones: readonly Zone[], rateIds: readonly string[]): FreeShippingForm {
  const rates = ratesIn(zones, new Set(rateIds))
  if (rates.length === 0) {
    return emptyFreeShippingForm
  }
  const minimum =
    mostCommon(
      rates.flatMap(({ rate }) => (rate.minimum === null ? [] : [rate.minimum])),
      (a, b) => a - b
    ) ?? null
  const name =
    mostCommon(
      rates.map(({ rate }) => rate.name),
      (a, b) => a.localeCompare(b)
    ) ?? ""
  const chosen = [...new Set(rates.map(({ zone }) => zone.name))]
  const ownMinimums = [...new Set(rates.filter(({ rate }) => rate.minimum !== minimum).map(({ zone }) => zone.name))]
  return { minimum, name, zones: chosen, ownMinimums }
}

/** A zone's own minimum in the shipping settings, where it differs from the page's, for its row. */
export function zoneMinimum(
  zones: readonly Zone[],
  rateIds: readonly string[],
  zoneName: string,
  minimum: number | null
) {
  return ratesIn(
    zones.filter((zone) => zone.name === zoneName),
    new Set(rateIds)
  ).find(({ rate }) => rate.minimum !== null && rate.minimum !== minimum)?.rate.minimum
}

/** The zones to choose from, by name, in the order the shipping settings list them. */
export const zoneNames = (zones: readonly Zone[]) => [...new Set(zones.map((zone) => zone.name))]

/** Free rates the page doesn't manage, such as one set up before the app, grouped by name for the first visit. */
export type FoundRate = { name: string; minimum: number; zones: string[]; rateIds: string[] }

export function foundFreeRates(zones: readonly Zone[], rateIds: readonly string[]): FoundRate[] {
  const managed = new Set(rateIds)
  const byName = new Map<string, { zone: Zone; rate: Rate }[]>()
  for (const zone of zones) {
    for (const rate of zone.rates) {
      if (isFreeRate(rate) && !managed.has(rate.id)) {
        byName.set(rate.name, [...(byName.get(rate.name) ?? []), { zone, rate }])
      }
    }
  }
  return [...byName].map(([name, rates]) => ({
    name,
    minimum:
      mostCommon(
        rates.map(({ rate }) => rate.minimum ?? 0),
        (a, b) => a - b
      ) ?? 0,
    zones: [...new Set(rates.map(({ zone }) => zone.name))],
    rateIds: rates.map(({ rate }) => rate.id)
  }))
}

type MoneyInput = { amount: number; currencyCode: string }

type MethodDefinitionInput = {
  id?: string
  name?: string
  active?: boolean
  rateDefinition?: { id?: string; price: MoneyInput }
  priceConditionsToCreate?: { criteria: MoneyInput; operator: "GREATER_THAN_OR_EQUAL_TO" }[]
}

type ZoneInput = {
  id: string
  methodDefinitionsToCreate?: MethodDefinitionInput[]
  methodDefinitionsToUpdate?: MethodDefinitionInput[]
}

/** The changes to one shipping profile, as `deliveryProfileUpdate` takes them. */
export type ProfileInput = {
  locationGroupsToUpdate?: { id: string; zonesToUpdate: ZoneInput[] }[]
  methodDefinitionsToDelete?: string[]
  conditionsToDelete?: string[]
}

/** Collects zone and profile changes, keyed by profile, in the shape `deliveryProfileUpdate` takes. */
class ProfileChanges {
  readonly profiles = new Map<string, ProfileInput>()

  private profile(zone: Zone) {
    const profile = this.profiles.get(zone.profileId) ?? {}
    this.profiles.set(zone.profileId, profile)
    return profile
  }

  private zone(zone: Zone) {
    const profile = this.profile(zone)
    profile.locationGroupsToUpdate ??= []
    let group = profile.locationGroupsToUpdate.find(({ id }) => id === zone.locationGroupId)
    if (!group) {
      group = { id: zone.locationGroupId, zonesToUpdate: [] }
      profile.locationGroupsToUpdate.push(group)
    }
    let input = group.zonesToUpdate.find(({ id }) => id === zone.id)
    if (!input) {
      input = { id: zone.id }
      group.zonesToUpdate.push(input)
    }
    return input
  }

  create(zone: Zone, definition: MethodDefinitionInput) {
    const input = this.zone(zone)
    input.methodDefinitionsToCreate = [...(input.methodDefinitionsToCreate ?? []), definition]
  }

  update(zone: Zone, definition: MethodDefinitionInput) {
    const input = this.zone(zone)
    input.methodDefinitionsToUpdate = [...(input.methodDefinitionsToUpdate ?? []), definition]
  }

  delete(zone: Zone, rateId: string) {
    const profile = this.profile(zone)
    profile.methodDefinitionsToDelete = [...(profile.methodDefinitionsToDelete ?? []), rateId]
  }

  deleteCondition(zone: Zone, conditionId: string) {
    const profile = this.profile(zone)
    profile.conditionsToDelete = [...(profile.conditionsToDelete ?? []), conditionId]
  }
}

export type FreeShippingPlan = {
  form: FreeShippingForm
  /** Whether the rates give free shipping now: on, and within its dates. */
  active: boolean
  currency: string
  /** The rates the page manages, found ones it takes over included. */
  rateIds: readonly string[]
  /** Found rates to turn off, so they don't give free shipping below the minimum. */
  turnOff?: readonly string[]
}

/**
 * The profile changes that make the rates match the page: a rate in each chosen zone of every profile, with the
 * page's name, the page's minimum unless the zone keeps its own, and active as free shipping is now; none in other
 * zones. A zone with two of the page's rates keeps one.
 */
export function planFreeShipping(zones: readonly Zone[], plan: FreeShippingPlan) {
  const { form, active, currency } = plan
  const managed = new Set(plan.rateIds)
  const turnOff = new Set(plan.turnOff ?? [])
  const changes = new ProfileChanges()
  const price = { amount: 0, currencyCode: currency }
  for (const zone of zones) {
    const [rate, ...extra] = zone.rates.filter(({ id }) => managed.has(id))
    for (const each of extra) {
      changes.delete(zone, each.id)
    }
    for (const found of zone.rates.filter(({ id, active: on }) => turnOff.has(id) && !managed.has(id) && on)) {
      changes.update(zone, { id: found.id, active: false })
    }
    if (!form.zones.includes(zone.name)) {
      if (rate) {
        changes.delete(zone, rate.id)
      }
      continue
    }
    const ownMinimum = form.ownMinimums.includes(zone.name) ? (rate?.minimum ?? null) : null
    const minimum = ownMinimum ?? form.minimum
    if (minimum === null) {
      continue
    }
    const condition = {
      criteria: { amount: minimum, currencyCode: currency },
      operator: "GREATER_THAN_OR_EQUAL_TO" as const
    }
    if (!rate) {
      changes.create(zone, { name: form.name, active, rateDefinition: { price }, priceConditionsToCreate: [condition] })
      continue
    }
    const newMinimum = rate.minimum !== minimum
    if (rate.name === form.name && rate.active === active && rate.price === 0 && !newMinimum) {
      continue
    }
    if (newMinimum && rate.conditionId) {
      changes.deleteCondition(zone, rate.conditionId)
    }
    changes.update(zone, {
      id: rate.id,
      name: form.name,
      active,
      rateDefinition: { ...(rate.rateDefinitionId ? { id: rate.rateDefinitionId } : {}), price },
      ...(newMinimum ? { priceConditionsToCreate: [condition] } : {})
    })
  }
  return changes.profiles
}

/** Turns every managed rate on or off, for free shipping's dates or the Offer free shipping box. */
export function planActive(zones: readonly Zone[], rateIds: readonly string[], active: boolean) {
  const changes = new ProfileChanges()
  for (const { zone, rate } of ratesIn(zones, new Set(rateIds))) {
    if (rate.active !== active) {
      changes.update(zone, { id: rate.id, active })
    }
  }
  return changes.profiles
}

/**
 * The page's rates after a save: in each chosen zone, the free rate with the page's name, preferring one it already
 * managed. New rates get their IDs from Shopify, so the page reads the zones again to find them.
 */
export function savedRateIds(zones: readonly Zone[], form: FreeShippingForm, before: readonly string[]) {
  const managed = new Set(before)
  return zones.flatMap((zone) => {
    if (!form.zones.includes(zone.name)) {
      return []
    }
    const named = zone.rates.filter((rate) => rate.name === form.name && rate.price === 0 && rate.minimum !== null)
    const rate = named.find(({ id }) => managed.has(id)) ?? named[0]
    return rate ? [rate.id] : []
  })
}

/** The managed rates' minimums by zone, for the storefront copy. */
export const freeShippingZones = (zones: readonly Zone[], rateIds: readonly string[]) =>
  ratesIn(zones, new Set(rateIds)).flatMap(({ zone, rate }) =>
    rate.minimum === null ? [] : [{ minimum: rate.minimum, countries: zone.countries }]
  )

/**
 * A fingerprint of the zones and their free rates, so a save can tell free shipping changed in the shipping settings
 * while the page was open. Whether a rate is active is left out, since free shipping's dates change that on their own.
 */
export const ratesFingerprint = (zones: readonly Zone[], rateIds: readonly string[]) => {
  const managed = new Set(rateIds)
  return JSON.stringify(
    zones.map((zone) => [
      zone.id,
      zone.name,
      zone.rates
        .filter((rate) => managed.has(rate.id) || isFreeRate(rate))
        .map((rate) => [rate.id, rate.name, rate.minimum])
    ])
  )
}
