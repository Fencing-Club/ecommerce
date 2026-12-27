// Crawler access signatures: the Web Bot Auth headers that Shopify's bot protection lets through without throttling.
// Merchant Kit makes one for each storefront domain it reads, keeps it in KV, and signs every storefront request for
// that domain with it. Staff see Merchant Kit's signatures in Online Store > Preferences > Crawler access. A shop
// Merchant Kit can't make one for is read unsigned. See docs/structured-data-issues.md.
import { assertNoUserErrors, request } from "../../shared/adminApi"
import { type Env, shopAdmin } from "./shopify"
import { storefrontTimeout } from "./structuredDataResponse"

/** Only Shopify's unstable Admin API has crawler signatures so far. */
const signatureApiVersion = "unstable"

/** The name Merchant Kit's signatures carry in the store's crawler access list. */
const signatureName = "Merchant Kit"

const day = 24 * 60 * 60 * 1000

/** How long a new signature lasts: three months, the longest Shopify gives. */
const signatureLife = 90 * day

/** A signature this close to expiring is replaced by a new one. */
const renewWithin = 14 * day

/** How long the signatures are kept before Shopify is asked again, so a new primary domain gets one within a day. */
const keepFor = 24 * 60 * 60

/** How long a shop goes unsigned before trying again, after Shopify wouldn't give a signature. */
const retryAfter = 60 * 60

/** The headers that sign a request to one host, and when they stop working. */
type HostSignature = { signature: string; signatureInput: string; signatureAgent: string; expiresAt: number }

/** Each signed host's signature, as KV keeps it. */
type Signatures = Record<string, HostSignature>

/** The headers that sign a storefront request to a URL: its host's signature, or none for a host without one. */
export type Signer = (url: string) => Record<string, string>

/** Signs nothing, for a shop without signatures. */
export const unsigned: Signer = () => ({})

const signaturesKey = (shop: string) => `crawler:${shop}`

const isHostSignature = (value: unknown): value is HostSignature =>
  typeof value === "object" &&
  value !== null &&
  "signature" in value &&
  typeof value.signature === "string" &&
  "signatureInput" in value &&
  typeof value.signatureInput === "string" &&
  "signatureAgent" in value &&
  typeof value.signatureAgent === "string" &&
  "expiresAt" in value &&
  typeof value.expiresAt === "number"

function storedSignatures(value: unknown): Signatures | null {
  if (typeof value !== "object" || value === null) {
    return null
  }
  return Object.fromEntries(Object.entries(value).filter((entry) => isHostSignature(entry[1])))
}

function signer(signatures: Signatures, now: number): Signer {
  return (url): Record<string, string> => {
    const found = signatures[new URL(url).host]
    return found && found.expiresAt > now
      ? { signature: found.signature, "signature-input": found.signatureInput, "signature-agent": found.signatureAgent }
      : {}
  }
}

type SignatureNode = {
  domainHost: string | null
  name: string | null
  expiresAt: string | null
  signature: string | null
  signatureInput: string | null
  signatureAgent: string | null
}

const signaturesQuery = `#graphql
  query CrawlerSignatures {
    shop {
      myshopifyDomain
      primaryDomain {
        host
      }
    }
    storefrontCrawlerSignatures(first: 250, expired: false) {
      nodes {
        domainHost
        name
        expiresAt
        signature
        signatureInput
        signatureAgent
      }
    }
  }
`

const generateMutation = `#graphql
  mutation CrawlerSignatureGenerate($domainHost: String!, $name: String!, $timeToLive: Int!) {
    storefrontCrawlerSignatureGenerate(domainHost: $domainHost, name: $name, timeToLive: $timeToLive) {
      domainHost
      expiresAt
      signature
      signatureInput
      signatureAgent
      userErrors {
        message
      }
    }
  }
`

const hostSignature = (node: Omit<SignatureNode, "name" | "domainHost">): HostSignature | null =>
  node.signature && node.signatureInput && node.signatureAgent && node.expiresAt
    ? {
        signature: node.signature,
        signatureInput: node.signatureInput,
        signatureAgent: node.signatureAgent,
        expiresAt: Date.parse(node.expiresAt)
      }
    : null

/**
 * A signature for the shop's myshopify address and for its primary domain: Merchant Kit's own one that has a while
 * left, or a new one.
 */
async function makeSignatures(env: Env, shop: string, now: number): Promise<Signatures> {
  const admin = await shopAdmin(env, shop, signatureApiVersion)
  if (!admin) {
    return {}
  }
  const found = await request<{
    shop: { myshopifyDomain: string; primaryDomain: { host: string } }
    storefrontCrawlerSignatures: { nodes: SignatureNode[] }
  }>(admin, signaturesQuery)
  const hosts = new Set([found.shop.myshopifyDomain, found.shop.primaryDomain.host])
  const signatures: Signatures = {}
  for (const host of hosts) {
    const kept = found.storefrontCrawlerSignatures.nodes
      .filter((node) => node.name === signatureName && node.domainHost === host)
      .map(hostSignature)
      .filter((each) => each !== null)
      .sort((first, second) => second.expiresAt - first.expiresAt)[0]
    if (kept && kept.expiresAt - now > renewWithin) {
      signatures[host] = kept
      continue
    }
    const made = await request<{
      storefrontCrawlerSignatureGenerate: Omit<SignatureNode, "name"> & { userErrors: { message: string }[] }
    }>(admin, generateMutation, { domainHost: host, name: signatureName, timeToLive: signatureLife / 1000 })
    assertNoUserErrors(made.storefrontCrawlerSignatureGenerate.userErrors)
    const signature = hostSignature(made.storefrontCrawlerSignatureGenerate)
    if (signature) {
      signatures[host] = signature
    }
  }
  return signatures
}

/**
 * Signs a shop's storefront requests with its crawler signatures, made when it has none. A shop whose signatures
 * Shopify won't give, such as one that hasn't allowed write_themes, is read unsigned and asked again in an hour.
 */
export async function storefrontSigner(env: Env, shop: string, now = Date.now()): Promise<Signer> {
  const stored = storedSignatures(await env.TOKENS.get(signaturesKey(shop), "json"))
  if (stored) {
    return signer(stored, now)
  }
  try {
    const signatures = await makeSignatures(env, shop, now)
    await env.TOKENS.put(signaturesKey(shop), JSON.stringify(signatures), { expirationTtl: keepFor })
    return signer(signatures, now)
  } catch (error) {
    console.warn(`Merchant Kit couldn't sign storefront requests for ${shop}`, error)
    await env.TOKENS.put(signaturesKey(shop), JSON.stringify({}), { expirationTtl: retryAfter })
    return unsigned
  }
}

/** Drops a shop's signatures, as when it uninstalls the app. */
export const forgetSignatures = (env: Env, shop: string) => env.TOKENS.delete(signaturesKey(shop))

/** How many redirects a storefront request follows before giving the last answer. */
const maxRedirects = 5

const isRedirect = (status: number) => [301, 302, 303, 307, 308].includes(status)

/**
 * Gets a storefront page, following its redirects one at a time, so each request carries the signature for its own
 * host: the myshopify address sends visitors to the store's own domain, which has a signature of its own. The answer's
 * `url` is the address it ended at. Without `follow`, a redirect is the answer: a request with a store's password
 * cookie must never carry it to another address.
 */
export async function visit(url: string, headers: Record<string, string>, sign: Signer, follow = true) {
  const signal = AbortSignal.timeout(storefrontTimeout)
  let target = url
  for (let hops = 0; ; hops += 1) {
    const response = await fetch(target, { signal, headers: { ...headers, ...sign(target) }, redirect: "manual" })
    const location = response.headers.get("location")
    if (!follow || !isRedirect(response.status) || !location || hops === maxRedirects) {
      return response
    }
    target = new URL(location, target).href
  }
}
