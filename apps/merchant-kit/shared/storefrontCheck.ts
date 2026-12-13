/**
 * What the Structured data page checks on the live storefront: whether the app embed is on, and whether anything else
 * describes the store or its return policy, which search engines might use instead. The sync Worker fetches the home
 * page and one product page, as any visitor would, and reads their JSON-LD here.
 */
import { isNode, type JsonLdNode, liveTheme, list, nodeTypes, pageScripts } from "./pageMarkup"

/**
 * Another description of the store or its policies: the return window it gives when it gives one, whether it describes
 * shipping, and its JSON-LD, so staff can find where it comes from.
 */
export type OtherMarkup = { returns: boolean; returnDays?: number; shipping: boolean; code: string }

export type StorefrontCheck =
  /** Behind a password with no right one saved, not answering, or still busy (429 or 503) after a second try. */
  | { status: "password" | "unreachable" | "busy" }
  | {
      status: "checked"
      /** The embed's JSON-LD as the home page sends it, or undefined when the embed is off. */
      embed: string | undefined
      /** The name of the live theme, which every storefront page gives in `Shopify.theme`. */
      theme: string | undefined
      home: OtherMarkup | null
      product: OtherMarkup | null
    }

type Node = JsonLdNode

const types = nodeTypes

/** JSON, laid out to read, or undefined when it isn't valid. */
function readable(json: string) {
  try {
    return JSON.stringify(JSON.parse(json), null, 2)
  } catch {
    return undefined
  }
}

/** The embed's JSON-LD on a page, laid out to read, or undefined when the embed is off. */
export function embedCode(html: string): string | undefined {
  const script = pageScripts(html).find(({ source }) => source.kind === "embed")
  return script ? (readable(script.body) ?? script.body) : undefined
}

/** The live theme's name, from the `Shopify.theme` object Shopify adds to every storefront page. */
export const themeName = (html: string): string | undefined => liveTheme(html)?.name

/** Every top-level node of a page's JSON-LD, outside the embed's own script. A script that isn't valid JSON is skipped. */
export function jsonLdNodes(html: string): Node[] {
  return pageScripts(html).flatMap((script) => (script.source.kind === "embed" ? [] : (script.nodes ?? [])))
}

/** A node that describes something rather than only pointing at another by `@id`. */
const describes = (node: Node) => Object.keys(node).some((key) => key !== "@id" && key !== "@type")

const storeTypes = new Set(["Organization", "Corporation", "OnlineBusiness", "LocalBusiness"])
const isStore = (node: Node) => types(node).some((type) => storeTypes.has(type) || /(Store|Business)$/.test(type))

const returnDays = (policies: unknown[]) =>
  policies
    .filter(isNode)
    .map((policy) => policy.merchantReturnDays)
    .find((days): days is number => typeof days === "number")

/** A second description of the store on the home page, besides the embed's. */
export function otherStoreMarkup(html: string): OtherMarkup | null {
  const stores = jsonLdNodes(html).filter((node) => isStore(node) && describes(node))
  if (stores.length === 0) {
    return null
  }
  const policies = stores.flatMap((store) => list(store.hasMerchantReturnPolicy))
  const days = returnDays(policies)
  return {
    returns: policies.length > 0,
    ...(days === undefined ? {} : { returnDays: days }),
    shipping: stores.some((store) => store.hasShippingService !== undefined),
    code: JSON.stringify(stores.length === 1 ? stores[0] : stores, null, 2)
  }
}

/** A product page's own return policy or shipping details, which Google uses ahead of the store's. */
export function productPolicyMarkup(html: string): OtherMarkup | null {
  const products = jsonLdNodes(html).filter((node) =>
    types(node).some((type) => type === "Product" || type === "ProductGroup")
  )
  const offers = products
    .flatMap((product) => [product, ...list(product.hasVariant).filter(isNode)])
    .flatMap((product) => list(product.offers).filter(isNode))
  const policies = offers
    .flatMap((offer) => list(offer.hasMerchantReturnPolicy))
    .filter((policy) => isNode(policy) && describes(policy))
  const shipping = offers.some((offer) =>
    list(offer.shippingDetails).some((details) => isNode(details) && describes(details) && !isOnlyReference(details))
  )
  if (policies.length === 0 && !shipping) {
    return null
  }
  const days = returnDays(policies)
  return {
    returns: policies.length > 0,
    ...(days === undefined ? {} : { returnDays: days }),
    shipping,
    code: JSON.stringify(products.length === 1 ? products[0] : products, null, 2)
  }
}

/** Shipping details that only point at the store's shipping service. */
const isOnlyReference = (details: Node) =>
  Object.keys(details).every((key) => key === "@type" || key === "hasShippingService") &&
  list(details.hasShippingService).every((service) => isNode(service) && !describes(service))
