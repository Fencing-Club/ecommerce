// The Trust signals page's messages, under `trustSignals` in admin/locales/en.default.json.
import type { Translate } from "../../../shared/translate"
import { fillValues, isTrustSignalValue, type StoreValues } from "../../../shared/trustSignals"

export const scoped =
  (translate: Translate): Translate =>
  (key, options) =>
    translate(`trustSignals.${key}`, options)

/** Keep unresolved tokens visible rather than implying the preview has a known value. */
export const plainSentence = (text: string, values: StoreValues) =>
  fillValues(text, values) ??
  text.replace(/\{([a-z0-9_]+)\}/g, (match, name: string) =>
    isTrustSignalValue(name) ? (values[name] ?? match) : match
  )
