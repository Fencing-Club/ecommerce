import { expect, waitFor } from "storybook/test"
import preview from "#.storybook/preview"
import { cn } from "@/lib/utils"
import { withoutWebGL } from "@/stories/fixtures/marketing"
import { FooterName } from "./footer-name"
import { frame } from "./site-styles"

// The name in solid letters, under whatever the card holds.
const meta = preview.meta({
  title: "Components/Marketing/Footer name",
  component: FooterName,
  args: { children: <p className="h-96 p-10">Links</p> },
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <div className={cn(frame, "")}>
        <Story />
      </div>
    )
  ]
})

export const Default = meta.story({
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getByText("Links")).toBeVisible()
    // The flat name holds the place until the letters are ready to draw.
    await waitFor(() => expect(canvasElement.querySelector("svg")).toBeNull(), { timeout: 20_000 })
    // Nothing is packed yet, so there's nothing to report or unpack.
    await expect(canvas.getByRole("status")).toBeEmptyDOMElement()
    await expect(canvas.queryByRole("button")).toBeNull()
  }
})

// A browser that can't draw them keeps the flat name.
export const WithoutWebGL = meta.story({
  beforeEach: withoutWebGL,
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getByText("Links")).toBeVisible()
    await expect(canvasElement.querySelector("svg")).toBeVisible()
    await expect(canvas.queryByRole("button")).toBeNull()
  }
})
