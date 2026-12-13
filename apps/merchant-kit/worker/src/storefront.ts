import { eq } from "drizzle-orm"
import {
  embedCode,
  otherStoreMarkup,
  productPolicyMarkup,
  type StorefrontCheck,
  themeName
} from "../../shared/storefrontCheck"
import { isBusy, retryAfter } from "./busyStore"
import { type Signer, storefrontSigner, visit } from "./crawlerSignatures"
import { database } from "./db"
import { structuredDataSettings } from "./db/schema"
import type { Env } from "./shopify"
import { type BusyWait, openStorefront, type Storefront } from "./structuredDataChecks"

/**
 * Seconds the check waits before trying a busy store again: Shopify's Retry-After up to the most, or the usual. Staff
 * wait for the answer, so a busy store gets one more try after a few seconds rather than a long wait.
 */
const busyWait: BusyWait = { usual: 2, least: 0, most: 5 }

const pause = (seconds: number) => new Promise((resolve) => setTimeout(resolve, seconds * 1000))

/** A storefront page, fetched as a visitor would, with the password's cookie when the store is closed, and signed. */
async function page(url: string, { cookie, sign }: Storefront) {
  const load = () => visit(url, { "user-agent": "Merchant Kit storefront check", ...(cookie ? { cookie } : {}) }, sign)
  const first = await load()
  if (!isBusy(first)) {
    return first
  }
  await pause(Math.min(busyWait.most, retryAfter(first) ?? busyWait.usual))
  return load()
}

const isPasswordPage = (response: Response) => new URL(response.url).pathname.startsWith("/password")

/** The handle of one product the storefront lists, from its public product feed. */
async function anyProductHandle(storefront: Storefront): Promise<string | undefined> {
  const response = await page(`${storefront.origin}/products.json?limit=1`, storefront)
  if (!response.ok || isPasswordPage(response)) {
    return undefined
  }
  const listed: unknown = await response.json().catch(() => null)
  const product =
    typeof listed === "object" && listed !== null && "products" in listed && Array.isArray(listed.products)
      ? listed.products[0]
      : undefined
  return typeof product?.handle === "string" ? product.handle : undefined
}

/** The password staff entered on the Issues page for a store behind one, which checks use too. */
async function savedPassword(env: Env, shop: string) {
  const saved = await database(env)
    .select({ password: structuredDataSettings.storefrontPassword })
    .from(structuredDataSettings)
    .where(eq(structuredDataSettings.shop, shop))
    .get()
  return saved?.password ?? null
}

/** Opens the storefront as a visitor, with the saved password for a closed store, trying a busy store once more. */
async function open(shop: string, password: string | null, sign: Signer) {
  const access = await openStorefront(shop, password, sign, busyWait)
  if (access.status !== "busy") {
    return access
  }
  await pause(access.wait)
  return openStorefront(shop, password, sign, busyWait)
}

/**
 * Checks the live storefront, as a visitor would see it: the structured data embed's output, the live theme, and what
 * else on the home page and a product page describes the store or its policies. A store behind a password is read
 * with the password staff entered on the Issues page.
 */
export async function checkStorefront(env: Env, shop: string): Promise<StorefrontCheck> {
  const access = await open(shop, await savedPassword(env, shop), await storefrontSigner(env, shop))
  if (access.status !== "open") {
    return { status: access.status }
  }
  const { storefront } = access
  const home = await page(`${storefront.origin}/`, storefront)
  if (isBusy(home)) {
    return { status: "busy" }
  }
  if (isPasswordPage(home)) {
    return { status: "password" }
  }
  if (!home.ok) {
    return { status: "unreachable" }
  }
  const html = await home.text()
  const handle = await anyProductHandle(storefront)
  const product = handle
    ? await page(`${storefront.origin}/products/${encodeURIComponent(handle)}`, storefront)
    : undefined
  return {
    status: "checked",
    embed: embedCode(html),
    theme: themeName(html),
    home: otherStoreMarkup(html),
    product: product?.ok ? productPolicyMarkup(await product.text()) : null
  }
}
