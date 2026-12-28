// @vitest-environment happy-dom
import { render } from "preact"
import { expect, it } from "vitest"
import settings, { InvalidSettings, PackLabels } from "../src/BundleOfferSettings.stories"

it.each([
  ["invalid settings", InvalidSettings],
  ["pack labels", PackLabels]
] as const)(`${settings.title} %s`, async (_name, story) => {
  const canvasElement = story.render()
  document.body.append(canvasElement)
  try {
    await expect(story.play({ canvasElement })).resolves.toBeUndefined()
  } finally {
    render(null, canvasElement)
    canvasElement.remove()
  }
})
