import type { AdminQuery } from "../../../shared/adminApi"
import {
  activeThemeBlocks,
  activeThemeChildren,
  liveThemeFiles,
  merchantKitBlock,
  parseThemeJson,
  type ThemeFile
} from "../../../shared/themeFiles"
import { isRecord } from "../../../shared/valueGuards"

export const rewardsEmbedHandle = "rewards"
export type Placement = {
  bar: boolean
  choice: boolean
  drawer: boolean | null
  drawerBar: boolean | null
  embed: boolean
}

const clean = (text: string) =>
  text.replace(
    /{%-?\s*(comment|doc|raw)\b[\s\S]*?end\1\s*-?%}|<!--[\s\S]*?-->|{%-?\s*#[\s\S]*?%}|{%-?\s*if\s+false\s*-?%}[\s\S]*?{%-?\s*endif\s*-?%}/gi,
    ""
  )
function nativeSlots(liquid: string) {
  return Array.from(
    liquid.matchAll(
      /<[\w-]+\s[^>]*?\s?data-mk-rewards-slot=["'](page|drawer)-(bar|choice)["'][^>]*>\s*{%-?\s*render\s+["']([\w-]+)["'][^%]*-?%}/g
    ),
    ([tag, surface, feature, file]) => ({ tag, surface, feature, file: "snippets/" + file + ".liquid" })
  )
}

/** Report configured surfaces, never promise runtime visibility from a theme file. */
export function themeShowsRewards(files: readonly ThemeFile[]): Placement {
  const source = new Map(files.map(({ filename, content }) => [filename, content]))
  const code = (file: string) => clean(source.get(file) ?? "")
  const layout = code("layout/theme.liquid")
  const result: Placement = { bar: false, choice: false, drawer: null, drawerBar: null, embed: false }
  const config = parseThemeJson(source.get("config/settings_data.json") ?? "{}")
  const settings = isRecord(config) ? config : {}
  const current =
    typeof settings.current === "string" && isRecord(settings.presets)
      ? settings.presets[settings.current]
      : settings.current
  for (const { filename, content } of files) {
    if (filename === "config/settings_data.json") {
      result.embed =
        isRecord(current) &&
        activeThemeBlocks(current).some((block) => merchantKitBlock(block.type, rewardsEmbedHandle))
      continue
    }
    const cart = filename === "templates/cart.json"
    const group = /^sections\/([\w-]+)\.json$/.exec(filename)?.[1]
    if (!cart && (!group || !new RegExp(`{%-?\\s*sections\\s+['"]${group}['"]`).test(layout))) {
      continue
    }
    const json = parseThemeJson(content)
    if (!isRecord(json)) {
      continue
    }
    for (const { type, node } of activeThemeChildren(json, "sections")) {
      const liquid = code(`sections/${type}.liquid`)
      const gate = /\bdata-mk-rewards-if=["']([\w-]+):([\w-]+)["']/.exec(liquid)
      if (gate && (!isRecord(current) || current[gate[1]] !== gate[2])) {
        continue
      }
      const slots = nativeSlots(liquid).filter(
        (slot) =>
          slot.surface === (cart ? "page" : "drawer") &&
          !/\s(?:hidden|disabled)\b/.test(slot.tag) &&
          code(slot.file).trim()
      )
      if (!cart && !slots.length && !/<(?:cart-drawer(?:-component)?\b|[^>]+\bdata-cart-drawer\b)/.test(liquid)) {
        continue
      }
      const blocks = activeThemeBlocks(node)
      const choice =
        blocks.some((b) => merchantKitBlock(b.type, "gift-choice")) || slots.some((slot) => slot.feature === "choice")
      const bar =
        blocks.some((b) => merchantKitBlock(b.type, "rewards-bar")) || slots.some((slot) => slot.feature === "bar")
      if (cart) {
        result.bar ||= bar
        result.choice ||= choice
      } else {
        result.drawer ||= choice
        result.drawerBar ||= bar
      }
    }
  }
  return result
}

export async function loadThemeShowsRewards(query: AdminQuery) {
  const settings = await liveThemeFiles(query, [
    "config/settings_data.json",
    "templates/cart.json",
    "sections/*.json",
    "layout/theme.liquid"
  ])
  const sections = await liveThemeFiles(query, ["sections/*.liquid"], settings)
  const snippets = [
    ...new Set(sections.files.flatMap((section) => nativeSlots(clean(section.content)).map((slot) => slot.file)))
  ]
  const files = [...settings.files, ...sections.files]
  for (let start = 0; start < snippets.length; start += 50) {
    files.push(...(await liveThemeFiles(query, snippets.slice(start, start + 50), settings)).files)
  }
  return themeShowsRewards(files)
}
