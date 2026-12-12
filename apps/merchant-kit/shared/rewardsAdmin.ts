import { type AdminQuery, assertNoUserErrors, request } from "./adminApi"
import {
  discountConfig,
  deliveryConfig,
  type FreeShippingSettings,
  type GiftSettings,
  type OfferedGifts,
  parseRewardsSettings,
  type RewardsSettings,
  type StorefrontRewards,
  type Tier,
  toStorefrontRewards,
  validationConfig,
  withinDates
} from "./rewards"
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

export type RewardsShop = { id: string; currency: string; timeZone: string }

/** The Rewards discount, validation and delivery customization, when they exist. */
export type RewardsCheckout = {
  discount: { id: string; status: "ACTIVE" | "EXPIRED" | "SCHEDULED"; startsAt: string } | null
  validation: { id: string; enabled: boolean } | null
  delivery: { id: string; enabled: boolean } | null
}

export type RewardsState = {
  shop: RewardsShop
  settings: RewardsSettings
  /** The storefront copy as the store has it now. */
  copy: unknown
  checkout: RewardsCheckout
  zones: Zone[]
  /** Each product gift's variant, by its global ID, while it exists. */
  products: Map<string, GiftProduct>
}

const shopQuery = `#graphql
  query RewardsShop {
    shop {
      id
      currencyCode
      ianaTimezone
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

type Owned = { id: string; enabled: boolean; rewards: { id: string } | null }

type ShopData = {
  shop: {
    id: string
    currencyCode: string
    ianaTimezone: string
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
      rewards: { id: string } | null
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
      return { id: found.id, status: found.discount.status, startsAt: found.discount.startsAt }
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

/** Every product gift's variant ID, across every tier. */
const productGiftIds = (gifts: GiftSettings) =>
  gifts.tiers.flatMap((tier) => tier.gifts.flatMap((gift) => (gift.type === "product" ? [gift.variantId] : [])))

/** Reads everything the Rewards page and the storefront copy need. */
export async function fetchRewards(query: AdminQuery): Promise<RewardsState> {
  const [{ shop, validations, deliveryCustomizations }, discount, zones] = await Promise.all([
    request<ShopData>(query, shopQuery),
    fetchDiscount(query),
    fetchZones(query)
  ])
  const settings = parseRewardsSettings(shop.settings?.jsonValue)
  const owned = (nodes: Owned[]) => {
    const node = nodes.find(({ rewards }) => rewards)
    return node ? { id: node.id, enabled: node.enabled } : null
  }
  return {
    shop: { id: shop.id, currency: shop.currencyCode, timeZone: shop.ianaTimezone },
    settings,
    copy: shop.copy?.jsonValue ?? null,
    checkout: {
      discount,
      validation: owned(validations.nodes),
      delivery: owned(deliveryCustomizations.nodes)
    },
    zones,
    products: await fetchGiftProducts(query, productGiftIds(settings.gifts))
  }
}

/** The gifts checkout gives for a tier: those that are on, and for a product, whose product still exists. */
export const offeredGifts =
  (products: ReadonlyMap<string, GiftProduct>) =>
  (tier: Tier): OfferedGifts => ({
    variantIds: tier.gifts.flatMap((gift) =>
      gift.on && gift.type === "product" && products.has(gift.variantId) ? [gift.variantId] : []
    ),
    customGifts: tier.gifts.flatMap((gift) => (gift.on && gift.type === "custom" ? [gift.name] : []))
  })

/** The storefront copy the state calls for. */
export const storefrontCopy = ({ shop, settings, checkout, zones, products }: RewardsState): StorefrontRewards =>
  toStorefrontRewards({
    settings,
    currency: shop.currency,
    freeShippingZones: freeShippingZones(zones, settings.freeShipping.rateIds),
    giftsAtCheckout: checkout.discount !== null && checkout.discount.status !== "EXPIRED",
    handles: new Map([...products].map(([id, product]) => [id, product.handle]))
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
 * and the sync Worker when a discount or shipping profile changes and once a day.
 */
export async function syncStorefrontRewards(query: AdminQuery, state?: RewardsState) {
  const current = state ?? (await fetchRewards(query))
  const copy = storefrontCopy(current)
  if (JSON.stringify(current.copy) !== JSON.stringify(copy)) {
    await setShopJson(query, current.shop.id, [{ metafield: storefrontRewardsMetafield, value: copy }])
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
  const offered = offeredGifts(state.products)
  const checkRule = validationConfig(gifts, offered, { currency: state.shop.currency, timeZone: state.shop.timeZone })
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
    metafields: configMetafield(discountConfig(gifts, offered))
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
