import { type AdminQuery, assertNoUserErrors, request } from "./adminApi"
import {
  deliveryConfig,
  discountConfig,
  type FreeShippingSettings,
  type GiftSettings,
  type GiftStock,
  inStock,
  type OfferedGifts,
  parseRewardsSettings,
  type RewardsSettings,
  type StorefrontCollection,
  type StorefrontRewards,
  type Tier,
  tiersHaveDates,
  toStorefrontRewards,
  validationConfig,
  withinDates
} from "./rewards"
import { parseValidationConfig } from "./rewardsCheckout"
import {
  type FreeShippingForm,
  freeShippingZones,
  planActive,
  planFreeShipping,
  type ProfileInput,
  type Rate,
  ratesFingerprint,
  savedRateIds,
  type Zone
} from "./rewardsShipping"

/**
 * Rewards in the Admin API: reading the store's rewards, saving them, and rebuilding the storefront copy. The Rewards
 * page and the sync Worker share it. See docs/rewards.md.
 */

export const rewardsSettingsMetafield = { namespace: "$app", key: "rewards-settings" } as const
export const storefrontRewardsMetafield = { namespace: "$app", key: "storefront-rewards" } as const

/** The key of each Rewards function's settings, on its discount, validation or delivery customization. */
const configurationKey = "rewards-configuration"

/** What checkout and the admin call each Rewards function's owner. Shoppers see the discount's at checkout. */
const titles = { discount: "Rewards", validation: "Rewards checkout rule", delivery: "Rewards free shipping rule" }

/** Products a product gift can show and check: its photo, stock, cost and whether the Online Store sells it. */
export type GiftProduct = {
  variantId: string
  productId: string
  handle: string
  productTitle: string
  variantTitle: string
  image: string | null
  price: number
  cost: number | null
  availableForSale: boolean
  /** Units in stock, or null when Shopify doesn't track the variant's stock. */
  inventory: number | null
  onlineStore: boolean
}

export type RewardsShop = {
  id: string
  currency: string
  timeZone: string
  /** The other currencies the store sells in, which tiers can have amounts of their own in. */
  otherCurrencies: string[]
}

/** The Rewards discount, validation and delivery customization, when they exist, with the functions' settings. */
export type RewardsCheckout = {
  discount: { id: string; status: "ACTIVE" | "EXPIRED" | "SCHEDULED"; startsAt: string; config: unknown } | null
  validation: { id: string; enabled: boolean; config: unknown } | null
  delivery: { id: string; enabled: boolean } | null
}

/** Reads the custom gifts' stock: the Worker from its database, the page through the Worker. */
export type ReadStock = () => Promise<GiftStock>

export type RewardsState = {
  shop: RewardsShop
  settings: RewardsSettings
  /** The storefront copy as the store has it now. */
  copy: unknown
  checkout: RewardsCheckout
  zones: Zone[]
  /** Each product gift's variant, by its global ID, while it exists. */
  products: Map<string, GiftProduct>
  /** The collections that decide what counts toward tiers, by global ID, while they exist. */
  collections: Map<string, StorefrontCollection>
  stock: GiftStock
}

/** What writing checkout's gift settings needs. */
export type GiftsCheckoutState = Pick<RewardsState, "shop" | "settings" | "checkout" | "products" | "stock">

const shopQuery = `#graphql
  query RewardsShop {
    shop {
      id
      currencyCode
      ianaTimezone
      enabledPresentmentCurrencies
      settings: metafield(namespace: "$app", key: "rewards-settings") {
        jsonValue
      }
      copy: metafield(namespace: "$app", key: "storefront-rewards") {
        jsonValue
      }
    }
    validations(first: 25) {
      nodes {
        id
        enabled
        rewards: metafield(namespace: "$app", key: "rewards-configuration") {
          id
          jsonValue
        }
      }
    }
    deliveryCustomizations(first: 25) {
      nodes {
        id
        enabled
        rewards: metafield(namespace: "$app", key: "rewards-configuration") {
          id
        }
      }
    }
  }
`

type Owned = { id: string; enabled: boolean; rewards: { id: string; jsonValue?: unknown } | null }

type ShopData = {
  shop: {
    id: string
    currencyCode: string
    ianaTimezone: string
    enabledPresentmentCurrencies: string[]
    settings: { jsonValue: unknown } | null
    copy: { jsonValue: unknown } | null
  }
  validations: { nodes: Owned[] }
  deliveryCustomizations: { nodes: Owned[] }
}

const discountsQuery = `#graphql
  query RewardsDiscount($after: String) {
    discountNodes(first: 100, after: $after, query: "method:automatic AND type:app") {
      pageInfo {
        hasNextPage
        endCursor
      }
      nodes {
        id
        rewards: metafield(namespace: "$app", key: "rewards-configuration") {
          id
          jsonValue
        }
        discount {
          ... on DiscountAutomaticApp {
            status
            startsAt
          }
        }
      }
    }
  }
`

type DiscountsData = {
  discountNodes: {
    pageInfo: { hasNextPage: boolean; endCursor: string | null }
    nodes: {
      id: string
      rewards: { id: string; jsonValue: unknown } | null
      discount: { status?: "ACTIVE" | "EXPIRED" | "SCHEDULED"; startsAt?: string }
    }[]
  }
}

/** The Rewards discount: the app's automatic discount that carries the Rewards settings. */
async function fetchDiscount(query: AdminQuery): Promise<RewardsCheckout["discount"]> {
  let after: string | null = null
  do {
    const { discountNodes }: DiscountsData = await request<DiscountsData>(query, discountsQuery, { after })
    const found = discountNodes.nodes.find(({ rewards }) => rewards)
    if (found?.discount.status && found.discount.startsAt) {
      const { status, startsAt } = found.discount
      return { id: found.id, status, startsAt, config: found.rewards?.jsonValue ?? null }
    }
    after = discountNodes.pageInfo.hasNextPage ? discountNodes.pageInfo.endCursor : null
  } while (after)
  return null
}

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
  query RewardsZones($id: ID!, $after: String) {
    deliveryProfile(id: $id) {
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
                code {
                  countryCode
                  restOfWorld
                }
              }
            }
            methodDefinitions(first: 15, type: MERCHANT) {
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
    profileLocationGroups: {
      locationGroup: { id: string }
      locationGroupZones: {
        pageInfo: { hasNextPage: boolean; endCursor: string | null }
        nodes: {
          zone: {
            id: string
            name: string
            countries: { code: { countryCode: string | null; restOfWorld: boolean } }[]
          }
          methodDefinitions: {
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
      minimum: condition ? Number(condition.conditionCriteria.amount) : null,
      conditionId: condition?.id ?? null
    }
  ]
}

/** Every zone of the store's own shipping profiles, with its fixed-price rates. */
export async function fetchZones(query: AdminQuery): Promise<Zone[]> {
  const profileIds: string[] = []
  let after: string | null = null
  do {
    const { deliveryProfiles }: ProfilesData = await request<ProfilesData>(query, profilesQuery, { after })
    profileIds.push(...deliveryProfiles.nodes.map(({ id }) => id))
    after = deliveryProfiles.pageInfo.hasNextPage ? deliveryProfiles.pageInfo.endCursor : null
  } while (after)

  const zones: Zone[] = []
  for (const profileId of profileIds) {
    let zonesAfter: string | null = null
    do {
      const { deliveryProfile }: ZonesData = await request<ZonesData>(query, zonesQuery, {
        id: profileId,
        after: zonesAfter
      })
      zonesAfter = null
      for (const group of deliveryProfile?.profileLocationGroups ?? []) {
        for (const { zone, methodDefinitions } of group.locationGroupZones.nodes) {
          zones.push({
            profileId,
            locationGroupId: group.locationGroup.id,
            id: zone.id,
            name: zone.name,
            countries: zone.countries.map(({ code }) => (code.restOfWorld ? "*" : (code.countryCode ?? "*"))),
            rates: methodDefinitions.nodes.flatMap(toRate)
          })
        }
        if (group.locationGroupZones.pageInfo.hasNextPage) {
          zonesAfter = group.locationGroupZones.pageInfo.endCursor
        }
      }
    } while (zonesAfter)
  }
  return zones
}

const productsQuery = `#graphql
  query RewardsGiftProducts($ids: [ID!]!) {
    nodes(ids: $ids) {
      ... on ProductVariant {
        id
        title
        price
        availableForSale
        inventoryQuantity
        inventoryItem {
          tracked
          unitCost {
            amount
          }
        }
        product {
          id
          title
          handle
          onlineStoreUrl
          featuredMedia {
            preview {
              image {
                url(transform: { maxWidth: 160, maxHeight: 160 })
              }
            }
          }
        }
      }
    }
  }
`

type ProductsData = {
  nodes: ({
    id?: string
    title?: string
    price?: string
    availableForSale?: boolean
    inventoryQuantity?: number | null
    inventoryItem?: { tracked: boolean; unitCost: { amount: string } | null }
    product?: {
      id: string
      title: string
      handle: string
      onlineStoreUrl: string | null
      featuredMedia: { preview: { image: { url: string } | null } | null } | null
    }
  } | null)[]
}

/** Product gifts' variants by global ID. Deleted ones are missing. */
export async function fetchGiftProducts(query: AdminQuery, variantIds: readonly string[]) {
  const products = new Map<string, GiftProduct>()
  const unique = [...new Set(variantIds)]
  for (let start = 0; start < unique.length; start += 100) {
    const { nodes } = await request<ProductsData>(query, productsQuery, { ids: unique.slice(start, start + 100) })
    for (const node of nodes) {
      if (!node?.id || !node.product || !node.inventoryItem) {
        continue
      }
      products.set(node.id, {
        variantId: node.id,
        productId: node.product.id,
        handle: node.product.handle,
        productTitle: node.product.title,
        variantTitle: node.title ?? "",
        image: node.product.featuredMedia?.preview?.image?.url ?? null,
        price: Number(node.price ?? 0),
        cost: node.inventoryItem.unitCost ? Number(node.inventoryItem.unitCost.amount) : null,
        availableForSale: node.availableForSale ?? false,
        inventory: node.inventoryItem.tracked ? (node.inventoryQuantity ?? 0) : null,
        onlineStore: node.product.onlineStoreUrl !== null
      })
    }
  }
  return products
}

const collectionsQuery = `#graphql
  query RewardsCollections($ids: [ID!]!) {
    nodes(ids: $ids) {
      ... on Collection {
        id
        handle
        title
      }
    }
  }
`

type CollectionsData = { nodes: ({ id?: string; handle?: string; title?: string } | null)[] }

/** Collections by global ID, with their handles and titles. Deleted ones are missing. */
export async function fetchCollections(query: AdminQuery, ids: readonly string[]) {
  const collections = new Map<string, StorefrontCollection>()
  for (let start = 0; start < ids.length; start += 100) {
    const { nodes } = await request<CollectionsData>(query, collectionsQuery, { ids: ids.slice(start, start + 100) })
    for (const node of nodes) {
      if (node?.id && node.handle !== undefined && node.title !== undefined) {
        collections.set(node.id, { id: node.id, handle: node.handle, title: node.title })
      }
    }
  }
  return collections
}

/** Every product gift's variant ID, across every tier. */
const productGiftIds = (gifts: GiftSettings) =>
  gifts.tiers.flatMap((tier) => tier.gifts.flatMap((gift) => (gift.type === "product" ? [gift.variantId] : [])))

/** The app's validation or delivery customization: the one carrying its Rewards settings. */
function owned(nodes: Owned[]) {
  const node = nodes.find(({ rewards }) => rewards)
  return node ? { id: node.id, enabled: node.enabled, config: node.rewards?.jsonValue ?? null } : null
}

const rewardsShop = (shop: ShopData["shop"]): RewardsShop => ({
  id: shop.id,
  currency: shop.currencyCode,
  timeZone: shop.ianaTimezone,
  otherCurrencies: shop.enabledPresentmentCurrencies.filter((currency) => currency !== shop.currencyCode)
})

/** Reads everything the Rewards page and the storefront copy need. */
export async function fetchRewards(query: AdminQuery, readStock: ReadStock): Promise<RewardsState> {
  const [{ shop, validations, deliveryCustomizations }, discount, zones, stock] = await Promise.all([
    request<ShopData>(query, shopQuery),
    fetchDiscount(query),
    fetchZones(query),
    readStock()
  ])
  const settings = parseRewardsSettings(shop.settings?.jsonValue)
  const delivery = owned(deliveryCustomizations.nodes)
  const [products, collections] = await Promise.all([
    fetchGiftProducts(query, productGiftIds(settings.gifts)),
    fetchCollections(query, settings.gifts.counting?.collectionIds ?? [])
  ])
  return {
    shop: rewardsShop(shop),
    settings,
    copy: shop.copy?.jsonValue ?? null,
    checkout: {
      discount,
      validation: owned(validations.nodes),
      delivery: delivery && { id: delivery.id, enabled: delivery.enabled }
    },
    zones,
    products,
    collections,
    stock
  }
}

/**
 * The gifts checkout gives for a tier: those that are on, for a product, whose product still exists, and for a custom
 * gift, with stock left when it's tracked.
 */
export const offeredGifts =
  (products: ReadonlyMap<string, GiftProduct>, stock: GiftStock) =>
  (tier: Tier): OfferedGifts => ({
    variantIds: tier.gifts.flatMap((gift) =>
      gift.on && gift.type === "product" && products.has(gift.variantId) ? [gift.variantId] : []
    ),
    customGifts: tier.gifts.flatMap((gift) =>
      gift.on && gift.type === "custom" && inStock(gift, stock) ? [gift.name] : []
    )
  })

/** The storefront copy the state calls for. */
export const storefrontCopy = ({
  shop,
  settings,
  checkout,
  zones,
  products,
  collections,
  stock
}: RewardsState): StorefrontRewards =>
  toStorefrontRewards({
    settings,
    currency: shop.currency,
    freeShippingZones: freeShippingZones(zones, settings.freeShipping.rateIds),
    giftsAtCheckout: checkout.discount !== null && checkout.discount.status !== "EXPIRED",
    handles: new Map([...products].map(([id, product]) => [id, product.handle])),
    collections,
    stock
  })

const metafieldsSetMutation = `#graphql
  mutation RewardsMetafieldsSet($metafields: [MetafieldsSetInput!]!) {
    metafieldsSet(metafields: $metafields) {
      userErrors {
        message
      }
    }
  }
`

type MetafieldsSetData = { metafieldsSet: { userErrors: { message: string }[] } }

/** Writes JSON shop metafields in the app's namespace. */
async function setShopJson(
  query: AdminQuery,
  shopId: string,
  entries: { metafield: { namespace: string; key: string }; value: unknown }[]
) {
  const { metafieldsSet } = await request<MetafieldsSetData>(query, metafieldsSetMutation, {
    metafields: entries.map(({ metafield, value }) => ({
      ownerId: shopId,
      ...metafield,
      type: "json",
      value: JSON.stringify(value)
    }))
  })
  assertNoUserErrors(metafieldsSet.userErrors)
}

/**
 * Rebuilds the storefront copy and writes it when it changed. The page runs this when it opens and after each save,
 * and the sync Worker when a discount or shipping profile changes, when a custom gift runs out or comes back, and once
 * a day.
 */
export async function syncStorefrontRewards(query: AdminQuery, state: RewardsState) {
  const copy = storefrontCopy(state)
  if (JSON.stringify(state.copy) !== JSON.stringify(copy)) {
    await setShopJson(query, state.shop.id, [{ metafield: storefrontRewardsMetafield, value: copy }])
  }
  return copy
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

async function updateProfiles(query: AdminQuery, profiles: ReadonlyMap<string, ProfileInput>) {
  for (const [id, profile] of profiles) {
    const { deliveryProfileUpdate } = await request<ProfileUpdateData>(query, profileUpdateMutation, { id, profile })
    assertNoUserErrors(deliveryProfileUpdate.userErrors)
  }
}

/** Free shipping's rates were changed in the shipping settings while the page was open. */
export class FreeShippingChangedError extends Error {}

/** A store limit stopped a save. The page gives each its own message. */
export class StoreLimitError extends Error {
  constructor(readonly limit: "automaticDiscounts" | "deliveryCustomizations") {
    super(limit)
  }
}

type UserError = { message: string; code?: string | null }

/** Throws a store limit's own error, or Shopify's messages. */
function assertNoErrors(userErrors: readonly UserError[], limits: Record<string, StoreLimitError["limit"]> = {}) {
  const limit = userErrors.find(({ code }) => code && limits[code])
  if (limit?.code) {
    throw new StoreLimitError(limits[limit.code])
  }
  assertNoUserErrors(userErrors)
}

const deliveryCreateMutation = `#graphql
  mutation RewardsDeliveryCreate($input: DeliveryCustomizationInput!) {
    deliveryCustomizationCreate(deliveryCustomization: $input) {
      deliveryCustomization {
        id
      }
      userErrors {
        message
        code
      }
    }
  }
`

const deliveryUpdateMutation = `#graphql
  mutation RewardsDeliveryUpdate($id: ID!, $input: DeliveryCustomizationInput!) {
    deliveryCustomizationUpdate(id: $id, deliveryCustomization: $input) {
      userErrors {
        message
        code
      }
    }
  }
`

const deliveryDeleteMutation = `#graphql
  mutation RewardsDeliveryDelete($id: ID!) {
    deliveryCustomizationDelete(id: $id) {
      userErrors {
        message
        code
      }
    }
  }
`

type DeliveryCreateData = {
  deliveryCustomizationCreate: { deliveryCustomization: { id: string } | null; userErrors: UserError[] }
}
type DeliveryUpdateData = { deliveryCustomizationUpdate: { userErrors: UserError[] } }
type DeliveryDeleteData = { deliveryCustomizationDelete: { userErrors: UserError[] } }

const deliveryLimits = { MAXIMUM_ACTIVE_DELIVERY_CUSTOMIZATIONS: "deliveryCustomizations" } as const

/** Writes free shipping's customer rule, making the delivery customization when it's missing. */
async function writeDeliveryRule(query: AdminQuery, existing: RewardsCheckout["delivery"], config: unknown) {
  const input = {
    title: titles.delivery,
    enabled: true,
    metafields: [{ namespace: "$app", key: configurationKey, type: "json", value: JSON.stringify(config) }]
  }
  if (existing) {
    const { deliveryCustomizationUpdate } = await request<DeliveryUpdateData>(query, deliveryUpdateMutation, {
      id: existing.id,
      input
    })
    assertNoErrors(deliveryCustomizationUpdate.userErrors, deliveryLimits)
    return
  }
  const { deliveryCustomizationCreate } = await request<DeliveryCreateData>(query, deliveryCreateMutation, {
    input: { ...input, functionHandle: "rewards-delivery" }
  })
  assertNoErrors(deliveryCustomizationCreate.userErrors, deliveryLimits)
}

async function deleteDeliveryRule(query: AdminQuery, existing: RewardsCheckout["delivery"]) {
  if (existing) {
    const { deliveryCustomizationDelete } = await request<DeliveryDeleteData>(query, deliveryDeleteMutation, {
      id: existing.id
    })
    assertNoUserErrors(deliveryCustomizationDelete.userErrors)
  }
}

export type FreeShippingSave = {
  settings: FreeShippingSettings
  form: FreeShippingForm
  /** Found rates the page takes over, and found rates to turn off. */
  takeOver?: readonly string[]
  turnOff?: readonly string[]
  /** The rates as the page read them, so the save stops when they changed since. */
  fingerprint: string
}

/**
 * Saves free shipping: its customer rule first, then the rates, so a rule that can't save leaves the rates as they
 * were and never lets everyone have free shipping. Stops without writing when the rates changed in the shipping
 * settings since the page read them. Gives the settings to keep, with the rates the page now manages.
 */
export async function saveFreeShipping(
  query: AdminQuery,
  state: RewardsState,
  save: FreeShippingSave,
  now = Date.now()
): Promise<FreeShippingSettings> {
  const zones = await fetchZones(query)
  if (ratesFingerprint(zones, state.settings.freeShipping.rateIds) !== save.fingerprint) {
    throw new FreeShippingChangedError()
  }
  const { settings, form } = save
  const rateIds = [...new Set([...settings.rateIds, ...(save.takeOver ?? [])])]
  const rule = settings.on ? deliveryConfig(settings, form.name) : null
  const previousRule = state.checkout.delivery
  if (rule) {
    await writeDeliveryRule(query, previousRule, rule)
  }
  try {
    await updateProfiles(
      query,
      planFreeShipping(zones, {
        form,
        active: settings.on && withinDates(settings, now),
        currency: state.shop.currency,
        rateIds,
        turnOff: save.turnOff
      })
    )
  } catch (error) {
    // A rule saved with a new rate name would let the old rate through, so it goes back to the old name.
    const before = deliveryConfig(state.settings.freeShipping, readName(state))
    if (rule && previousRule && before) {
      await writeDeliveryRule(query, previousRule, before).catch(() => undefined)
    }
    throw error
  }
  if (!rule) {
    await deleteDeliveryRule(query, previousRule)
  }
  const saved = await fetchZones(query)
  return { ...settings, rateIds: form.zones.length > 0 ? savedRateIds(saved, form, rateIds) : [] }
}

/** The name the managed rates have now. */
const readName = (state: RewardsState) =>
  state.zones.flatMap((zone) => zone.rates).find((rate) => state.settings.freeShipping.rateIds.includes(rate.id))
    ?.name ?? ""

const discountCreateMutation = `#graphql
  mutation RewardsDiscountCreate($input: DiscountAutomaticAppInput!) {
    discountAutomaticAppCreate(automaticAppDiscount: $input) {
      userErrors {
        message
        code
      }
    }
  }
`

const discountUpdateMutation = `#graphql
  mutation RewardsDiscountUpdate($id: ID!, $input: DiscountAutomaticAppInput!) {
    discountAutomaticAppUpdate(id: $id, automaticAppDiscount: $input) {
      userErrors {
        message
        code
      }
    }
  }
`

const discountDeactivateMutation = `#graphql
  mutation RewardsDiscountDeactivate($id: ID!) {
    discountAutomaticDeactivate(id: $id) {
      userErrors {
        message
        code
      }
    }
  }
`

const discountDeleteMutation = `#graphql
  mutation RewardsDiscountDelete($id: ID!) {
    discountAutomaticDelete(id: $id) {
      userErrors {
        message
        code
      }
    }
  }
`

type DiscountData<Name extends string> = Record<Name, { userErrors: UserError[] }>

const discountLimits = { MAX_APP_DISCOUNTS: "automaticDiscounts", EXCEEDED_MAX: "automaticDiscounts" } as const

const validationCreateMutation = `#graphql
  mutation RewardsValidationCreate($input: ValidationCreateInput!) {
    validationCreate(validation: $input) {
      userErrors {
        message
        code
      }
    }
  }
`

const validationUpdateMutation = `#graphql
  mutation RewardsValidationUpdate($id: ID!, $input: ValidationUpdateInput!) {
    validationUpdate(id: $id, validation: $input) {
      userErrors {
        message
        code
      }
    }
  }
`

const validationDeleteMutation = `#graphql
  mutation RewardsValidationDelete($id: ID!) {
    validationDelete(id: $id) {
      userErrors {
        message
        code
      }
    }
  }
`

const configMetafield = (config: unknown) => [
  { namespace: "$app", key: configurationKey, type: "json", value: JSON.stringify(config) }
]

/** Runs a mutation whose payload has user errors, and throws with them. */
async function mutate<Name extends string>(
  query: AdminQuery,
  document: string,
  name: Name,
  variables: Record<string, unknown>,
  limits: Record<string, StoreLimitError["limit"]> = {}
) {
  const data = await request<DiscountData<Name>>(query, document, variables)
  assertNoErrors(data[name].userErrors, limits)
}

/**
 * Saves gifts to checkout: the Rewards discount and the checkout rule, from the gift settings. Both exist while a
 * tier does. Turning gifts off deactivates the discount, and the checkout rule then stops any gift left in a cart.
 */
export async function saveGifts(query: AdminQuery, state: RewardsState, gifts: GiftSettings, now = Date.now()) {
  const { discount, validation } = state.checkout
  if (gifts.tiers.length === 0) {
    if (discount) {
      await mutate(query, discountDeleteMutation, "discountAutomaticDelete", { id: discount.id })
    }
    if (validation) {
      await mutate(query, validationDeleteMutation, "validationDelete", { id: validation.id })
    }
    return
  }
  const { checkRule, discountRule } = giftsCheckoutConfigs({ ...state, settings: { ...state.settings, gifts } }, now)
  if (validation) {
    await mutate(query, validationUpdateMutation, "validationUpdate", {
      id: validation.id,
      input: { metafields: configMetafield(checkRule) }
    })
  } else {
    await mutate(query, validationCreateMutation, "validationCreate", {
      input: {
        functionHandle: "rewards-validation",
        title: titles.validation,
        enable: true,
        blockOnFailure: false,
        metafields: configMetafield(checkRule)
      }
    })
  }
  const input = {
    title: titles.discount,
    combinesWith: { productDiscounts: true, orderDiscounts: true, shippingDiscounts: true },
    discountClasses: ["PRODUCT"],
    metafields: configMetafield(discountRule)
  }
  if (!gifts.on) {
    if (discount) {
      await mutate(query, discountUpdateMutation, "discountAutomaticAppUpdate", { id: discount.id, input })
      if (discount.status !== "EXPIRED") {
        await mutate(query, discountDeactivateMutation, "discountAutomaticDeactivate", { id: discount.id })
      }
    }
    return
  }
  const dates = { startsAt: gifts.startsAt ?? new Date(now).toISOString(), endsAt: gifts.endsAt }
  if (discount) {
    await mutate(
      query,
      discountUpdateMutation,
      "discountAutomaticAppUpdate",
      { id: discount.id, input: { ...input, ...dates } },
      discountLimits
    )
  } else {
    await mutate(
      query,
      discountCreateMutation,
      "discountAutomaticAppCreate",
      { input: { ...input, ...dates, functionHandle: "rewards-discount" } },
      discountLimits
    )
  }
}

/** The discount's and the checkout rule's settings for the gift settings, the products and the stock, now. */
function giftsCheckoutConfigs({ shop, settings, products, stock }: GiftsCheckoutState, now: number) {
  const offered = offeredGifts(products, stock)
  return {
    checkRule: validationConfig(settings.gifts, offered, shop, now),
    discountRule: discountConfig(settings.gifts, offered, now)
  }
}

/** JSON with each object's keys in order, so two settings compare equal however Shopify ordered their keys. */
function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(",")}]`
  }
  if (typeof value === "object" && value !== null) {
    // An object's keys differ from one another, so no two compare equal.
    const entries = Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1))
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`).join(",")}}`
  }
  return JSON.stringify(value) ?? "null"
}

/**
 * Writes the discount's and the checkout rule's settings again when they changed: when a tier's dates start or end,
 * or a custom gift runs out or comes back. Only the page makes or removes them, so this leaves alone a store without
 * them. Gives whether it wrote either.
 */
export async function syncGiftsCheckout(query: AdminQuery, state: GiftsCheckoutState, now = Date.now()) {
  const { discount, validation } = state.checkout
  if (state.settings.gifts.tiers.length === 0) {
    return false
  }
  const { checkRule, discountRule } = giftsCheckoutConfigs(state, now)
  let wrote = false
  if (validation && canonicalJson(validation.config) !== canonicalJson(checkRule)) {
    await mutate(query, validationUpdateMutation, "validationUpdate", {
      id: validation.id,
      input: { metafields: configMetafield(checkRule) }
    })
    wrote = true
  }
  if (discount && canonicalJson(discount.config) !== canonicalJson(discountRule)) {
    await mutate(query, discountUpdateMutation, "discountAutomaticAppUpdate", {
      id: discount.id,
      input: { metafields: configMetafield(discountRule) }
    })
    wrote = true
  }
  return wrote
}

/**
 * Keeps checkout in step with each tier's own dates, which functions can't check: the sync Worker runs this every
 * five minutes. It also writes settings left in a shape the functions no longer read, as after an update to them.
 * Gives whether it wrote any.
 */
export async function syncGiftDates(query: AdminQuery, readStock: ReadStock, now = Date.now()) {
  const { shop, validations } = await request<ShopData>(query, shopQuery)
  const settings = parseRewardsSettings(shop.settings?.jsonValue)
  const validation = owned(validations.nodes)
  const current = validation === null || parseValidationConfig(validation.config) !== null
  if (settings.gifts.tiers.length === 0 || (current && !tiersHaveDates(settings.gifts))) {
    return false
  }
  const [discount, products, stock] = await Promise.all([
    fetchDiscount(query),
    fetchGiftProducts(query, productGiftIds(settings.gifts)),
    readStock()
  ])
  const checkout = { discount, validation, delivery: null }
  return syncGiftsCheckout(query, { shop: rewardsShop(shop), settings, checkout, products, stock }, now)
}

/** Turns the Rewards checkout rule back on after someone turned it off in Settings > Checkout. */
export async function enableCheckoutRule(query: AdminQuery, validation: NonNullable<RewardsCheckout["validation"]>) {
  await mutate(query, validationUpdateMutation, "validationUpdate", { id: validation.id, input: { enable: true } })
}

/** Writes the Rewards settings. */
export const saveRewardsSettings = (query: AdminQuery, shopId: string, settings: RewardsSettings) =>
  setShopJson(query, shopId, [{ metafield: rewardsSettingsMetafield, value: settings }])

/**
 * Keeps free shipping's rates in step with its dates: active inside them, inactive outside. The sync Worker runs this
 * every five minutes. Gives whether it changed any rate.
 */
export async function syncFreeShippingDates(query: AdminQuery, now = Date.now()) {
  const { shop } = await request<ShopData>(query, shopQuery)
  const { freeShipping } = parseRewardsSettings(shop.settings?.jsonValue)
  if (!freeShipping.on || (freeShipping.startsAt === null && freeShipping.endsAt === null)) {
    return false
  }
  const zones = await fetchZones(query)
  const changes = planActive(zones, freeShipping.rateIds, withinDates(freeShipping, now))
  await updateProfiles(query, changes)
  return changes.size > 0
}
