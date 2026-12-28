import { type AdminQuery, assertNoUserErrors, request } from "./adminApi"
import { shippingModel } from "./shippingModel"
import { fieldPath, pathsIn, scalarTypes } from "./trustBindings"
import {
  toStoredTrustSignals,
  type TrustSignal,
  parseTrustSignals,
  maxSignals,
  maxTextLength,
  maxDetailLength,
  signalProblems,
  isSignalLink,
  translationProblems
} from "./trustSignals"
import { isIsoDate } from "./vacation"
/** Someone else saved the list after this page loaded it. */
export class StaleListError extends Error {}
export class BindingError extends Error {}

/** Recheck pasted paths with the signed-in user's permissions, including fields in translations. */
async function verifyBindings(query: AdminQuery, signals: TrustSignal[]) {
  const fields = new Set(
    signals.flatMap((signal) =>
      [signal, ...Object.values(signal.translations)].flatMap((row) =>
        pathsIn(row.text + " " + row.detail).filter((path) => fieldPath(path))
      )
    )
  )
  if (fields.size > 32) {
    throw new BindingError()
  }
  for (const path of fields) {
    const { metafieldDefinition: definition } = await request<{
      metafieldDefinition: null | { access: { storefront: string }; type: { name: string } }
    }>(
      query,
      `#graphql
      query TrustDefinition($identifier:MetafieldDefinitionIdentifierInput!){
        metafieldDefinition(identifier:$identifier) { access { storefront } type {name} }
      }`,
      { identifier: fieldPath(path) }
    )
    if (definition?.access?.storefront !== "PUBLIC_READ" || !scalarTypes.includes(definition.type.name)) {
      throw new BindingError()
    }
  }
  const origins = signals.flatMap((signal) => signal.origins ?? [])
  const locations = new Set([
    ...origins.map((origin) => origin.location),
    ...signals.flatMap((s) => (s.pickupLocation ? [s.pickupLocation] : []))
  ])
  const variants = new Set(origins.flatMap((origin) => origin.variants))
  if (locations.size > 100 || variants.size > 1000 || (variants.size && (await shippingModel(query)) !== "profiles")) {
    throw new BindingError()
  }
  const ids = [
    ...[...locations].map((id) => "gid://shopify/Location/" + id),
    ...[...variants].map((id) => "gid://shopify/ProductVariant/" + id)
  ]
  for (let i = 0; i < ids.length; i += 100) {
    const batch = ids.slice(i, i + 100)
    const { nodes } = await request<{
      nodes: ({
        id: string
        isActive?: boolean
        fulfillsOnlineOrders?: boolean
        deliveryProfile?: { default: boolean } | null
      } | null)[]
    }>(
      query,
      `#graphql
      query TrustRouting($ids:[ID!]!){
        nodes(ids:$ids){ id ... on Location {isActive fulfillsOnlineOrders} ... on ProductVariant {deliveryProfile {default}} }
      }`,
      { ids: batch }
    )
    if (
      nodes.length !== batch.length ||
      nodes.some(
        (node, index) =>
          !node ||
          node.id !== batch[index] ||
          (node.id.includes("/Location/") &&
            (!node.isActive ||
              (origins.some((origin) => node.id === "gid://shopify/Location/" + origin.location) &&
                !node.fulfillsOnlineOrders))) ||
          (node.id.includes("/ProductVariant/") && !node.deliveryProfile?.default)
      )
    ) {
      throw new BindingError()
    }
  }
}

/** Shopify enforces a different JSON limit for some older installations. */
export class ListTooLargeError extends Error {}

type Saved = {
  metafieldsSet: {
    metafields: { compareDigest: string }[] | null
    userErrors: { message: string; code: string | null }[]
  }
}

const saveMutation = `#graphql
  mutation SaveTrustSignals($metafields: [MetafieldsSetInput!]!) {
    metafieldsSet(metafields: $metafields) {
      metafields { compareDigest }
      userErrors { message code }
    }
  }
`

/** Saves the whole list in one write, if no one else saved it since `digest`, and gives the new digest. */
export async function saveTrustSignals(
  query: AdminQuery,
  shopId: string,
  signals: readonly TrustSignal[],
  digest: string | null
): Promise<string> {
  const { metafieldsSet } = await request<Saved>(query, saveMutation, {
    metafields: [
      {
        ownerId: shopId,
        namespace: "$app",
        key: "trust_signals",
        type: "json",
        value: JSON.stringify(toStoredTrustSignals(signals)),
        compareDigest: digest
      }
    ]
  })
  if (metafieldsSet.userErrors.some(({ code }) => code === "STALE_OBJECT" || code === "INVALID_COMPARE_DIGEST")) {
    throw new StaleListError()
  }
  if (metafieldsSet.userErrors.some(({ code }) => code === "TOO_LONG")) {
    throw new ListTooLargeError()
  }
  assertNoUserErrors(metafieldsSet.userErrors)
  const saved = metafieldsSet.metafields?.[0]?.compareDigest
  if (!saved) {
    throw new Error("Shopify didn't return the saved list")
  }
  return saved
}

// Readers can omit an unknown field or entry. A whole-list write must preserve everything.
function sameData(left: unknown, right: unknown): boolean {
  if (left === right) {
    return true
  }
  if (
    !left ||
    !right ||
    typeof left !== "object" ||
    typeof right !== "object" ||
    Array.isArray(left) !== Array.isArray(right)
  ) {
    return false
  }
  const entries = Object.entries(left)
  return (
    entries.length === Object.keys(right).length &&
    entries.every(([key, value]) => Object.hasOwn(right, key) && sameData(value, Reflect.get(right, key)))
  )
}

// Liquid and checkout must interpret the same instant. Reject ambiguous local dates and rollover days.
function scheduledInstant(value: string | null) {
  return (
    value === null ||
    (isIsoDate(value.slice(0, 10)) &&
      /^T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value.slice(10)))
  )
}

export function editableSignals(input: unknown): TrustSignal[] | undefined {
  if (input === undefined) {
    return []
  }
  const signals = parseTrustSignals(input)
  if (!signals || signals.length > maxSignals || !sameData(input, toStoredTrustSignals(signals))) {
    return undefined
  }
  const ids = new Set<string>()
  for (const signal of signals) {
    if (
      !/^[a-zA-Z0-9_-]{1,128}$/.test(signal.id) ||
      ids.has(signal.id) ||
      !scheduledInstant(signal.startsAt) ||
      !scheduledInstant(signal.endsAt) ||
      signal.places.length !== new Set(signal.places).size ||
      signal.countries.length !== new Set(signal.countries).size
    ) {
      return undefined
    }
    ids.add(signal.id)
  }
  return signals
}

export function validSubmission(input: unknown): TrustSignal[] | undefined {
  const signals = input === undefined ? undefined : editableSignals(input)
  if (!signals) {
    return undefined
  }
  for (const signal of signals) {
    if (
      (signal.kind === "local-delivery" && !signal.link) ||
      (signal.kind === "payment-methods" &&
        signals.some(
          (other) =>
            other !== signal &&
            other.kind === signal.kind &&
            other.places.some((place) => signal.places.includes(place))
        )) ||
      signal.text.length > maxTextLength ||
      signal.detail.length > maxDetailLength ||
      signalProblems(signal, false).length ||
      (signal.link !== "" && !isSignalLink(signal.link))
    ) {
      return undefined
    }
    for (const [locale, translation] of Object.entries(signal.translations)) {
      if (
        !/^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test(locale) ||
        translation.text.length > maxTextLength ||
        translation.detail.length > maxDetailLength ||
        translation.sourceText.length > maxTextLength ||
        translation.sourceDetail.length > maxDetailLength ||
        translationProblems({ ...signal, text: translation.sourceText, detail: translation.sourceDetail }, translation)
          .length
      ) {
        return undefined
      }
    }
  }
  return signals
}

type Snapshot = { shop: { id: string; current: { jsonValue: unknown; compareDigest: string } | null } }

/** Resolve the owner from Shopify, and recognize an identical retry after a lost response. */
export async function replaceSignals(query: AdminQuery, signals: TrustSignal[], digest: string | null) {
  const { shop } = await request<Snapshot>(
    query,
    `#graphql
    query TrustSignalOwner {
      shop { id current: metafield(namespace: "$app", key: "trust_signals") {jsonValue compareDigest} }
    }
  `
  )
  if (shop.current && !editableSignals(shop.current.jsonValue)) {
    throw new StaleListError()
  }
  if (shop.current && sameData(shop.current.jsonValue, toStoredTrustSignals(signals))) {
    return shop.current.compareDigest
  }
  if ((shop.current?.compareDigest ?? null) !== digest) {
    throw new StaleListError()
  }
  await verifyBindings(query, signals)
  return saveTrustSignals(query, shop.id, signals, digest)
}
