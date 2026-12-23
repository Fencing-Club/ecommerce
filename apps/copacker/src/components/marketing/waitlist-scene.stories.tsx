import { expect, waitFor } from "storybook/test"
import preview from "#.storybook/preview"
import { cn } from "@/lib/utils"
import { withoutWebGL } from "@/stories/fixtures/marketing"
import { frame } from "./site-styles"
import { WaitlistScene } from "./waitlist-scene"

// The pallet beside the waitlist's form, whose box it stands clear of.
const meta = preview.meta({
  title: "Components/Marketing/Waitlist scene",
  component: WaitlistScene,
  args: { email: "", role: "seller" as const, joined: false },
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <div className={cn(frame, "")}>
        <section className="relative isolate grid h-[760px] items-center overflow-hidden bg-(--orange) px-16">
          <Story />
          <div data-signup="" className="h-[420px] w-[560px]" />
        </section>
      </div>
    )
  ]
})

export const Default = meta.story({
  play: async ({ canvasElement }) => {
    // It's a picture, so it has nothing to say.
    const canvas = canvasElement.querySelector("canvas")
    await expect(canvas).toHaveAttribute("aria-hidden", "true")
    await waitFor(() => expect(canvas).toBeVisible(), { timeout: 20_000 })
  }
})

// A browser that can't draw it gets a picture of it instead.
export const WithoutWebGL = meta.story({
  beforeEach: withoutWebGL,
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector("img")).toBeVisible())
  }
})
