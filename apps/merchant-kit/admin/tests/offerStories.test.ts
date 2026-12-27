// @vitest-environment happy-dom
import { render } from "preact"
import { describe, expect, it } from "vitest"
import offers, { FirstUse, Retry, NextPage, RewardConflicts } from "../src/offers/OffersPage.stories"
import productCheck, { LimitedStock, RetryVariant } from "../src/offers/ProductCheck.stories"

for (const [title, stories] of [
  [offers.title, { FirstUse, Retry, NextPage, RewardConflicts }],
  [productCheck.title, { LimitedStock, RetryVariant }]
] as const) {
  describe(`${title} stories`, () => {
    for (const [name, story] of Object.entries(stories)) {
      it(`renders ${name}`, async () => {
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
  })
}
