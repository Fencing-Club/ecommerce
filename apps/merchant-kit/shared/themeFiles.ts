/** A theme file as the Admin API gives it: its path, such as sections/main-product.liquid, and its text. */
export type ThemeFile = { filename: string; content: string }

/** A theme's JSON file, or undefined when it isn't valid. Shopify writes a comment above the JSON of files it makes. */
export function parseThemeJson(content: string): unknown {
  try {
    return JSON.parse(content.replace(/^\s*\/\*[\s\S]*?\*\//, ""))
  } catch {
    return undefined
  }
}
