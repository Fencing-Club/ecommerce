// Shopify's side of the Worker: checking requests from the admin and through the app proxy, and keeping each shop's
// expiring offline access token, which Shopify renews with a refresh token. See docs/sync-worker.md.
import { type AdminQuery, adminApiVersion } from "../../shared/adminApi"

/** The part of a Workers KV namespace the Worker uses. */
export interface TokenStore {
  get(key: string, type: "json"): Promise<unknown>
  /** `expirationTtl` drops the value after that many seconds. */
  put(key: string, value: string, options?: { expirationTtl: number }): Promise<void>
  delete(key: string): Promise<void>
  list(options: {
    prefix: string
    cursor?: string
  }): Promise<{ keys: { name: string }[]; list_complete: boolean; cursor?: string }>
}

/** A prepared D1 statement, as far as Drizzle uses one. */
export interface DatabaseStatement {
  bind(...values: unknown[]): DatabaseStatement
  all(): Promise<{ results: unknown[] }>
  raw(): Promise<unknown[][]>
  run(): Promise<unknown>
}

/** A D1 database, as far as Drizzle uses one. */
export interface Database {
  prepare(query: string): DatabaseStatement
  batch(statements: DatabaseStatement[]): Promise<unknown[]>
}

/** The structured data checks' queue: each message carries a check on by a few pages. See docs/structured-data-issues.md. */
export interface CheckQueue {
  send(message: { shop: string; checkId: number }, options?: { delaySeconds?: number }): Promise<void>
}

/** A Workers rate limiting binding. */
export interface RateLimit {
  limit(options: { key: string }): Promise<{ success: boolean }>
}

export interface Env {
  /** The embedded admin's built files. See docs/embedded-admin.md. */
  ASSETS: { fetch(request: Request): Promise<Response> }
  /**
   * Each connected shop's tokens, under `shop:<domain>`, its crawler signatures, under `crawler:<domain>`, and Search
   * Console's sign-ins in progress.
   */
  TOKENS: TokenStore
  /** Each shop's sending address, email templates, back-in-stock requests and structured data checks. See docs/database.md. */
  DATA: Database
  /** Caps how often one shopper can ask for alerts. */
  SIGNUP_LIMIT: RateLimit
  /** Structured data checks, a few pages at a time. */
  CHECKS: CheckQueue
  SHOPIFY_CLIENT_ID: string
  SHOPIFY_CLIENT_SECRET: string
  /** A Resend API key with full access, which sends email and adds and verifies each shop's sending domain. */
  RESEND_API_KEY: string
  /** The app's own address, which a shop's email comes from until the shop verifies a domain of its own. */
  DEFAULT_SENDER: string
  /** The app's Google OAuth client, for Search Console. Its secret is a Worker secret. See docs/search-console.md. */
  GOOGLE_CLIENT_ID: string
  GOOGLE_CLIENT_SECRET: string
  /** Where Google's sign-in starts and comes back to: the Worker on a domain Better Apps owns, which the client lists. */
  GOOGLE_SIGN_IN_ORIGIN: string
  /** The SQS queue Shopify's events wait in. See docs/events.md. */
  SHOPIFY_EVENTS_QUEUE_URL?: string
  /** The keys of the AWS user that reads the queue, set as Worker secrets. */
  AWS_ACCESS_KEY_ID?: string
  AWS_SECRET_ACCESS_KEY?: string
}

export const shopDomain = /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/

const encoder = new TextEncoder()
const decoder = new TextDecoder()

const hmacKey = (secret: string, usage: "sign" | "verify" = "verify") =>
  crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [usage])

const base64Bytes = (text: string) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0))

const base64UrlBytes = (text: string) =>
  base64Bytes(
    text
      .replace(/-/g, "+")
      .replace(/_/g, "/")
      .padEnd(Math.ceil(text.length / 4) * 4, "=")
  )

const hex = (bytes: ArrayBuffer) =>
  [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("")

/** An HMAC-SHA256 of a message with the app's secret, in hex. */
export const signHex = async (secret: string, message: string) =>
  hex(await crypto.subtle.sign("HMAC", await hmacKey(secret, "sign"), encoder.encode(message)))

const hexBytes = (text: string) =>
  /^(?:[0-9a-f]{2})+$/i.test(text)
    ? Uint8Array.from(text.match(/../g) ?? [], (pair) => Number.parseInt(pair, 16))
    : null

/**
 * Whether `signature` is the app's HMAC-SHA256 of a message, in hex, as `signHex` makes it. The check takes the same
 * time wherever a wrong signature differs.
 */
export async function isSignedHex(secret: string, message: string, signature: string) {
  const bytes = hexBytes(signature)
  return bytes !== null && crypto.subtle.verify("HMAC", await hmacKey(secret), bytes, encoder.encode(message))
}

/** How old a storefront request through the app proxy may be, in seconds. */
const proxyMaxAge = 10 * 60

/**
 * The shop a storefront request came from through the app proxy, or null unless Shopify signed it and it's recent.
 * Shopify signs the query string: every parameter but `signature`, sorted, each as `key=value` with repeated values
 * joined by commas, run together and signed with HMAC-SHA256 and the app's secret, in hex.
 */
export async function proxyShop(url: URL, secret: string, now = Date.now()): Promise<string | null> {
  const signature = url.searchParams.get("signature")
  const shop = url.searchParams.get("shop") ?? ""
  const timestamp = Number(url.searchParams.get("timestamp"))
  if (!signature || !shopDomain.test(shop) || !Number.isFinite(timestamp)) {
    return null
  }
  if (Math.abs(now / 1000 - timestamp) > proxyMaxAge) {
    return null
  }
  const keys = [...new Set(url.searchParams.keys())].filter((key) => key !== "signature").sort()
  const message = keys.map((key) => `${key}=${url.searchParams.getAll(key).join(",")}`).join("")
  return (await isSignedHex(secret, message, signature)) ? shop : null
}

/** The shop an admin request is for, with the admin's ID token from its `authorization` header, or null. */
export async function requestShop(request: Request, env: Env) {
  const idToken = request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1]
  const shop = idToken ? await idTokenShop(idToken, env) : null
  return idToken && shop ? { shop, idToken } : null
}

/**
 * Admin API calls with the shop's offline token, in the shape the app's shared code takes, to the app's API version
 * unless another is given.
 */
export const adminQuery =
  (shop: string, token: string, version = adminApiVersion): AdminQuery =>
  async (query, options) => {
    const response = await fetch(`https://${shop}/admin/api/${version}/graphql.json`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-shopify-access-token": token },
      body: JSON.stringify({ query, variables: options?.variables })
    })
    if (!response.ok) {
      throw new Error(`The Admin API answered ${response.status} for ${shop}`)
    }
    return response.json()
  }

/** Admin API calls for a shop with its offline token, or null when the shop never connected. */
export async function shopAdmin(env: Env, shop: string, version = adminApiVersion) {
  const token = await accessToken(env, shop)
  return token ? adminQuery(shop, token, version) : null
}

/** Seconds of leeway when checking an ID token's times, for clocks that differ. */
const clockLeeway = 5

/**
 * The shop an admin ID token is for, or null unless Shopify signed it for this app and it's current. The token is a
 * JWT signed with HS256 and the app's secret; its `dest` names the shop and its `iss` the shop's admin.
 */
export async function idTokenShop(token: string, env: Env, now = Date.now()): Promise<string | null> {
  const [header, payload, signature, ...rest] = token.split(".")
  if (!header || !payload || !signature || rest.length > 0) {
    return null
  }
  try {
    const { alg }: { alg?: unknown } = JSON.parse(decoder.decode(base64UrlBytes(header)))
    const signed = await crypto.subtle.verify(
      "HMAC",
      await hmacKey(env.SHOPIFY_CLIENT_SECRET),
      base64UrlBytes(signature),
      encoder.encode(`${header}.${payload}`)
    )
    if (alg !== "HS256" || !signed) {
      return null
    }
    const claims: { iss?: unknown; dest?: unknown; aud?: unknown; exp?: unknown; nbf?: unknown } = JSON.parse(
      decoder.decode(base64UrlBytes(payload))
    )
    const seconds = now / 1000
    if (typeof claims.exp !== "number" || claims.exp < seconds - clockLeeway) {
      return null
    }
    if (typeof claims.nbf !== "number" || claims.nbf > seconds + clockLeeway) {
      return null
    }
    if (claims.aud !== env.SHOPIFY_CLIENT_ID || typeof claims.dest !== "string") {
      return null
    }
    const shop = new URL(claims.dest).hostname
    const isShop = shopDomain.test(shop) && claims.dest === `https://${shop}` && claims.iss === `https://${shop}/admin`
    return isShop ? shop : null
  } catch {
    return null
  }
}

/** A shop's offline access token and the refresh token that renews it, with when each expires, in milliseconds. */
type StoredToken = {
  accessToken: string
  accessTokenExpiresAt: number
  refreshToken: string
  refreshTokenExpiresAt: number
}

const isStoredToken = (value: unknown): value is StoredToken =>
  typeof value === "object" &&
  value !== null &&
  "accessToken" in value &&
  typeof value.accessToken === "string" &&
  "accessTokenExpiresAt" in value &&
  typeof value.accessTokenExpiresAt === "number" &&
  "refreshToken" in value &&
  typeof value.refreshToken === "string" &&
  "refreshTokenExpiresAt" in value &&
  typeof value.refreshTokenExpiresAt === "number"

type TokenResponse = {
  access_token: string
  expires_in: number
  refresh_token: string
  refresh_token_expires_in: number
}

const isTokenResponse = (value: unknown): value is TokenResponse =>
  typeof value === "object" &&
  value !== null &&
  "access_token" in value &&
  typeof value.access_token === "string" &&
  "expires_in" in value &&
  typeof value.expires_in === "number" &&
  "refresh_token" in value &&
  typeof value.refresh_token === "string" &&
  "refresh_token_expires_in" in value &&
  typeof value.refresh_token_expires_in === "number"

const tokenPrefix = "shop:"
const tokenKey = (shop: string) => `${tokenPrefix}${shop}`

async function storedToken(env: Env, shop: string) {
  const stored = await env.TOKENS.get(tokenKey(shop), "json")
  return isStoredToken(stored) ? stored : null
}

/** Asks Shopify's token endpoint for a shop's offline token, and keeps it. */
/** Shopify turned down a token request: the ID token or refresh token it was given is no good. */
class TokenRefusedError extends Error {}

async function requestToken(env: Env, shop: string, params: Record<string, string>, now: number) {
  const response = await fetch(`https://${shop}/admin/oauth/access_token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams({ client_id: env.SHOPIFY_CLIENT_ID, client_secret: env.SHOPIFY_CLIENT_SECRET, ...params })
  })
  const body: unknown = await response.json().catch(() => null)
  if (response.status === 400 || response.status === 401) {
    throw new TokenRefusedError(`Shopify refused a token for ${shop} (${response.status})`)
  }
  if (!response.ok || !isTokenResponse(body)) {
    throw new Error(`Shopify gave no token for ${shop} (${response.status})`)
  }
  const token: StoredToken = {
    accessToken: body.access_token,
    accessTokenExpiresAt: now + body.expires_in * 1000,
    refreshToken: body.refresh_token,
    refreshTokenExpiresAt: now + body.refresh_token_expires_in * 1000
  }
  await env.TOKENS.put(tokenKey(shop), JSON.stringify(token))
  return token
}

const day = 24 * 60 * 60 * 1000

/** A shop that connects again with more than this left on its refresh token keeps the token it has. */
const reconnectWithin = 30 * day

/** An access token this close to expiring is renewed before use. */
const renewWithin = 60 * 1000

/**
 * Swaps an admin ID token for the shop's expiring offline token, so the Worker can act for the shop when Shopify
 * reports a change. A shop whose refresh token has more than 30 days left keeps the token it has.
 */
export async function connectShop(env: Env, shop: string, idToken: string, now = Date.now()) {
  const stored = await storedToken(env, shop)
  if (stored && stored.refreshTokenExpiresAt - now > reconnectWithin) {
    return
  }
  await requestToken(
    env,
    shop,
    {
      grant_type: "urn:ietf:params:oauth:grant-type:token-exchange",
      subject_token: idToken,
      subject_token_type: "urn:ietf:params:oauth:token-type:id_token",
      requested_token_type: "urn:shopify:params:oauth:token-type:offline-access-token",
      expiring: "1"
    },
    now
  )
}

/**
 * The shop's offline access token, renewed first when it has expired or nearly has, or null when the shop never
 * connected. Each renewal also brings a new refresh token, good for 90 days. When Shopify no longer takes the refresh
 * token, the Worker drops it and answers null, so the admin's next call connects the shop again.
 */
export async function accessToken(env: Env, shop: string, now = Date.now()) {
  const stored = await storedToken(env, shop)
  if (!stored) {
    return null
  }
  if (stored.accessTokenExpiresAt - now > renewWithin) {
    return stored.accessToken
  }
  const renewed = await requestToken(
    env,
    shop,
    { grant_type: "refresh_token", refresh_token: stored.refreshToken },
    now
  ).catch(async (error: unknown) => {
    if (!(error instanceof TokenRefusedError)) {
      throw error
    }
    await forgetShop(env, shop)
    return null
  })
  return renewed?.accessToken ?? null
}

/** Drops a shop's tokens, as when it uninstalls the app. */
export const forgetShop = (env: Env, shop: string) => env.TOKENS.delete(tokenKey(shop))

/** Every shop that has connected. */
export async function connectedShops(env: Env) {
  const shops: string[] = []
  let cursor: string | undefined
  do {
    const page = await env.TOKENS.list({ prefix: tokenPrefix, cursor })
    shops.push(...page.keys.map(({ name }) => name.slice(tokenPrefix.length)))
    cursor = page.list_complete ? undefined : page.cursor
  } while (cursor)
  return shops
}
