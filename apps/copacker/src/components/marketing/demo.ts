import { useFormatter, useTranslations } from "use-intl"

// The order the pages follow, PO-1048: Harbor Goods buys 1,200 Ridge bottles from Lotus Manufacturing, which Bayline
// Freight carries to Amazon. Names stay as they are in every language; dates, money and counts follow the reader's.
export const people = { seller: "Harbor Goods", supplier: "Lotus Manufacturing", forwarder: "Bayline Freight" }
export const orderNumber = "PO-1048"
// For running text, where a line would otherwise break after the hyphen.
export const orderNumberInText = "PO-\u20601048"
export const productName = "Ridge bottle"

export function useDemo() {
  const format = useFormatter()
  const t = useTranslations("marketing.demo")
  return {
    // A day of the order's year, 2026, such as Sep 2. In a sentence the month is written out.
    day: (month: number, day: number, style: "short" | "long" = "short") =>
      format.dateTime(new Date(Date.UTC(2026, month - 1, day)), { month: style, day: "numeric", timeZone: "UTC" }),
    number: (value: number) => format.number(value),
    percent: (value: number) => format.number(value / 100, { style: "percent" }),
    money: (value: number, digits = 0) =>
      format.number(value, {
        style: "currency",
        currency: "USD",
        currencyDisplay: "narrowSymbol",
        minimumFractionDigits: digits,
        maximumFractionDigits: digits
      }),
    units: (count: number) => t("units", { count }),
    cartons: (count: number) => t("cartons", { count })
  }
}
