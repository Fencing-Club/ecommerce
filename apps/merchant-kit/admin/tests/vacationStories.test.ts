// @vitest-environment happy-dom
import { render } from "preact"
import { afterEach, expect, it, vi } from "vitest"
import emailMeta, { Retry, LongList } from "../src/vacation/VacationEmails.stories"
import pageMeta, {
  FirstUse,
  Scheduled,
  Paused,
  RepairNotice,
  NoAccess,
  MissingCart
} from "../src/vacation/VacationPage.stories"
afterEach(() => vi.unstubAllGlobals())
for (const [title, stories] of [
  [pageMeta.title, { FirstUse, Scheduled, Paused, RepairNotice, NoAccess, MissingCart }],
  [emailMeta.title, { Retry, LongList }]
] as const) {
  for (const [name, story] of Object.entries(stories)) {
    it(title + " / " + name, async () => {
      vi.stubGlobal("fetch", async () => Response.json({ template: { subject: "Shipping", html: "" } }))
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
}
