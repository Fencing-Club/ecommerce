// Shopify's side of the Worker: checking requests from the admin and through the app proxy, and keeping each shop's
// expiring offline access token, which Shopify renews with a refresh token. See docs/sync-worker.md.
import { type AdminQuery, adminApiVersion } from "../../shared/adminApi"
import { appKey, type AppRegistration } from "./apps"
import type { EmbeddingService, VectorStore } from "./blogWriter/embeddings"
import { pauseInstallation, registerInstallation } from "./installation"

/** The part of a Workers KV namespace the Worker uses. */
export interface TokenStore {
  get(key: string, type: "json"): Promise<unknown>
  /** `expirationTtl` drops the value after that many seconds. */
  put(key: string, value: string, options?: { expirationTtl: number }): Promise<void>
  delete(key: string): Promise<void>
  list(options: {
    prefix: string
    limit?: number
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
  send(
    message: {
      shop: string
      checkId: number
      alertRetry?: 0 | 1 | 2
      /** A lost provider receipt requires a claim. A killed consumer might have stopped before claiming. */
      resumeAlert?: true | "if-claimed"
      alertScope?: { preferences?: string; recipient?: string }
    },
    options?: { delaySeconds?: number }
  ): Promise<void>
}

/** A Workers rate limiting binding. */
export interface RateLimit {
  limit(options: { key: string }): Promise<{ success: boolean }>
}

export interface Env {
  BLOG_CONTENT?: import("./blogWriter/storage").ContentBucket
  BLOG_JOBS?: {
    send(message: { installation: string; job: string }, options?: { delaySeconds: number }): Promise<void>
    sendBatch?(messages: { body: { installation: string; job: string } }[]): Promise<void>
  }
  BLOG_SHOPS?: string
  DATAFORSEO_API_KEY?: string
  BLOG_SEARCH_MARKETS?: Record<string, unknown> | string
  BLOG_SEARCH_OPPORTUNITIES?: Record<string, unknown>
  FIRECRAWL_API_KEY?: string
  BLOG_FEEDS?: string
  BLOG_FETCH?: import("./blogWriter/archive").ArchiveQueue
  BLOG_CLEAN?: import("./blogWriter/archive").ArchiveQueue
  BLOG_EMBED?: import("./blogWriter/archive").ArchiveQueue
  BLOG_AI?: EmbeddingService
  BLOG_VECTORS?: VectorStore
  BLOG_CLEAN_MODEL?: string
  BLOG_CLEAN_DAILY_LIMIT?: string
  BLOG_WRITES?: "draft" | "publish"
  BLOG_MODELS?: { writer?: string; reviewer?: string; editor?: string }
  BLOG_EVALUATIONS?: "on" | "off"
  BLOG_MODEL_OPTIONS?: string
  OPENROUTER_API_KEY?: string
  LANGFUSE_PUBLIC_KEY?: string
  LANGFUSE_SECRET_KEY?: string
  /** The embedded admin's built files. See docs/embedded-admin.md. */
  ASSETS: { fetch(request: Request): Promise<Response> }
  /**
   * Each connected shop's tokens, under the installation prefix, its crawler signatures, under `crawler:<domain>`, and
   * Search Console's sign-ins in progress.
   */
  TOKENS: TokenStore
  /** Each shop's sending address, email templates, back-in-stock requests and structured data checks. See docs/database.md. */
  DATA: Database
  /** Caps how often one shopper can ask for alerts. */
  SIGNUP_LIMIT: RateLimit
  /** Only explicit staff checks on public storefronts can use a fresh browser session. */
  COVERAGE_BROWSER?: {
    script(code: string, options: { library: "playwright"; timeout: number; keepAlive: number }): Promise<Response>
  }
  COVERAGE_LIMIT?: RateLimit
  /** Structured data checks, a few pages at a time. */
  CHECKS: CheckQueue
  SHOPIFY_CLIENT_ID: string
  SHOPIFY_CLIENT_SECRET: string
  SHOPIFY_EVENT_SOURCE: string
  /** Secret JSON registry of independently installed apps. app is resolved internally at ingress. */
  SHOPIFY_APPS?: string
  app?: Required<Pick<AppRegistration, "feature" | "origin" | "clientId" | "handle" | "proxyPath">>
  /** A Resend API key with full access, which sends email and adds and verifies each shop's sending domain. */
  RESEND_API_KEY: string
  RESTOCK_DELIVERY_EVENTS?: string
  RESEND_WEBHOOK_SECRET?: string
  /** The app's own address, which a shop's email comes from until the shop verifies a domain of its own. */
  SERVICE_ORIGIN: string
  DEFAULT_SENDER: string
  /** The app's Google OAuth client, for Search Console. Its secret is a Worker secret. See docs/search-console.md. */
  GOOGLE_CLIENT_ID: string
  GOOGLE_CLIENT_SECRET: string
  /** Separate project so that disconnecting one Google service cannot revoke the other. */
  MERCHANT_CLIENT_ID?: string
  MERCHANT_CLIENT_SECRET?: string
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
      redirect: "manual",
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

/** The shop never opened the app, so the Worker can't reach its Admin API. */
export class NotConnectedError extends Error {}

/** Use for operations that cannot proceed without an established installation. */
export async function requireShopAdmin(env: Env, shop: string) {
  const admin = await shopAdmin(env, shop)
  if (!admin) {
    throw new NotConnectedError(`${shop} never connected`)
  }
  return admin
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
  connectedAt?: number
  verifiedAt?: number
  verifiedProof?: string
  accessToken: string
  accessTokenExpiresAt: number
  refreshToken: string
  refreshTokenExpiresAt: number
}

const isStoredToken = (value: unknown): value is StoredToken =>
  typeof value === "object" &&
  value !== null &&
  (!("connectedAt" in value) || typeof value.connectedAt === "number") &&
  (!("verifiedProof" in value) || typeof value.verifiedProof === "string") &&
  (!("verifiedAt" in value) || typeof value.verifiedAt === "number") &&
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

const tokenPrefix = (env: Env) => appKey(env, "shop:")
const tokenKey = (env: Env, shop: string) => tokenPrefix(env) + shop

async function storedToken(env: Env, shop: string) {
  const stored = await env.TOKENS.get(tokenKey(env, shop), "json")
  return isStoredToken(stored) ? stored : null
}

/** Missing credentials and undated installations are not evidence of a reinstall. */
export async function installedAfter(env: Env, shop: string, time: number) {
  const connectedAt = (await storedToken(env, shop))?.connectedAt
  return connectedAt !== undefined && connectedAt > time
}

/** Shopify turned down a token request: the ID token or refresh token it was given is no good. */
class TokenRefusedError extends Error {}

async function requestToken(env: Env, shop: string, params: Record<string, string>, now: number) {
  const response = await fetch(`https://${shop}/admin/oauth/access_token`, {
    method: "POST",
    redirect: "manual",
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
  return token
}

const day = 24 * 60 * 60 * 1000

/** A shop that connects again with more than this left on its refresh token keeps the token it has. */
const reconnectWithin = 30 * day

/** An access token this close to expiring is renewed before use. */
const renewWithin = 60 * 1000

/** Probe only the installation, without asking for shop or staff data. Only a definitive rejection
 * starts a new authorization. A transient API failure must not discard a working connection. */
async function accepted(shop: string, token: string) {
  const response = await fetch(`https://${shop}/admin/api/${adminApiVersion}/graphql.json`, {
    method: "POST",
    redirect: "manual",
    headers: { "content-type": "application/json", "x-shopify-access-token": token },
    body: JSON.stringify({ query: "query InstalledApp { currentAppInstallation { id } }" })
  })
  if (response.status === 401) {
    return false
  }
  if (!response.ok) {
    throw new Error("Cannot confirm app installation")
  }
  const body: { data?: { currentAppInstallation?: { id?: string } }; errors?: unknown[] } = await response.json()
  if (body.errors?.length || !body.data?.currentAppInstallation?.id) {
    throw new Error("Incomplete app installation check")
  }
  return true
}

const erasingKey = (env: Env, shop: string) => appKey(env, "erasing:" + shop)

/** Ignore a late response from an earlier token request, including a failed refresh. */
async function stillCurrent(env: Env, shop: string, expected: StoredToken | null) {
  const current = await storedToken(env, shop)
  return current?.refreshToken === expected?.refreshToken && current?.connectedAt === expected?.connectedAt
}

async function keep(env: Env, shop: string, expected: StoredToken | null, token: StoredToken) {
  if ((await env.TOKENS.get(erasingKey(env, shop), "json")) || !(await stillCurrent(env, shop, expected))) {
    return false
  }
  if (!expected && env.app) {
    await registerInstallation(env, shop, env.app.clientId)
  }
  await env.TOKENS.put(tokenKey(env, shop), JSON.stringify(token))
  return true
}

/** Cache a positive check for this exact signed admin token and credential only. A second
 * staff member or a reopened app cannot inherit another session's authorization. */
const confirmed = new Map<string, number>()
const proofLifetime = 60_000
function remember(proof: string, now: number) {
  if (confirmed.size >= 512) {
    const oldest = confirmed.keys().next()
    if (!oldest.done) {
      confirmed.delete(oldest.value)
    }
  }
  confirmed.set(proof, now)
}

export async function connectShop(env: Env, shop: string, idToken: string, now = Date.now(), explicit = true) {
  if (await env.TOKENS.get(erasingKey(env, shop), "json")) {
    throw new Error("Shop cleanup in progress")
  }
  const proof = await signHex(env.SHOPIFY_CLIENT_SECRET, idToken)
  let stored = await storedToken(env, shop)
  let since = stored?.connectedAt
  if (stored) {
    const key = await signHex(proof, JSON.stringify([shop, stored.accessToken, stored.connectedAt]))
    const verifiedAt = stored.verifiedProof === proof ? stored.verifiedAt : confirmed.get(key)
    if (
      !explicit &&
      verifiedAt !== undefined &&
      verifiedAt <= now &&
      now - verifiedAt < proofLifetime &&
      stored.accessTokenExpiresAt - now > renewWithin
    ) {
      return
    }
    const token = await accessToken(env, shop, now)
    if (token) {
      const current = await storedToken(env, shop)
      if (current?.accessToken !== token || current.connectedAt !== stored.connectedAt) {
        throw new Error("Authorization changed")
      }
      stored = current
      if (await accepted(shop, token)) {
        if (stored.refreshTokenExpiresAt - now > reconnectWithin) {
          if (!stored.verifiedAt || now - stored.verifiedAt >= proofLifetime) {
            if (!(await keep(env, shop, stored, { ...stored, verifiedAt: now, verifiedProof: proof }))) {
              throw new Error("Authorization changed")
            }
          } else if (!(await stillCurrent(env, shop, stored))) {
            throw new Error("Authorization changed")
          }
          remember(await signHex(proof, JSON.stringify([shop, token, stored.connectedAt])), now)
          return
        }
      } else {
        if (!(await stillCurrent(env, shop, stored))) {
          throw new Error("Authorization changed")
        }
        await pauseInstallation(env, shop)
        if (!(await stillCurrent(env, shop, stored))) {
          throw new Error("Authorization changed")
        }
        await env.TOKENS.delete(tokenKey(env, shop))
        stored = null
        since = now
      }
    } else {
      if (await storedToken(env, shop)) {
        throw new Error("Authorization changed")
      }
      stored = null
      since = now
    }
  }
  const token = await requestToken(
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
  if (
    !(await keep(env, shop, stored, { ...token, connectedAt: since ?? now, verifiedAt: now, verifiedProof: proof }))
  ) {
    throw new Error("Shop authorization changed during connection")
  }
}

export async function accessToken(env: Env, shop: string, now = Date.now()) {
  const stored = await storedToken(env, shop)
  if (!stored) {
    return null
  }
  if (stored.accessTokenExpiresAt - now > renewWithin) {
    return stored.accessToken
  }
  try {
    const token = await requestToken(
      env,
      shop,
      { grant_type: "refresh_token", refresh_token: stored.refreshToken },
      now
    )
    if (!(await keep(env, shop, stored, { ...token, connectedAt: stored.connectedAt, verifiedAt: now }))) {
      return null
    }
    return token.accessToken
  } catch (error) {
    if (!(error instanceof TokenRefusedError)) {
      throw error
    }
    if (await stillCurrent(env, shop, stored)) {
      await pauseInstallation(env, shop)
      if (await stillCurrent(env, shop, stored)) {
        await env.TOKENS.delete(tokenKey(env, shop))
      }
    }
    return null
  }
}

/** Never run old operational work under a later connection. Customer privacy requests are handled separately. */
export async function currentShopEvent(env: Env, shop: string, triggeredAt: number | undefined) {
  const stored = await storedToken(env, shop)
  if (!stored) {
    return false
  }
  if (stored.connectedAt === undefined) {
    return true
  }
  if (triggeredAt === undefined) {
    throw new Error("Missing Shopify event time")
  }
  return triggeredAt >= stored.connectedAt
}

/** Privacy cleanup can be retried after provider errors. Keep a failed cleanup closed to reconnects. */
export async function endInstallation(
  env: Env,
  shop: string,
  triggeredAt: number | undefined,
  erase?: () => Promise<void>
) {
  const stored = await storedToken(env, shop)
  if (stored?.connectedAt) {
    if (triggeredAt === undefined) {
      throw new Error("Missing Shopify event time")
    }
    if (triggeredAt < stored.connectedAt) {
      if (erase) {
        console.warn("Stale shop redaction needs review for pre-installation records")
      }
      return
    }
  }
  if (erase) {
    await env.TOKENS.put(erasingKey(env, shop), "true", { expirationTtl: 3600 })
  }
  if (!(await stillCurrent(env, shop, stored))) {
    if (erase) {
      await env.TOKENS.delete(erasingKey(env, shop))
    }
    return
  }
  if (stored) {
    await env.TOKENS.delete(tokenKey(env, shop))
  }
  await pauseInstallation(env, shop)
  if (erase) {
    await erase()
    await env.TOKENS.delete(erasingKey(env, shop))
  }
}

/** Read only as many connected shops as a scheduled pass can serve. Never persist access tokens with the cursor. */
export async function connectedShopPage(env: Env, cursor?: string, limit?: number) {
  const page = await env.TOKENS.list({ prefix: tokenPrefix(env), cursor, limit })
  const next = page.list_complete ? undefined : page.cursor
  if (!page.list_complete && (!next || next === cursor)) {
    throw new Error("Missing or repeated shop cursor")
  }
  return { shops: page.keys.map(({ name }) => name.slice(tokenPrefix(env).length)), next }
}

/** Every shop that has connected. */
export async function connectedShops(env: Env) {
  const shops: string[] = []
  let cursor: string | undefined
  do {
    const page = await connectedShopPage(env, cursor)
    shops.push(...page.shops)
    cursor = page.next
  } while (cursor)
  return shops
}
