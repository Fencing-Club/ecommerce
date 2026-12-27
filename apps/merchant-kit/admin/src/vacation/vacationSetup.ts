import {
  activeThemeBlocks,
  activeThemeChildren,
  merchantKitBlock,
  parseThemeJson,
  type ThemeFile
} from "../../../shared/themeFiles"
import type { VacationOrders } from "../../../shared/vacation"
import type { VacationState } from "../../../shared/vacationState"
import { isRecord } from "../../../shared/valueGuards"

export type ThemePart = "notice" | "shipDate" | "cart"
export type ThemeSetup = {
  id: string
  name: string
  updatedAt: string
  header: boolean
  embed: boolean
  placed: string[]
  missing: Record<"shipDate" | "cart", string[]>
}

function parsed(content: string | undefined) {
  const data = parseThemeJson(content ?? "")
  if (!isRecord(data)) {
    throw new Error("Unreadable theme settings or template")
  }
  return data
}

function placement(content: string) {
  const tree = parsed(content)
  const sections = activeThemeChildren(tree, "sections")
  const blocks = sections.flatMap(({ node }) => activeThemeBlocks(node))
  return {
    header: tree.type === "header",
    notice: blocks.some((block) => merchantKitBlock(block.type, "vacation-announcement")),
    shipDate: blocks.some((block) => merchantKitBlock(block.type, "vacation-ship-date"))
  }
}

/** Check every product and cart template, including alternates. Only count groups used by the published layout. */
export function themeSetup(theme: { id: string; name: string; updatedAt: string; files: ThemeFile[] }): ThemeSetup {
  const { id, name, updatedAt, files } = theme
  const read = (filename: string) => files.find((file) => file.filename === filename)?.content
  const settings = parsed(read("config/settings_data.json"))
  const current =
    typeof settings.current === "string" && isRecord(settings.presets)
      ? settings.presets[settings.current]
      : settings.current
  if (!isRecord(current)) {
    throw new Error("Unreadable theme preset")
  }
  const embed = activeThemeChildren(current, "blocks").some((block) => merchantKitBlock(block.type, "vacation-notice"))
  const layout = (read("layout/theme.liquid") ?? "").replace(
    /\{%-?\s*(comment|raw)\b[\s\S]*?\{%-?\s*end\1\s*-?%\}|<!--[^]*?-->/g,
    ""
  )
  const groups = new Set(Array.from(layout.matchAll(/\{%-?\s*sections\s+['"]([\w-]+)['"]\s*-?%\}/g), (m) => m[1]))
  const placed: string[] = []
  let header = false
  const products = new Set(["product"])
  const carts = new Set(["cart"])
  for (const { filename, content } of files) {
    const group = /^sections\/([\w-]+)\.json$/.exec(filename)?.[1]
    if (group && groups.has(group)) {
      const found = placement(content)
      header ||= found.header
      if (found.notice) {
        placed.push(group)
      }
    }
    const template = /^templates\/([\w.-]+)\.json$/.exec(filename)?.[1]
    if (!template) {
      continue
    }
    const present = placement(content)
    if (present.notice) {
      placed.push(template)
    }
    let missing
    if (/^product(?:\.|$)/.test(template)) {
      missing = products
    } else if (/^cart(?:\.|$)/.test(template)) {
      missing = carts
    }
    if (missing) {
      if (present.shipDate) {
        missing.delete(template)
      } else {
        missing.add(template)
      }
    }
  }
  return { id, name, updatedAt, header, embed, placed, missing: { shipDate: [...products], cart: [...carts] } }
}

export function hasPlacement(theme: ThemeSetup, part: ThemePart) {
  return part === "notice" ? theme.embed || theme.placed.length > 0 : theme.missing[part].length === 0
}

export function themeDraws(state: Pick<VacationState, "native">, theme: ThemeSetup | null, part: ThemePart) {
  return !!theme && state.native[part]?.jsonValue === theme.id && !hasPlacement(theme, part)
}

type SetupStep = "dates" | ThemePart | "deliveryDates"

export function setupSteps(
  state: Pick<VacationState, "native" | "deliveryDatesEnabled"> & {
    saved: boolean
    orders: VacationOrders
    theme: ThemeSetup | null
  }
): { step: SetupStep; done: boolean }[] {
  const steps: { step: SetupStep; done: boolean }[] = [{ step: "dates", done: state.saved }]
  for (const part of ["notice", "shipDate", "cart"] as const) {
    steps.push({
      step: part,
      done: !!state.theme && (hasPlacement(state.theme, part) || themeDraws(state, state.theme, part))
    })
  }
  if (state.orders === "keep") {
    steps.push({ step: "deliveryDates", done: !state.deliveryDatesEnabled })
  }
  return steps
}

const editor = "shopify://admin/themes/current/editor?"
export const noticeEditorUrl = (appId: string) =>
  editor + "context=apps&template=index&activateAppId=" + encodeURIComponent(appId) + "/vacation-notice"
export const placementUrl = (appId: string, template: string, notice?: Pick<ThemeSetup, "header">) => {
  const handle = notice ? "vacation-announcement" : "vacation-ship-date"
  const target = notice?.header ? "sectionGroup:header" : "newAppsSection"
  return (
    editor +
    "template=" +
    encodeURIComponent(template) +
    "&addAppBlockId=" +
    encodeURIComponent(appId) +
    "/" +
    handle +
    "&target=" +
    target
  )
}
