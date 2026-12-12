// Whether the live theme shows Rewards, read from its files, for the Rewards page's theme banner. See
// docs/rewards-page.md#banners.
import type { AdminQuery } from "../../../shared/adminApi"
import { parseThemeJson, type ThemeFile } from "../../../shared/themeFiles"
import { liveThemeFiles } from "../themeFiles"

/** The Rewards app embed's handle, which the theme editor's link turns on. */
export const rewardsEmbedHandle = "rewards"

/** The Rewards app embed, and the Rewards bar and Gift choice blocks, by their files in the theme app extension. */
const embedPattern = /\/blocks\/rewards\//
const blockPattern = /\/blocks\/(rewards-bar|gift-choice)\//

/** A theme's own Rewards code reads the storefront copy, or marks the cart it draws so the extension stays out. */
const ownCodePattern = /storefront-rewards|data-rewards-theme/

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

/** Whether a block, or a block inside it, has a type matching the pattern and isn't hidden in the theme editor. */
function hasBlock(value: unknown, pattern: RegExp): boolean {
  if (!isRecord(value) || value.disabled === true) {
    return false
  }
  if (typeof value.type === "string" && pattern.test(value.type)) {
    return true
  }
  return isRecord(value.blocks) && Object.values(value.blocks).some((block) => hasBlock(block, pattern))
}

/** Whether the theme's settings have the Rewards app embed on. Older themes keep their settings in a named preset. */
function embedOn(settingsData: unknown) {
  if (!isRecord(settingsData)) {
    return false
  }
  const { current, presets } = settingsData
  const settings = typeof current === "string" && isRecord(presets) ? presets[current] : current
  return isRecord(settings) && isRecord(settings.blocks)
    ? Object.values(settings.blocks).some((block) => hasBlock(block, embedPattern))
    : false
}

/**
 * Whether the live theme shows Rewards: with the Rewards app embed on, a Rewards bar or Gift choice block in a template
 * or section group, or code of its own that reads the storefront copy or marks its cart with `data-rewards-theme`.
 */
export function themeShowsRewards(files: readonly ThemeFile[]) {
  return files.some(({ filename, content }) => {
    if (filename === "config/settings_data.json") {
      return embedOn(parseThemeJson(content))
    }
    if (filename.endsWith(".json")) {
      const json = parseThemeJson(content)
      return isRecord(json) && isRecord(json.sections)
        ? Object.values(json.sections).some((section) => hasBlock(section, blockPattern))
        : false
    }
    return filename.endsWith(".liquid") && ownCodePattern.test(content)
  })
}

/** Reads the live theme's settings, templates, section groups and code, and tells whether it shows Rewards. */
export async function loadThemeShowsRewards(query: AdminQuery) {
  const [settings, code] = await Promise.all([
    liveThemeFiles(query, ["config/settings_data.json", "templates/*.json", "sections/*.json"]),
    liveThemeFiles(query, ["snippets/*.liquid", "sections/*.liquid", "blocks/*.liquid"])
  ])
  return themeShowsRewards([...settings.files, ...code.files])
}
