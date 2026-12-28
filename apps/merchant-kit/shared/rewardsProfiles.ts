// The profile adapter reads and updates merchant-owned delivery profiles. Market options have their own API.
import { type AdminQuery, assertNoUserErrors, request } from "./adminApi"
import { nextShippingPage, type ProfileInput, type Rate, shippingCountry, type Zone, zoneKey } from "./rewardsShipping"
import { FreeShippingChangedError, requireProfiles, shippingRequest, ShippingReadError } from "./shippingModel"

const profilesQuery = `#graphql
  query RewardsProfiles($after: String) {
    deliveryProfiles(first: 25, after: $after, merchantOwnedOnly: true) {
      pageInfo {
        hasNextPage
        endCursor
      }
      nodes {
        id
      }
    }
  }
`

type ProfilesData = {
  deliveryProfiles: { pageInfo: { hasNextPage: boolean; endCursor: string | null }; nodes: { id: string }[] }
}

const zonesQuery = `#graphql
  query RewardsZones($id: ID!, $after: String, $methodsAfter:String) {
    deliveryProfile(id: $id) {
      version
      name
      profileLocationGroups {
        locationGroup {
          id
        }
        locationGroupZones(first: 25, after: $after) {
          pageInfo {
            hasNextPage
            endCursor
          }
          nodes {
            zone {
              id
              name
              countries {
                provinces { code }
                code {
                  countryCode
                  restOfWorld
                }
              }
            }
            methodDefinitions(first: 15, after:$methodsAfter, type: MERCHANT) {
              pageInfo { hasNextPage endCursor }
              nodes {
                id
                name
                active
                rateProvider {
                  ... on DeliveryRateDefinition {
                    id
                    price {
                      amount
                    }
                  }
                }
                methodConditions {
                  id
                  field
                  operator
                  conditionCriteria {
                    ... on MoneyV2 {
                      amount
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
  }
`

type ZonesData = {
  deliveryProfile: {
    version: number
    name: string
    profileLocationGroups: {
      locationGroup: { id: string }
      locationGroupZones: {
        pageInfo: { hasNextPage: boolean; endCursor: string | null }
        nodes: {
          zone: {
            id: string
            name: string
            countries: { code: { countryCode: string | null; restOfWorld: boolean }; provinces: { code: string }[] }[]
          }
          methodDefinitions: {
            pageInfo?: { hasNextPage: boolean; endCursor: string | null }
            nodes: {
              id: string
              name: string
              active: boolean
              rateProvider: { id?: string; price?: { amount: string } }
              methodConditions: {
                id: string
                field: string
                operator: string
                conditionCriteria: { amount?: string }
              }[]
            }[]
          }
        }[]
      }
    }[]
  } | null
}

type MethodNode = NonNullable<
  ZonesData["deliveryProfile"]
>["profileLocationGroups"][number]["locationGroupZones"]["nodes"][number]["methodDefinitions"]["nodes"][number]

/** A rate with a fixed price, as the page reads it. Carrier-calculated rates have no price, so they're left out. */
function toRate(node: MethodNode): Rate[] {
  if (node.rateProvider.price === undefined) {
    return []
  }
  const condition = node.methodConditions.find(
    ({ field, operator, conditionCriteria }) =>
      field === "TOTAL_PRICE" && operator === "GREATER_THAN_OR_EQUAL_TO" && conditionCriteria.amount !== undefined
  )
  return [
    {
      id: node.id,
      rateDefinitionId: node.rateProvider.id ?? null,
      name: node.name,
      active: node.active,
      price: Number(node.rateProvider.price.amount),
      minimum: condition && node.methodConditions.length === 1 ? Number(condition.conditionCriteria.amount) : null,
      conditionId: condition?.id ?? null
    }
  ]
}

/** Every zone of the store's own shipping profiles, with its fixed-price rates. */
export async function fetchZones(query: AdminQuery, versions = new Map<string, number>()): Promise<Zone[]> {
  await requireProfiles(query)
  return readProfiles(query, versions)
}

/** Used directly when the current read has already resolved the shop model. */
export async function readProfiles(query: AdminQuery, versions = new Map<string, number>()) {
  const profiles = new Set<string>()
  const seen = new Set<string>()
  let after: string | null = null
  do {
    const { deliveryProfiles }: ProfilesData = await shippingRequest<ProfilesData>(query, profilesQuery, { after })
    for (const { id } of deliveryProfiles.nodes) {
      if (!id || profiles.has(id)) {
        throw new ShippingReadError("incomplete")
      }
      profiles.add(id)
    }
    after = nextShippingPage(deliveryProfiles.pageInfo, seen)
  } while (after)
  const zones: Zone[] = []
  const ids = new Set<string>()
  for (const id of profiles) {
    const page = async (cursor: string | null, methodsAfter: string | null = null) => {
      const { deliveryProfile } = await shippingRequest<ZonesData>(query, zonesQuery, {
        id,
        after: cursor,
        methodsAfter
      })
      if (!deliveryProfile) {
        throw new FreeShippingChangedError()
      }
      if (versions.has(id) && versions.get(id) !== deliveryProfile.version) {
        throw new FreeShippingChangedError()
      }
      if (Number.isInteger(deliveryProfile.version)) {
        versions.set(id, deliveryProfile.version)
      }
      return deliveryProfile
    }
    const first = await page(null)
    for (const initial of first.profileLocationGroups) {
      const locationGroupId = initial.locationGroup.id
      const groupOf = (profile: typeof first) => {
        const group = profile.profileLocationGroups.find((g) => g.locationGroup.id === locationGroupId)
        if (!group) {
          throw new FreeShippingChangedError()
        }
        return group.locationGroupZones
      }
      const cursors = new Set<string>()
      let cursor: string | null = null
      do {
        const group = groupOf(cursor ? await page(cursor) : first)
        for (const { zone, methodDefinitions } of group.nodes) {
          const methods = [...methodDefinitions.nodes]
          const methodCursors = new Set<string>()
          let method = nextShippingPage(methodDefinitions.pageInfo, methodCursors)
          while (method) {
            const found = groupOf(await page(cursor, method)).nodes.find((node) => node.zone.id === zone.id)
            if (!found) {
              throw new FreeShippingChangedError()
            }
            methods.push(...found.methodDefinitions.nodes)
            method = nextShippingPage(found.methodDefinitions.pageInfo, methodCursors)
          }
          const regions = zone.countries
            .flatMap(({ code, provinces }) =>
              provinces.map((province) => {
                if (!province.code) {
                  throw new ShippingReadError("incomplete")
                }
                return shippingCountry(code) + "-" + province.code
              })
            )
            .sort()
          const entry = {
            ...(regions.length ? { regions } : {}),
            profileId: id,
            profileName: first.name,
            locationGroupId,
            id: zone.id,
            name: zone.name,
            countries: zone.countries.map(({ code }) => shippingCountry(code)),
            rates: methods.flatMap(toRate)
          }
          for (const key of [zoneKey(entry), ...methods.map((m) => m.id)]) {
            if (ids.has(key)) {
              throw new FreeShippingChangedError()
            }
            ids.add(key)
          }
          zones.push(entry)
        }
        cursor = nextShippingPage(group.pageInfo, cursors)
      } while (cursor)
    }
  }
  return zones
}

const profileUpdateMutation = `#graphql
  mutation RewardsProfileUpdate($id: ID!, $profile: DeliveryProfileInput!) {
    deliveryProfileUpdate(id: $id, profile: $profile) {
      userErrors {
        message
      }
    }
  }
`

type ProfileUpdateData = { deliveryProfileUpdate: { userErrors: { message: string }[] } }

export async function updateProfiles(query: AdminQuery, profiles: ReadonlyMap<string, ProfileInput>) {
  for (const [id, profile] of profiles) {
    await requireProfiles(query)
    const { deliveryProfileUpdate } = await request<ProfileUpdateData>(query, profileUpdateMutation, { id, profile })
    assertNoUserErrors(deliveryProfileUpdate.userErrors)
  }
}
