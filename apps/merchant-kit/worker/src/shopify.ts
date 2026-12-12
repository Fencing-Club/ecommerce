// Shopify's side of the sync Worker: checking requests from the admin and from webhooks, and keeping each shop's
// expiring offline access token, which Shopify renews with a refresh token. See docs/sync-worker.md.

/** The part of a Workers KV namespace the Worker uses. */
export interface TokenStore {
  get(key: string, type: "json"): Promise<unknown>
  put(key: string, value: string): Promise<void>
  delete(key: string): Promise<void>
  list(options: {
    prefix: string
    cursor?: string
  }): Promise<{ keys: { name: string }[]; list_complete: boolean; cursor?: string }>
}

export interface Env {
  /** The embedded admin's built files. See docs/app-home.md. */
  ASSETS: { fetch(request: Request): Promise<Response> }
  /** Each connected shop's tokens, under `shop:<domain>`. */
  TOKENS: TokenStore
  SHOPIFY_CLIENT_ID: string
  SHOPIFY_CLIENT_SECRET: string
}

export const shopDomain = /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/

const encoder = new TextEncoder()
const decoder = new TextDecoder()

const hmacKey = (secret: string) =>
  crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"])

const base64Bytes = (text: string) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0))

const base64UrlBytes = (text: string) =>
  base64Bytes(
    text
      .replace(/-/g, "+")
      .replace(/_/g, "/")
      .padEnd(Math.ceil(text.length / 4) * 4, "=")
  )

/** Whether a webhook carries Shopify's signature: an HMAC-SHA256 of the raw body with the app's secret, in base64. */
export async function isSignedWebhook(body: ArrayBuffer, signature: string | null, secret: string) {
  if (!signature) {
    return false
  }
  try {
    return await crypto.subtle.verify("HMAC", await hmacKey(secret), base64Bytes(signature), body)
  } catch {
    return false
  }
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
async function requestToken(env: Env, shop: string, params: Record<string, string>, now: number) {
  const response = await fetch(`https://${shop}/admin/oauth/access_token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams({ client_id: env.SHOPIFY_CLIENT_ID, client_secret: env.SHOPIFY_CLIENT_SECRET, ...params })
  })
  const body: unknown = await response.json().catch(() => null)
  if (!response.ok || !isTokenResponse(body)) {
    throw new Error(`Shopify refused a token for ${shop} (${response.status})`)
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
 * connected. Each renewal also brings a new refresh token, good for 90 days.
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
  )
  return renewed.accessToken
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
