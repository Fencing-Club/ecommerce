import { type AdminQuery, numericId, request } from "./adminApi"
import { nextShippingPage } from "./rewardsShipping"
import type { Money, ProductRates, Zone } from "./storeFacts"

type Profile = { id: string; name: string; version: number; groups: Zone[][] }
type Page = { hasNextPage: boolean; endCursor: string | null }
type Items = {
  pageInfo: Page
  edges: { cursor: string; node: { product: { id: string }; variants: { pageInfo: Page; nodes: { id: string }[] } } }[]
}
type Result = {
  deliveryProfile: {
    id: string
    version: number
    sellingPlanGroups: { nodes: { id: string }[] }
    profileItems: Items
  } | null
}

const membership = `#graphql
query StoreFactsMembership($id:ID!,$after:String,$size:Int!,$variant:String){
 deliveryProfile(id:$id){
  id version sellingPlanGroups(first:1){nodes{id}}
  profileItems(first:$size,after:$after){
   pageInfo{hasNextPage endCursor}
   edges{cursor node{product{id} variants(first:50,after:$variant){pageInfo{hasNextPage endCursor} nodes{id}}}}
  }
 }
}`

/** One price must apply from every origin, without a region, weight, cart, currency or service assumption. */
function countryPrices(groups: Zone[][], shared: Set<string>) {
  const prices: Record<string, Money> = {}
  const countries = new Set(groups[0]?.flatMap((z) => z.countries))
  for (const country of countries) {
    if (shared.has(country)) {
      continue
    }
    let price: Money | undefined
    for (const group of groups) {
      const [zone, ...others] = group.filter((z) => z.countries.includes(country))
      const rate = zone?.rates.find((r) => !r.minOrder && !r.maxOrder && !r.weight)
      if (
        !zone?.verified ||
        zone.withheld ||
        zone.regions?.length ||
        others.length ||
        !rate ||
        (price && (price.currencyCode !== rate.currencyCode || Number(price.amount) !== Number(rate.amount)))
      ) {
        price = undefined
        break
      }
      price = { amount: rate.amount, currencyCode: rate.currencyCode }
    }
    if (price) {
      prices[country] = price
    }
  }
  return prices
}

// This index travels with the shop metafield. Bound both the data and the number of Admin requests.
// Skip the entire index on overflow so no unobserved variant is assigned a default profile.
const maxMembershipReads = 12
const maxIndexedVariants = 1000
const maxIndexBytes = 48000

export async function profilePrices(
  query: AdminQuery,
  profiles: Profile[],
  zones: Zone[]
): Promise<ProductRates | undefined> {
  const shared = new Set(zones.flatMap((z) => (z.withheld ? [] : z.countries)))
  const result: ProductRates = { byVariant: {}, profiles: {} }
  let reads = 0
  let variants = 0
  for (const profile of profiles) {
    const countries = countryPrices(profile.groups, shared)
    if (!Object.keys(countries).length) {
      continue
    }
    const key = numericId(profile.id)
    if (!/^\d+$/.test(key) || !profile.name || result.profiles[key]) {
      return
    }
    const read = async (after: string | null, variant: string | null) => {
      if (++reads > maxMembershipReads) {
        return
      }
      const { deliveryProfile } = await request<Result>(query, membership, {
        id: profile.id,
        after,
        variant,
        size: variant ? 1 : 10
      })
      if (deliveryProfile?.id !== profile.id || deliveryProfile.version !== profile.version) {
        throw new Error("Shipping profile changed")
      }
      if (deliveryProfile.sellingPlanGroups?.nodes.length !== 0) {
        return
      }
      return deliveryProfile.profileItems
    }
    let after: string | null = null
    const seen = new Set<string>()
    const start = variants
    do {
      const items: Items | undefined = await read(after, null)
      if (!items) {
        return
      }
      let previous: string | null = after
      for (const { node, cursor } of items.edges) {
        if (!cursor || !node.product.id || !node.variants.nodes.length) {
          return
        }
        let page = node.variants
        const cursors = new Set<string>()
        for (;;) {
          for (const variant of page.nodes) {
            const id = numericId(variant.id)
            if (!/^\d+$/.test(id) || result.byVariant[id] || ++variants > maxIndexedVariants) {
              return
            }
            result.byVariant[id] = key
          }
          const more = nextShippingPage(page.pageInfo, cursors)
          if (!more) {
            break
          }
          const extra = await read(previous, more)
          const edge = extra?.edges[0]
          if (
            !edge ||
            edge.cursor !== cursor ||
            edge.node.product.id !== node.product.id ||
            !edge.node.variants.nodes.length
          ) {
            return
          }
          page = edge.node.variants
        }
        previous = cursor
      }
      after = nextShippingPage(items.pageInfo, seen)
      if (after && after !== previous) {
        return
      }
    } while (after)
    if (variants > start) {
      result.profiles[key] = { name: profile.name, countries }
    }
  }
  if (variants && new TextEncoder().encode(JSON.stringify(result)).length <= maxIndexBytes) {
    return result
  }
}
