import { isObject } from "../../shared/valueGuards"
import type { Env } from "./shopify"

const features = [
  "order-merge",
  "back-in-stock",
  "vacation",
  "structured-data",
  "blog-writer",
  "trust-signals",
  "offers",
  "rewards"
] as const
type Feature = (typeof features)[number]

export interface AppRegistration {
  feature: Feature
  clientId: string
  secret: string
  source: string
  origin: string
  handle?: string
  proxyPath?: string
}

function valid(value: unknown): value is AppRegistration {
  return (
    isObject(value) &&
    features.some((feature) => feature === value.feature) &&
    typeof value.clientId === "string" &&
    /^[a-zA-Z0-9_-]+$/.test(value.clientId) &&
    typeof value.secret === "string" &&
    !!value.secret.trim() &&
    typeof value.source === "string" &&
    /^aws\.partner\/shopify\.com\/[^/\s]+\/[^/\s]+$/.test(value.source) &&
    (value.handle === undefined ||
      (typeof value.handle === "string" && /^[a-z0-9][a-z0-9-]{0,63}$/.test(value.handle))) &&
    (value.proxyPath === undefined ||
      (typeof value.proxyPath === "string" && /^\/(apps|a|tools|community)\/[\w-]+$/.test(value.proxyPath))) &&
    typeof value.origin === "string" &&
    URL.canParse(value.origin) &&
    value.origin.startsWith("https://") &&
    new URL(value.origin).origin === value.origin
  )
}

/** A single installation owns the suite unless the deployment explicitly registers separate apps.
 * A feature's tables have exactly one owner. Never mix a suite credential with independent owners. */
export function registrations(env: Env): Env[] {
  if (env.app || env.SHOPIFY_APPS === undefined) {
    return [env]
  }
  let entries: unknown
  try {
    entries = JSON.parse(env.SHOPIFY_APPS)
  } catch {
    throw new Error("Invalid Shopify app configuration")
  }
  if (!Array.isArray(entries) || !entries.length || !entries.every(valid)) {
    throw new Error("Invalid Shopify app configuration")
  }
  for (const field of ["clientId", "secret", "source", "origin", "feature"] as const) {
    if (new Set(entries.map((entry) => entry[field])).size !== entries.length) {
      throw new Error("Duplicate Shopify app registration")
    }
  }
  if (new Set(entries.map((entry) => entry.handle ?? entry.feature)).size !== entries.length) {
    throw new Error("Duplicate Shopify app handle")
  }
  return entries.map(({ feature, origin, clientId, secret, source, handle = feature, proxyPath }) => ({
    ...env,
    SHOPIFY_APPS: undefined,
    app: { feature, origin, clientId, handle, proxyPath: proxyPath ?? "/apps/" + handle },
    SHOPIFY_CLIENT_ID: clientId,
    SHOPIFY_CLIENT_SECRET: secret,
    SHOPIFY_EVENT_SOURCE: source
  }))
}

export const owns = (env: Env, feature: Feature) => !env.app || env.app.feature === feature

export function forFeature(env: Env, feature: Feature) {
  const registration = registrations(env).find((candidate) => owns(candidate, feature))
  if (!registration) {
    throw new Error("No registration for queued work")
  }
  return registration
}

export function appKey(env: Env, key: string) {
  return env.app ? "app:" + env.app.clientId + ":" + key : key
}

/** The host selects credentials. Shopify still authenticates the shop and audience with those credentials. */
export function allowsApi(env: Env, path: string) {
  if (!env.app) {
    return true
  }
  const [area, kind] = path.split("/").filter(Boolean)
  if (area === "sender") {
    return ["back-in-stock", "order-merge", "vacation", "structured-data"].includes(env.app.feature)
  }
  if (area === "templates") {
    return env.app.feature === kind
  }
  if (area === "restock") {
    return owns(env, "back-in-stock")
  }
  if (area === "storefront-check") {
    return owns(env, "structured-data")
  }
  return area === env.app.feature
}
