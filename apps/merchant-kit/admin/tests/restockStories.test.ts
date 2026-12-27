// @vitest-environment happy-dom
import { render } from "preact"
import { expect, it } from "vitest"
import meta, { Install, Visible, Confirmed } from "../src/restock/Settings.stories"
for (const [title, story] of Object.entries({ Install, Visible, Confirmed })) {
  it(`${meta.title} / ${title}`, async () => {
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
