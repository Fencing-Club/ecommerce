// Shopify's answers when it throttles a storefront visitor (429) or is briefly down (503), which a later try gets past.
// A structured data check waits and reads again (docs/structured-data-issues.md); the Structured data page's storefront
// check tries once more after a few seconds (docs/sync-worker.md).

/** Whether Shopify answered that it's busy: throttling the visitor (429) or briefly down (503). */
export const isBusy = (response: Response) => response.status === 429 || response.status === 503

/** The seconds a busy answer asks to wait, from Retry-After as seconds or a date, or undefined when it doesn't say. */
export function retryAfter(response: Response, now = Date.now()): number | undefined {
  const header = response.headers.get("retry-after")?.trim() ?? ""
  // A missing or unreadable date parses as NaN.
  const seconds = /^\d+$/.test(header) ? Number(header) : (Date.parse(header) - now) / 1000
  return Number.isFinite(seconds) ? Math.max(0, Math.ceil(seconds)) : undefined
}
