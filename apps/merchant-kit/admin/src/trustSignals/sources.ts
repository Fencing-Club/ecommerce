import { numericId, request, type AdminQuery } from "../../../shared/adminApi"
import { shippingModel } from "../../../shared/shippingModel"
import type { Translate } from "../../../shared/translate"
import { scalarTypes, fieldPath, pathsIn, type SignalKind } from "../../../shared/trustBindings"
import type { TrustSignal, TrustSignalIcon } from "../../../shared/trustSignals"
import { blankSignal } from "./signalRules"

export const presetIcons: Record<SignalKind, TrustSignalIcon | null> = {
  "shipping-and-arrival": "truck",
  "ship-from": "package-check",
  "local-delivery": "truck",
  pickup: "store",
  returns: "rotate-ccw",
  "free-shipping": "truck",
  "secure-checkout": "shield-check",
  "payment-methods": "credit-card",
  guarantee: "badge-check",
  custom: null
}

export function preset(id: string, kind: SignalKind, t: Translate, hasPolicy: boolean): TrustSignal {
  const signal = blankSignal(id)
  if (kind === "custom") {
    return { ...signal, kind }
  }
  const name = t("dynamic.names." + kind)
  return {
    ...signal,
    kind,
    name,
    icon: presetIcons[kind],
    text: kind === "guarantee" ? "" : t("dynamic.words." + kind),
    detail: ["shipping-and-arrival", "local-delivery", "pickup"].includes(kind) ? t("dynamic.detail." + kind) : "",
    link: kind === "local-delivery" && hasPolicy ? "/policies/shipping-policy" : "",
    places: kind === "payment-methods" ? ["cart"] : ["product"],
    ...(kind === "shipping-and-arrival" ? { autoCountdown: true, dispatchOnly: true } : {}),
    ...(kind === "pickup" ? { pickupDetails: true } : {})
  }
}

export type LocationSource = {
  id: string
  name: string
  address: { city: string | null; provinceCode: string | null }
  isActive: boolean
  fulfillsOnlineOrders: boolean
}
export type FieldSource = {
  name: string
  namespace: string
  key: string
  type: { name: string }
  access: { storefront: string }
}
export type VariantSource = {
  id: string
  title: string
  displayName: string
  availableForSale: boolean
  inventoryPolicy: string
  inventoryQuantity: number | null
  product: { id: string; title: string; vendor: string; featuredMedia?: { preview?: { image?: { url: string } } } }
  deliveryProfile?: { default: boolean } | null
  image?: { url: string } | null
}
type Page<T> = { nodes: T[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } }

type StorePage = { title: string; handle: string; isPublished: boolean }
export async function publishedPages(query: AdminQuery, search: string, after: string | null) {
  const title = search.trim().replace(/["\\]/g, "\\$&")
  const { pages } = await request<{ pages: Page<StorePage> }>(
    query,
    `#graphql
    query TrustPages($search:String!, $after:String) {
      pages(first:20,after:$after,query:$search,sortKey:TITLE) {
        nodes { title handle isPublished }
        pageInfo { hasNextPage endCursor }
      }
    }`,
    { search: "published_status:published" + (title ? ' title:"' + title + '"' : ""), after }
  )
  return { ...pages, nodes: pages.nodes.filter((page) => page.isPublished && page.handle) }
}

export async function locations(query: AdminQuery) {
  const rows: LocationSource[] = []
  let after: string | null = null
  do {
    const page: { locations: Page<LocationSource> } = await request(
      query,
      `#graphql
   query TrustLocations($after:String){locations(first:100,after:$after){nodes{id name isActive fulfillsOnlineOrders address{city provinceCode}} pageInfo{hasNextPage endCursor}}}`,
      { after }
    )
    rows.push(...page.locations.nodes.filter((item) => item.isActive))
    after = page.locations.pageInfo.hasNextPage ? page.locations.pageInfo.endCursor : null
  } while (after)
  return rows
}
export async function variants(query: AdminQuery, search: string, after: string | null) {
  const { productVariants } = await request<{ productVariants: Page<VariantSource> }>(
    query,
    `#graphql
 query TrustVariants($search:String,$after:String,$profiles:Boolean!){
 productVariants(first:20,query:$search,after:$after){
 nodes{id title displayName availableForSale inventoryPolicy inventoryQuantity deliveryProfile @include(if:$profiles){default} image{url(transform:{maxWidth:160})} product{id title vendor featuredMedia{preview{image{url(transform:{maxWidth:160})}}}}}
 pageInfo{hasNextPage endCursor}}}`,
    { search: search.trim() || null, after, profiles: (await shippingModel(query)) === "profiles" }
  )
  return productVariants
}
export async function fields(query: AdminQuery, variant: boolean) {
  const rows: FieldSource[] = []
  let after: string | null = null
  do {
    const page: { metafieldDefinitions: Page<FieldSource> } = await request(
      query,
      `#graphql
  query TrustFields($owner:MetafieldOwnerType!,$after:String){
   metafieldDefinitions(ownerType:$owner,first:100,after:$after){
    nodes{name namespace key type{name} access{storefront}} pageInfo{hasNextPage endCursor}
   }
  }`,
      { owner: variant ? "PRODUCTVARIANT" : "PRODUCT", after }
    )
    rows.push(
      ...page.metafieldDefinitions.nodes.filter(
        (field) =>
          field.access.storefront === "PUBLIC_READ" &&
          scalarTypes.includes(field.type.name) &&
          fieldPath(liquidPath(field, variant))
      )
    )
    after = page.metafieldDefinitions.pageInfo.hasNextPage ? page.metafieldDefinitions.pageInfo.endCursor : null
  } while (after)
  return rows
}
export const liquidPath = (item: FieldSource, variant: boolean) =>
  "product." +
  (variant ? "selected_or_first_available_variant." : "") +
  "metafields." +
  item.namespace +
  "." +
  item.key +
  ".value"
export const fieldKeys = (signals: readonly TrustSignal[]) => [
  ...new Set(
    signals.flatMap((signal) =>
      [signal, ...Object.values(signal.translations)].flatMap((s) =>
        pathsIn(s.text + " " + s.detail).filter((path) => fieldPath(path))
      )
    )
  )
]

export async function sampleFields(query: AdminQuery, variant: VariantSource, keys: string[]) {
  const result: Record<string, string> = {}
  await Promise.all(
    keys.slice(0, 32).map(async (path) => {
      const identifier = fieldPath(path)
      if (!identifier) {
        return
      }
      const { namespace, key, ownerType } = identifier
      type Sample = { metafieldDefinition: FieldSource | null; node: { metafield: { value: string } | null } | null }
      const { metafieldDefinition: definition, node } = await request<Sample>(
        query,
        `#graphql
   query TrustSample($identifier:MetafieldDefinitionIdentifierInput!,$id:ID!,$namespace:String!,$key:String!){
    metafieldDefinition(identifier:$identifier){type{name} access{storefront}}
    node(id:$id){... on HasMetafields {metafield(namespace:$namespace,key:$key){value}}}
   }`,
        { identifier, id: ownerType === "PRODUCT" ? variant.product.id : variant.id, namespace, key }
      )
      if (
        node?.metafield?.value?.trim() &&
        definition?.access?.storefront === "PUBLIC_READ" &&
        scalarTypes.includes(definition.type.name)
      ) {
        result[path] = node.metafield.value
      }
    })
  )
  return result
}

export function originName(signal: TrustSignal, variant: VariantSource, locationList: LocationSource[]) {
  const match = signal.origins?.filter((row) => row.variants.includes(numericId(variant.id)))
  const origin = match?.length === 1 ? match[0] : undefined
  const location = locationList.find((item) => numericId(item.id) === origin?.location && item.fulfillsOnlineOrders)
  if (!location || !origin) {
    return undefined
  }
  if (origin.display === "name") {
    return location.name
  }
  if (!location.address.city) {
    return undefined
  }
  return origin.display === "region"
    ? [location.address.city, location.address.provinceCode].filter(Boolean).join(", ")
    : location.address.city
}
