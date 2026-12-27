import type { GoogleOverview, Market, ProductComparison, Service } from "../../../shared/googleComparisons"
import type { Translate } from "../../../shared/translate"
import type { AdminApi, I18n } from "../adminApi"
import { WorkerError } from "../workerApi"

export const googlePath = "/api/structured-data/google"
export const words =
  (api: AdminApi): Translate =>
  (name, opts) =>
    api.i18n.translate("structuredData.google." + name, opts)
export type Scope = { path?: string; variant?: string }
export type View = { page: "connections" } | { page: "merchant" | "search"; filter?: string; scope?: Scope }
export type GoogleProps = {
  api: AdminApi
  zone: string
  onCoverage: (path: string) => void
}
export type ReportProps = GoogleProps & {
  overview: GoogleOverview
  t: Translate
  onRefresh: (service: Service) => void
  busy: boolean
  onBack: () => void
  filter?: string
  scope?: Scope
}
export type Connected = Extract<GoogleOverview["merchant"], { market: Market }>
export function dateText(i18n: I18n, time: number | null | undefined, zone: string) {
  return time
    ? i18n.formatDate(new Date(time), {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
        timeZone: zone,
        timeZoneName: "short"
      })
    : "—"
}
export const marketText = (i18n: I18n, market: Market, t: Translate) =>
  i18n.formatCountry(market.country) +
  ", " +
  (new Intl.DisplayNames(i18n.locale, { type: "language" }).of(market.language) ?? market.language) +
  ", " +
  t(market.destination)
export const errorText = (error: unknown, t: Translate) =>
  t(
    error instanceof WorkerError &&
      error.code &&
      ["disabled", "permission", "owner", "denied", "failed", "changed", "limited", "lost"].includes(error.code)
      ? error.code
      : "failed"
  )
export const priceText = (i18n: I18n, price: string, currency?: string) =>
  currency && /^[A-Z]{3}$/.test(currency) && /^\d+(\.\d+)?$/.test(price)
    ? i18n.formatCurrency(Number(price), { currency })
    : price
export const optionText = (row: ProductComparison) => [row.option, row.sku || row.offer].filter(Boolean).join(" / ")
