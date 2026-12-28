/** Output expressions only. Never execute a merchant's text as Liquid, HTML or a Shopify query. */
export const signalKinds = [
  "shipping-and-arrival",
  "ship-from",
  "local-delivery",
  "pickup",
  "returns",
  "free-shipping",
  "secure-checkout",
  "payment-methods",
  "guarantee",
  "custom"
] as const
export type SignalKind = (typeof signalKinds)[number]
export const isSignalKind = (kind: unknown): kind is SignalKind => signalKinds.some((value) => value === kind)

export const productKinds: readonly SignalKind[] = ["shipping-and-arrival", "ship-from", "local-delivery", "pickup"]
export const calculatedPaths = [
  "mk.arrival_range",
  "mk.ship_day",
  "mk.origin",
  "mk.cutoff_countdown",
  "mk.pickup_name",
  "mk.pickup_time",
  "mk.return_days",
  "mk.free_shipping_minimum",
  "mk.support_email",
  "mk.support_phone"
] as const
export const shopifyPaths = [
  "product.title",
  "product.selected_or_first_available_variant.title",
  "product.vendor",
  "shop.name",
  "localization.country.name"
] as const

export type Origin = {
  location: string
  display: "city" | "region" | "name"
  variants: string[]
}
export type SignalOptions = {
  kind?: SignalKind
  name?: string
  hideMissingDetail?: boolean
  origins?: Origin[]
  autoCountdown?: boolean
  showOrigin?: boolean
  dispatchOnly?: boolean
  pickupDetails?: boolean
  pickupLocation?: string
  pickupUnavailable?: boolean
}
const isId = (id: unknown): id is string => typeof id === "string" && /^[1-9]\d{0,19}$/.test(id)
function isOrigin(source: unknown): source is Origin {
  return (
    !!source &&
    typeof source === "object" &&
    Object.keys(source).length === 3 &&
    "location" in source &&
    isId(source.location) &&
    "display" in source &&
    ["city", "region", "name"].some((value) => value === source.display) &&
    "variants" in source &&
    Array.isArray(source.variants) &&
    source.variants.length <= 1000 &&
    source.variants.every(isId)
  )
}

export function readOptions(source: Record<string, unknown>): SignalOptions | undefined {
  const options: SignalOptions = {}
  if (source.kind !== undefined) {
    if (!isSignalKind(source.kind)) {
      return undefined
    }
    options.kind = source.kind
  }
  if (source.name !== undefined) {
    if (typeof source.name !== "string" || source.name.length > 80) {
      return undefined
    }
    options.name = source.name
  }
  if (source.origins !== undefined) {
    if (!Array.isArray(source.origins) || source.origins.length > 20 || !source.origins.every(isOrigin)) {
      return undefined
    }
    const origins: Origin[] = source.origins
    const ids = origins.flatMap((origin) => origin.variants)
    if (new Set(ids).size !== ids.length || (origins.length > 1 && origins.some((origin) => !origin.variants.length))) {
      return undefined
    }
    options.origins = origins
  }
  if (source.pickupLocation !== undefined) {
    if (!isId(source.pickupLocation)) {
      return undefined
    }
    options.pickupLocation = source.pickupLocation
  }
  for (const key of [
    "hideMissingDetail",
    "autoCountdown",
    "showOrigin",
    "dispatchOnly",
    "pickupDetails",
    "pickupUnavailable"
  ] as const) {
    if (source[key] !== undefined) {
      if (typeof source[key] !== "boolean") {
        return undefined
      }
      options[key] = source[key]
    }
  }
  return options
}

// Only plain scalar values with a storefront-readable definition are eligible.
export function fieldPath(path: string) {
  const match =
    /^product(\.selected_or_first_available_variant)?\.metafields\.([a-zA-Z0-9_]{3,64})\.([a-zA-Z0-9_]{2,64})\.value$/.exec(
      path
    )
  if (!match) {
    return undefined
  }
  return { ownerType: match[1] ? "PRODUCTVARIANT" : "PRODUCT", namespace: match[2], key: match[3] }
}
export const scalarTypes = ["single_line_text_field", "number_integer", "number_decimal"]
export const supportedPath = (path: string) =>
  calculatedPaths.some((value) => value === path) || shopifyPaths.some((value) => value === path) || !!fieldPath(path)
export const expressionPattern = /\{\{ *([a-zA-Z0-9_.]+) *\}\}|\{([a-z0-9_]+)\}/g
export const variableName = (path: string) =>
  path.startsWith("mk.") && calculatedPaths.slice(6).some((value) => value === path) ? path.slice(3) : path
export const pathsIn = (text: string) => [...text.matchAll(expressionPattern)].flatMap((m) => (m[1] ? [m[1]] : []))
export const needsProduct = (signal: SignalOptions & { text: string; detail: string }) =>
  (signal.kind && productKinds.includes(signal.kind)) ||
  pathsIn(signal.text + " " + signal.detail).some(
    (path) => path.startsWith("product.") || calculatedPaths.slice(0, 6).some((value) => value === path)
  )

export function invalidExpression(text: string, storeValue: (name: string) => boolean) {
  let error: string | undefined
  const rest = text.replace(expressionPattern, (match, path: string | undefined, token: string) => {
    if (!(path ? supportedPath(path) : storeValue(token))) {
      error ??= path ?? token
    }
    return ""
  })
  return error ?? rest.match(/\{[^}]*\}|[{}]/)?.[0]
}
