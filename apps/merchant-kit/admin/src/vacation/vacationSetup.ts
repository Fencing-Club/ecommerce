// The Vacation page's setup guide: what the live theme has of the app's blocks, and the steps left before the store
// leaves. See docs/vacation.md.
import { parseThemeJson } from "../../../shared/themeFiles"
import type { VacationOrders } from "../../../shared/vacation"

/** What the live theme has of the app's storefront blocks. */
export type ThemeSetup = {
  name: string
  /** Whether the vacation notice, an app embed, is switched on. */
  notice: boolean
  /** Whether the product template has the Ship date block. */
  shipDate: boolean
}

type Block = { type?: unknown; disabled?: unknown }
type Blocks = Record<string, Block> | undefined

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null

/**
 * Whether blocks include one of the app's, switched on. An app block's type is
 * `shopify://apps/<app>/blocks/<block>/<id>`, so the block's file name finds it.
 */
function hasAppBlock(blocks: unknown, block: string) {
  if (!isRecord(blocks)) {
    return false
  }
  return Object.values(blocks).some(
    (each) =>
      isRecord(each) &&
      typeof each.type === "string" &&
      each.type.includes(`/blocks/${block}/`) &&
      each.disabled !== true
  )
}

/** The theme settings in use: `current` is either the settings or the name of a preset holding them. */
function currentBlocks(settingsData: unknown): Blocks {
  if (!isRecord(settingsData)) {
    return undefined
  }
  const { current, presets } = settingsData
  const settings = typeof current === "string" && isRecord(presets) ? presets[current] : current
  return isRecord(settings) && isRecord(settings.blocks) ? (settings.blocks as Blocks) : undefined
}

/** What a theme has of the app's blocks, from its `config/settings_data.json` and `templates/product.json`. */
export function themeSetup(name: string, settingsData: string, productTemplate: string): ThemeSetup {
  const product = parseThemeJson(productTemplate)
  const sections = isRecord(product) && isRecord(product.sections) ? Object.values(product.sections) : []
  return {
    name,
    notice: hasAppBlock(currentBlocks(parseThemeJson(settingsData)), "vacation-notice"),
    shipDate: sections.some((section) => isRecord(section) && hasAppBlock(section.blocks, "vacation-ship-date"))
  }
}

export type SetupStep = "dates" | "notice" | "shipDate" | "deliveryDates"

/** The storefront parts a theme can draw itself from the vacation metafield, in place of the app's blocks. */
export type ThemePart = "notice" | "shipDate"

/** Which parts staff said their theme draws itself. */
export type ThemeDraws = Record<ThemePart, boolean>

type SetupState = {
  /** Whether the store has a vacation saved. */
  saved: boolean
  orders: VacationOrders
  theme: ThemeSetup | null
  themeDraws: ThemeDraws
  deliveryDatesEnabled: boolean
}

/**
 * The guide's steps, in order, each done or not. A theme step is done when the live theme has the app's block, or when
 * staff said their theme draws that part itself. Delivery dates matter only while orders keep coming in: when they're
 * paused, checkout is closed anyway.
 */
export function setupSteps(state: SetupState): { step: SetupStep; done: boolean }[] {
  const steps: { step: SetupStep; done: boolean }[] = [
    { step: "dates", done: state.saved },
    { step: "notice", done: state.themeDraws.notice || state.theme?.notice === true },
    { step: "shipDate", done: state.themeDraws.shipDate || state.theme?.shipDate === true }
  ]
  if (state.orders === "keep") {
    steps.push({ step: "deliveryDates", done: !state.deliveryDatesEnabled })
  }
  return steps
}

/** The theme editor with the vacation notice switched on, ready to save. */
export const noticeEditorUrl = (appId: string) =>
  `shopify://admin/themes/current/editor?context=apps&template=index&activateAppId=${appId}/vacation-notice`

/** The theme editor on a product page, adding the Ship date block to its main section. */
export const shipDateEditorUrl = (appId: string) =>
  `shopify://admin/themes/current/editor?template=product&addAppBlockId=${appId}/vacation-ship-date&target=mainSection`
