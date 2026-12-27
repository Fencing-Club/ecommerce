/** URL percent escapes are case insensitive. Keep path case and encoded delimiters intact. */
export const productPath = (path: string) => path.replace(/%[\da-f]{2}/gi, (escape) => escape.toUpperCase())

export const matchesHandle = (path: string, handle: string) =>
  productPath(path).endsWith("/products/" + encodeURIComponent(handle))

export function decimal(s: string) {
  return s
    .replace(/^0+(?=\d)/, "")
    .replace(/(\.\d*?)0+$/, "$1")
    .replace(/\.$/, "")
}

/** Both Google price sources use at most six decimal places. Keep all the digits when comparing them. */
export function belowRegularPrice(sale: string, regular: string) {
  function micros(value: string) {
    if (!/^\d{1,14}(?:\.\d{1,6})?$/.test(value)) {
      return 0n
    }
    const [whole, fraction = ""] = value.split(".")
    return BigInt(whole + fraction.padEnd(6, "0"))
  }
  const active = micros(sale)
  return active > 0n && active < micros(regular)
}

/** A Shopify barcode can also contain a shop's private identifier. Only compare complete GTINs. */
export function gtinValue(value: unknown) {
  if (typeof value !== "string" || !/^(?:\d{8}|\d{12,14})$/.test(value) || /^0+$/.test(value)) {
    return
  }
  const sum = [...value].reverse().reduce((total, digit, i) => total + Number(digit) * (i % 2 ? 3 : 1), 0)
  return sum % 10 === 0 ? value : undefined
}

export function comparableGtin(value: string | undefined) {
  return gtinValue(value)?.padStart(14, "0") ?? (value || null)
}

const tracking = new Set([
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
  "utm_id",
  "gclid",
  "srsltid"
])

/** Match a Shopify landing page without ever fetching or storing a feed's query string. */
export function landingPage(raw: unknown, scope: string, country?: string, currency?: string) {
  if (typeof raw !== "string" || !URL.canParse(raw)) {
    return
  }
  const link = new URL(raw)
  const params = link.searchParams
  const variant = params.get("variant") ?? ""
  if (
    !link.href.startsWith(scope) ||
    link.hash ||
    link.username ||
    link.password ||
    !/^\d{1,22}$/.test(variant) ||
    !/\/products\/[^/]+$/.test(link.pathname) ||
    /%(?:2f|2e|5c|25)/i.test(link.pathname)
  ) {
    return
  }
  const seen = new Set<string>()
  for (const [key, value] of params) {
    if (
      seen.has(key) ||
      (!tracking.has(key) &&
        key !== "variant" &&
        !(key === "country" && value === country) &&
        !(key === "currency" && value === currency))
    ) {
      return
    }
    seen.add(key)
  }
  return { variant, path: productPath(link.pathname) }
}
