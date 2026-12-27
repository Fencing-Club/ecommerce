import type { Service } from "../../shared/googleComparisons"
import {
  type ImpressionRow,
  type Inspection,
  readImpressions,
  readInspection,
  readSites,
  searchConsoleScope,
  type Site
} from "../../shared/searchConsole"
// Google's side of Search Console: the sign-in staff go through to connect a Google account, the tokens it gives, and
// the Search Console API calls the Worker makes with them. Every call is read-only. See docs/search-console.md.
import { isObject } from "../../shared/valueGuards"
import type { Env } from "./shopify"

const authorizeEndpoint = "https://accounts.google.com/o/oauth2/v2/auth"
const tokenEndpoint = "https://oauth2.googleapis.com/token"
const revokeEndpoint = "https://oauth2.googleapis.com/revoke"
export const sitesEndpoint = "https://www.googleapis.com/webmasters/v3/sites"
const inspectEndpoint = "https://searchconsole.googleapis.com/v1/urlInspection/index:inspect"

/** Google refused the refresh token: staff removed Merchant Kit's access, or the token expired. */
export class GoogleAccessLostError extends Error {
  constructor() {
    super("Google refused the refresh token")
  }
}

/** Google refused a Search Console call, such as 429 when the property's daily inspections are used up. */
export class GoogleError extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(`Google answered ${status}: ${message}`)
  }
}

const base64Url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "")

/** A random value for a state or a PKCE verifier. */
export const randomToken = () => base64Url(crypto.getRandomValues(new Uint8Array(32)))

/** Base64url of a SHA-256 digest, for PKCE and the service-specific login identifier. */
async function digest(value: string) {
  return base64Url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))))
}

/**
 * Google's sign-in for Search Console. It always asks which account, so staff can connect another one, and always
 * asks for consent, so Google gives a refresh token each time.
 */
type Client = Pick<Env, "GOOGLE_CLIENT_ID" | "GOOGLE_CLIENT_SECRET">
export async function authorizeUrl(
  env: Client,
  redirectUri: string,
  state: string,
  verifier: string,
  scope = searchConsoleScope
) {
  const url = new URL(authorizeEndpoint)
  url.search = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: `openid ${scope}`,
    access_type: "offline",
    prompt: "select_account consent",
    state,
    code_challenge: await digest(verifier),
    code_challenge_method: "S256"
  }).toString()
  return url.href
}

/** Workers only support follow and manual. Never forward credentials or parse a redirect as a Google response. */
async function fetchGoogle(url: string, init: RequestInit) {
  const response = await fetch(url, { ...init, redirect: "manual" })
  if (response.status >= 300 && response.status < 400) {
    throw new GoogleError(response.status, "Unexpected redirect")
  }
  return response
}

async function tokenRequest(env: Client, fields: Record<string, string>) {
  const response = await fetchGoogle(tokenEndpoint, {
    signal: AbortSignal.timeout(12000),
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, ...fields })
  })
  const body: unknown = await response.json().catch(() => null)
  return { response, body: isObject(body) ? body : {} }
}

/** Trades the code Google's sign-in gave for tokens, and the scopes staff allowed. */
export async function exchangeCode(env: Client, code: string, redirectUri: string, verifier: string, service: Service) {
  const { response, body } = await tokenRequest(env, {
    code,
    redirect_uri: redirectUri,
    grant_type: "authorization_code",
    code_verifier: verifier
  })
  if (!response.ok || typeof body.access_token !== "string") {
    throw new GoogleError(response.status, "Sign-in failed")
  }
  const scopes = typeof body.scope === "string" ? body.scope.split(" ") : []
  // Ask Google directly for the subject of this access token. Never decode an unverified ID token.
  const user = scopes.includes("openid")
    ? await googleRequest(body.access_token, "https://openidconnect.googleapis.com/v1/userinfo")
    : null
  const subjectHash =
    isObject(user) && typeof user.sub === "string" && /^[!-~]{1,255}$/.test(user.sub)
      ? await digest(`merchant-kit:\u0000${service}\u0000${user.sub}`)
      : null
  return {
    accessToken: body.access_token,
    refreshToken: typeof body.refresh_token === "string" ? body.refresh_token : null,
    scopes,
    subjectHash
  }
}

/** A fresh access token from a refresh token. Throws GoogleAccessLostError when Google no longer takes it. */
export async function accessFor(env: Client, refreshToken: string) {
  const { response, body } = await tokenRequest(env, { refresh_token: refreshToken, grant_type: "refresh_token" })
  if (body.error === "invalid_grant") {
    throw new GoogleAccessLostError()
  }
  if (!response.ok || typeof body.access_token !== "string") {
    throw new GoogleError(response.status, "Refresh failed")
  }
  return body.access_token
}

/** Tells Google to drop a token, so Merchant Kit's access ends at Google too. */
export async function revokeToken(token: string) {
  const response = await fetchGoogle(revokeEndpoint, {
    signal: AbortSignal.timeout(10000),
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ token })
  })
  if (!response.ok) {
    throw new GoogleError(response.status, "Revocation failed")
  }
}

export async function googleRequest(accessToken: string, url: string, body?: unknown) {
  const response = await fetchGoogle(url, {
    signal: AbortSignal.timeout(15000),
    method: body === undefined ? "GET" : "POST",
    headers: {
      authorization: `Bearer ${accessToken}`,
      ...(body === undefined ? {} : { "content-type": "application/json" })
    },
    body: body === undefined ? undefined : JSON.stringify(body)
  })
  const answer: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    throw new GoogleError(response.status, "Request failed")
  }
  return answer
}

/** The Search Console properties the account can see. */
export async function listSites(accessToken: string): Promise<Site[]> {
  return readSites(await googleRequest(accessToken, sitesEndpoint))
}

/** What Google's index says about one page of a property, in English so its messages match Merchant Kit's rules. */
export async function inspectUrl(accessToken: string, siteUrl: string, url: string): Promise<Inspection> {
  const inspection = readInspection(
    await googleRequest(accessToken, inspectEndpoint, { inspectionUrl: url, siteUrl, languageCode: "en-US" }),
    siteUrl
  )
  if (!inspection) {
    throw new GoogleError(200, "URL Inspection gave no result")
  }
  return inspection
}

/** A property's impressions with one search appearance, day by day between two dates (`YYYY-MM-DD`, Pacific). */
export async function appearanceImpressions(
  accessToken: string,
  siteUrl: string,
  appearance: string,
  dates: { start: string; end: string },
  scope: string
): Promise<ImpressionRow[]> {
  return readImpressions(
    await googleRequest(accessToken, `${sitesEndpoint}/${encodeURIComponent(siteUrl)}/searchAnalytics/query`, {
      startDate: dates.start,
      endDate: dates.end,
      dimensions: ["date"],
      dimensionFilterGroups: [
        {
          filters: [
            { dimension: "searchAppearance", operator: "equals", expression: appearance },
            {
              dimension: "page",
              operator: "includingRegex",
              expression: "^" + scope.replace(/[^a-zA-Z0-9:/_-]/g, "\\$&")
            }
          ]
        }
      ],
      rowLimit: 100
    })
  )
}
