import { type AdminQuery, request } from "./adminApi"
import { isAmountPack, offerCovers, type OfferScope, type Pack } from "./offer"
import type { LiveOffer } from "./storefrontOffers"

/**
 * A product an offer covers, with the collections it's in that any live offer names, and its lowest variant price in
 * the store's currency.
 */
export type Member = {
  template?: string
  url?: string | null
  id: string
  title: string
  price: number
  collectionIds: ReadonlySet<string>
}

/** A product that more than one live offer covers, with those offers newest first. Product pages show the first. */
export type Conflict = { product: Member; offers: LiveOffer[] }

/** Products read per request, and at most in all, so a big catalog doesn't use up the store's API limit. */
const pageSize = 100
export const maxMembers = 2000

type MemberNode = { id: string; title: string; priceRangeV2?: { minVariantPrice: { amount: string } } } & Record<
  string,
  unknown
>

/**
 * A selection of every product field the check needs: its ID, title, lowest price and, for each collection, whether
 * the product is in it. The collection IDs go in as variables `$c0`, `$c1` and so on.
 */
function memberFields(collectionIds: readonly string[]) {
  const variables = collectionIds.map((_, index) => `$c${index}: ID!`).join(", ")
  const fields = [
    "id",
    "title",
    "templateSuffix onlineStoreUrl",
    "priceRangeV2 { minVariantPrice { amount } }",
    ...collectionIds.map((_, index) => `c${index}: inCollection(id: $c${index})`)
  ]
  const values = Object.fromEntries(collectionIds.map((id, index) => [`c${index}`, id]))
  return { variables, fields: fields.join("\n"), values }
}

function toMember(node: MemberNode, collectionIds: readonly string[]): Member {
  return {
    id: node.id,
    title: node.title,
    template:
      typeof node.templateSuffix === "string" && node.templateSuffix ? "product." + node.templateSuffix : "product",
    url: typeof node.onlineStoreUrl === "string" ? node.onlineStoreUrl : null,
    price: Number(node.priceRangeV2?.minVariantPrice.amount ?? Number.NaN),
    collectionIds: new Set(collectionIds.filter((_, index) => node[`c${index}`] === true))
  }
}

type CollectionPage = {
  collection: {
    products: { pageInfo: { hasNextPage: boolean; endCursor: string | null }; nodes: MemberNode[] }
  } | null
}

type PickedPage = { nodes: (MemberNode | null)[] }

/** Every collection the offers include or exclude: the ones whose members decide which offers cover a product. */
export const scopeCollections = (scopes: readonly OfferScope[]) => [
  ...new Set(scopes.flatMap((scope) => [...scope.includeCollectionIds, ...scope.excludeCollectionIds]))
]

/**
 * Reads every product the `scopes` include, by collection and by pick, with which of `collectionIds` each is in.
 * Stops paging at `maxMembers` products, so in a very big catalog it can miss some.
 */
export async function fetchMembers(
  query: AdminQuery,
  scopes: readonly OfferScope[],
  collectionIds: readonly string[]
): Promise<Member[]> {
  const { variables, fields, values } = memberFields(collectionIds)
  const params = variables ? `, ${variables}` : ""
  const members = new Map<string, Member>()

  const collectionQuery = `#graphql
    query OfferCollectionMembers($id: ID!, $after: String${params}) {
      collection(id: $id) {
        products(first: ${pageSize}, after: $after) {
          pageInfo { hasNextPage endCursor }
          nodes { ${fields} }
        }
      }
    }
  `
  const included = new Set(scopes.flatMap((scope) => scope.includeCollectionIds))
  for (const id of included) {
    const seen = new Set<string>()
    let after: string | null = null
    do {
      const page: CollectionPage = await request<CollectionPage>(query, collectionQuery, { id, after, ...values })
      if (!page.collection) {
        throw new Error("Missing collection during product check")
      }
      for (const node of page.collection.products.nodes) {
        members.set(node.id, toMember(node, collectionIds))
        if (members.size >= maxMembers) {
          return [...members.values()]
        }
      }
      const info = page.collection?.products.pageInfo
      if (info?.hasNextPage && (!info.endCursor || seen.has(info.endCursor))) {
        throw new Error("Missing product cursor")
      }
      after = info?.hasNextPage && members.size < maxMembers ? info.endCursor : null
      if (after) {
        seen.add(after)
      }
    } while (after)
  }

  const pickedQuery = `#graphql
    query OfferPickedMembers($ids: [ID!]!${params}) {
      nodes(ids: $ids) {
        ... on Product { ${fields} }
      }
    }
  `
  const picked = [...new Set(scopes.flatMap((scope) => scope.includeProductIds))].filter((id) => !members.has(id))
  for (let start = 0; start < picked.length; start += pageSize) {
    const page = await request<PickedPage>(query, pickedQuery, {
      ids: picked.slice(start, start + pageSize),
      ...values
    })
    if (page.nodes.length !== picked.slice(start, start + pageSize).length || page.nodes.some((node) => !node)) {
      throw new Error("Missing product during product check")
    }
    for (const node of page.nodes) {
      if (node?.id) {
        members.set(node.id, toMember(node, collectionIds))
        if (members.size >= maxMembers) {
          return [...members.values()]
        }
      }
    }
  }
  return [...members.values()]
}

/** The products more than one live offer covers, by the function's own rule. `offers` comes newest first. */
export function conflicts(offers: readonly LiveOffer[], members: readonly Member[]): Conflict[] {
  return members.flatMap((product) => {
    const covering = offers.filter(({ offer }) => offerCovers(offer, product.id, product.collectionIds))
    // An offer that ends before another starts never competes with it, as with a sale that replaces a regular offer.
    const competing = covering.filter((live) =>
      covering.some((other) => other !== live && datesMeet(live.discount, other.discount))
    )
    return competing.length > 1 ? [{ product, offers: competing }] : []
  })
}

type Dates = { startsAt: string; endsAt: string | null }

/** Whether two discounts run at the same time at some point. A discount without an end runs on for good. */
export function datesMeet(a: Dates, b: Dates) {
  const end = ({ endsAt }: Dates) => (endsAt ? Date.parse(endsAt) : Number.POSITIVE_INFINITY)
  return Date.parse(a.startsAt) < end(b) && Date.parse(b.startsAt) < end(a)
}

/**
 * Takes `products` out of `drop`, so of the two offers only `keep` covers them, and gives `drop`'s new scope:
 * - A product `drop` picked comes off its list.
 * - A product in a collection `keep` includes takes that whole collection out of `drop`, when every product of it that
 *   `drop` covers is one `keep` covers too. Products added to the collection later then stay with `keep`.
 * - Any other product goes on `drop`'s excluded products.
 *
 * `members` holds every product `drop` covers, with its collections.
 */
export function resolveConflict(
  keep: OfferScope,
  drop: OfferScope,
  products: readonly Member[],
  members: readonly Member[]
): OfferScope {
  const productIds = new Set(products.map(({ id }) => id))
  const covered = members.filter(({ id, collectionIds }) => offerCovers(drop, id, collectionIds))
  const keepCovers = ({ id, collectionIds }: Member) => offerCovers(keep, id, collectionIds)
  const wholeCollections = keep.includeCollectionIds.filter((collectionId) =>
    covered.filter(({ collectionIds }) => collectionIds.has(collectionId)).every(keepCovers)
  )

  const scope = {
    ...drop,
    includeProductIds: drop.includeProductIds.filter((id) => !productIds.has(id)),
    excludeCollectionIds: [...drop.excludeCollectionIds],
    excludeProductIds: [...drop.excludeProductIds]
  }
  for (const product of products) {
    if (!offerCovers(scope, product.id, product.collectionIds)) {
      continue
    }
    const collectionId = wholeCollections.find((id) => product.collectionIds.has(id))
    if (collectionId) {
      scope.excludeCollectionIds.push(collectionId)
    } else {
      scope.excludeProductIds.push(product.id)
    }
  }
  return scope
}

/** Each pack, by quantity, whose amount off is at least the price of some products, with those products. */
export function freePacks(packs: readonly Pack[], products: readonly Member[]) {
  return [...packs]
    .sort((a, b) => a.quantity - b.quantity)
    .flatMap((pack) => {
      const free = isAmountPack(pack) ? products.filter(({ price }) => price <= pack.amount) : []
      return free.length > 0 ? [{ pack, products: free }] : []
    })
}
