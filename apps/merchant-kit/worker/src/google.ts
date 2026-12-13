// Google's side of Search Console: the sign-in staff go through to connect a Google account, the tokens it gives, and
// the Search Console API calls the Worker makes with them. Every call is read-only. See docs/search-console.md.
import {
  type ImpressionRow,
  type Inspection,
  readImpressions,
  readInspection,
  readSites,
  searchConsoleScope,
  type Site
} from "../../shared/searchConsole"
import type { Env } from "./shopify"

const authorizeEndpoint = "https://accounts.google.com/o/oauth2/v2/auth"
const tokenEndpoint = "https://oauth2.googleapis.com/token"
const revokeEndpoint = "https://oauth2.googleapis.com/revoke"
const sitesEndpoint = "https://www.googleapis.com/webmasters/v3/sites"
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

/** The PKCE challenge for a verifier: its SHA-256, base64url. */
async function challenge(verifier: string) {
  return base64Url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))))
}

/**
 * Google's sign-in for Search Console. It always asks which account, so staff can connect another one, and always
 * asks for consent, so Google gives a refresh token each time.
 */
export async function authorizeUrl(env: Env, redirectUri: string, state: string, verifier: string) {
  const url = new URL(authorizeEndpoint)
  url.search = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: searchConsoleScope,
    access_type: "offline",
    prompt: "select_account consent",
    state,
    code_challenge: await challenge(verifier),
    code_challenge_method: "S256"
  }).toString()
  return url.href
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null

async function tokenRequest(env: Env, fields: Record<string, string>) {
  const response = await fetch(tokenEndpoint, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, ...fields })
  })
  const body: unknown = await response.json().catch(() => null)
  return { response, body: isObject(body) ? body : {} }
}

/** Trades the code Google's sign-in gave for tokens, and the scopes staff allowed. */
export async function exchangeCode(env: Env, code: string, redirectUri: string, verifier: string) {
  const { response, body } = await tokenRequest(env, {
    code,
    redirect_uri: redirectUri,
    grant_type: "authorization_code",
    code_verifier: verifier
  })
  if (!response.ok || typeof body.access_token !== "string") {
    throw new GoogleError(response.status, String(body.error ?? "no access token"))
  }
  return {
    accessToken: body.access_token,
    refreshToken: typeof body.refresh_token === "string" ? body.refresh_token : null,
    scopes: typeof body.scope === "string" ? body.scope.split(" ") : []
  }
}

/** A fresh access token from a refresh token. Throws GoogleAccessLostError when Google no longer takes it. */
export async function accessFor(env: Env, refreshToken: string) {
  const { response, body } = await tokenRequest(env, { refresh_token: refreshToken, grant_type: "refresh_token" })
  if (body.error === "invalid_grant") {
    throw new GoogleAccessLostError()
  }
  if (!response.ok || typeof body.access_token !== "string") {
    throw new GoogleError(response.status, String(body.error ?? "no access token"))
  }
  return body.access_token
}

/** Tells Google to drop a token, so Merchant Kit's access ends at Google too. */
export async function revokeToken(token: string) {
  await fetch(revokeEndpoint, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ token })
  })
}

async function call(accessToken: string, url: string, body?: unknown) {
  const response = await fetch(url, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      authorization: `Bearer ${accessToken}`,
      ...(body === undefined ? {} : { "content-type": "application/json" })
    },
    body: body === undefined ? undefined : JSON.stringify(body)
  })
  const answer: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const error = isObject(answer) && isObject(answer.error) ? answer.error.message : undefined
    throw new GoogleError(response.status, typeof error === "string" ? error : response.statusText)
  }
  return answer
}

/** The Search Console properties the account can see. */
export async function listSites(accessToken: string): Promise<Site[]> {
  return readSites(await call(accessToken, sitesEndpoint))
}

/** What Google's index says about one page of a property, in English so its messages match Merchant Kit's rules. */
export async function inspectUrl(accessToken: string, siteUrl: string, url: string): Promise<Inspection> {
  const inspection = readInspection(
    await call(accessToken, inspectEndpoint, { inspectionUrl: url, siteUrl, languageCode: "en-US" })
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
  dates: { start: string; end: string }
): Promise<ImpressionRow[]> {
  return readImpressions(
    await call(accessToken, `${sitesEndpoint}/${encodeURIComponent(siteUrl)}/searchAnalytics/query`, {
      startDate: dates.start,
      endDate: dates.end,
      dimensions: ["date"],
      dimensionFilterGroups: [
        { filters: [{ dimension: "searchAppearance", operator: "equals", expression: appearance }] }
      ],
      rowLimit: 100
    })
  )
}
