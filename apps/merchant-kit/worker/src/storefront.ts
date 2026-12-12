import {
  embedCode,
  otherStoreMarkup,
  productPolicyMarkup,
  type StorefrontCheck,
  themeName
} from "../../shared/storefrontCheck"

/** Storefront pages, fetched as a visitor would. A store behind a password sends every page to /password. */
const page = (url: string) => fetch(url, { headers: { "user-agent": "Merchant Kit storefront check" } })

const isPasswordPage = (response: Response) => new URL(response.url).pathname.startsWith("/password")

/** The handle of one product the storefront lists, from its public product feed. */
async function anyProductHandle(shop: string): Promise<string | undefined> {
  const response = await page(`https://${shop}/products.json?limit=1`)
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

/**
 * Checks the live storefront, as a visitor would see it: the structured data embed's output, the live theme, and what
 * else on the home page and a product page describes the store or its policies.
 */
export async function checkStorefront(shop: string): Promise<StorefrontCheck> {
  const home = await page(`https://${shop}/`)
  if (isPasswordPage(home)) {
    return { status: "password" }
  }
  if (!home.ok) {
    return { status: "unreachable" }
  }
  const html = await home.text()
  const handle = await anyProductHandle(shop)
  const product = handle ? await page(`https://${shop}/products/${encodeURIComponent(handle)}`) : undefined
  return {
    status: "checked",
    embed: embedCode(html),
    theme: themeName(html),
    home: otherStoreMarkup(html),
    product: product?.ok ? productPolicyMarkup(await product.text()) : null
  }
}
