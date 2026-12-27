import { isRecord } from "./valueGuards"

/** Compare the JSON Shopify stores. Object order is immaterial, array order and explicit nulls are significant. */
export function canonicalJson(value: unknown) {
  return JSON.stringify(value, (_key, item: unknown) => {
    if (!isRecord(item)) {
      return item
    }
    return Object.fromEntries(
      Object.keys(item)
        .sort()
        .map((key) => [key, item[key]])
    )
  })
}
