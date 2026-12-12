// The Trust signals page's messages, under `trustSignals` in admin/locales/en.default.json.
import type { Translate } from "../../../shared/PackPriceTable"
import { fillValues, isTrustSignalValue, type StoreValues } from "../../../shared/trustSignals"

/** A Trust signals message by its key under `trustSignals`, such as `list.heading`. */
export type T = (key: string, options?: Record<string, string | number>) => string

export const scoped =
  (translate: Translate): T =>
  (key, options) =>
    translate(`trustSignals.${key}`, options)

/**
 * A sentence as plain text: each store value filled in where `values` has it, or named where it doesn't, such as
 * "Free shipping over free shipping minimum". For labels and lists, where a chip can't go.
 */
export const plainSentence = (text: string, values: StoreValues, t: T) =>
  fillValues(text, values) ??
  text.replace(/\{([a-z0-9_]+)\}/g, (match, name: string) =>
    isTrustSignalValue(name) ? (values[name] ?? t(`valuesLower.${name}`)) : match
  )
