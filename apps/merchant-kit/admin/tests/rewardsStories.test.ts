// @vitest-environment happy-dom
import { render } from "preact"
import { afterEach, expect, it, vi } from "vitest"
import IconStories, { WithLabel } from "../src/Icon.stories"
import FreeShippingSectionStories, { NoShipping, MarketAccess } from "../src/rewards/FreeShippingSection.stories"
import GiftDialogStories, { EditGift } from "../src/rewards/GiftDialog.stories"
import GiftsSectionStories, { TenTiers } from "../src/rewards/GiftsSection.stories"
import OtherCurrenciesSectionStories, { CustomAmount } from "../src/rewards/OtherCurrenciesSection.stories"
import OverviewStories, { Thresholds } from "../src/rewards/Overview.stories"
import ResultsSectionStories, { AboutResults } from "../src/rewards/ResultsSection.stories"
import RewardsPageStories, { FirstUse, Retry } from "../src/rewards/RewardsPage.stories"
import ShippingStories, { IncompleteMarkets } from "../src/rewards/ShippingEditor.stories"
import SummaryStories, { GiftSummary } from "../src/rewards/Summary.stories"
import SwitcherStories, { Sections } from "../src/SectionSwitcher.stories"

class StoryModal extends HTMLElement {
  showOverlay() {
    this.hidden = false
  }
  hideOverlay() {
    this.hidden = true
  }
}
customElements.define("s-modal", StoryModal)
afterEach(() => vi.unstubAllGlobals())
const stories = [
  [IconStories, WithLabel],
  [SwitcherStories, Sections],
  [RewardsPageStories, FirstUse],
  [OverviewStories, Thresholds],
  [GiftsSectionStories, TenTiers],
  [OtherCurrenciesSectionStories, CustomAmount],
  [FreeShippingSectionStories, NoShipping],
  [FreeShippingSectionStories, MarketAccess],
  [ShippingStories, IncompleteMarkets],
  [ResultsSectionStories, AboutResults],
  [GiftDialogStories, EditGift],
  [SummaryStories, GiftSummary],
  [RewardsPageStories, Retry]
] as const
for (const [meta, story] of stories) {
  it("plays " + meta.title + " " + (story === Retry ? "retry" : "initial"), async () => {
    vi.stubGlobal("fetch", async (url: string) =>
      url.includes("/stock") ? Response.json({ stock: {} }) : new Response(null, { status: 503 })
    )
    const canvasElement = story.render()
    document.body.append(canvasElement)
    try {
      await expect(story.play({ canvasElement })).resolves.toBeUndefined()
    } finally {
      render(null, canvasElement)
      canvasElement.remove()
    }
  })
}
