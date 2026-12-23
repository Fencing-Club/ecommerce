import { useLocale } from "use-intl"
import { direction, isLocale } from "@/i18n/locales"

// The reader's direction, for the words inside a picture that itself always runs left to right.
export function useDir() {
  const locale = useLocale()
  return isLocale(locale) ? direction(locale) : "ltr"
}
