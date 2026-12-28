import { expect } from "storybook/test"
import preview from "#.storybook/preview"
import { Site } from "./site"

const meta = preview.meta({
  title: "Components/Marketing/Site",
  component: Site,
  args: {
    children: (
      <main id="main-content" className="px-(--pad) pt-32 pb-20">
        <h1 className="text-5xl font-medium">Privacy policy</h1>
      </main>
    )
  },
  parameters: { layout: "fullscreen" }
})

// The bar and the footer around a page's own content.
export const Default = meta.story({
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.getByRole("banner")).toBeVisible()
    await expect(canvas.getByRole("main")).toBeVisible()
    await expect(canvas.getByRole("contentinfo")).toBeVisible()
    // The footer opens the cookie banner, and gets the focus back after the answer.
    await userEvent.click(canvas.getByRole("button", { name: "Cookie settings" }))
    await userEvent.click(canvas.getByRole("button", { name: "Decline" }))
    await expect(canvas.getByRole("button", { name: "Cookie settings" })).toHaveFocus()
  }
})

// The contact page closes on its own form, without the footer.
export const Contact = meta.story({
  args: { page: "contact" },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("banner")).toBeVisible()
    await expect(canvas.queryByRole("contentinfo")).toBeNull()
  }
})
