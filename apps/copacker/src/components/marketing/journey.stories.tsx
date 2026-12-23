import { expect, userEvent, waitFor, within } from "storybook/test"
import preview from "#.storybook/preview"
import { cn } from "@/lib/utils"
import { reduceMotion, withoutWebGL } from "@/stories/fixtures/marketing"
import { Journey } from "./journey"
import { frame } from "./site-styles"

// The trip on its own, from the top of the section. Scrolling plays it, and the dates along the bottom jump to a step.
const meta = preview.meta({
  title: "Components/Marketing/Journey",
  component: Journey,
  args: { audience: "sellers" as const },
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <div className={cn(frame)}>
        <Story />
      </div>
    )
  ],
  beforeEach: () => {
    scrollTo({ top: 0 })
  }
})

type Canvas = Pick<ReturnType<typeof within>, "getByRole">
const milestones = (canvas: Canvas) => within(canvas.getByRole("navigation", { name: "Shipment milestones" }))

async function jump(canvas: Canvas, name: RegExp) {
  await userEvent.click(milestones(canvas).getByRole("link", { name }))
  await waitFor(() => expect(milestones(canvas).getByRole("link", { current: "step" })).toHaveAccessibleName(name), {
    timeout: 10_000
  })
}

export const Default = meta.story({
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getByRole("heading", { level: 2, name: "Follow your order all the way to FBA." })).toBeVisible()
    // Screen readers get every step at once.
    await expect(canvas.getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent)).toEqual([
      "An order for 1,200 bottles.",
      "Labels ready for FBA.",
      "Your forwarder takes over.",
      "On its way.",
      "The shipment clears customs.",
      "Your stock count goes up."
    ])

    // A date scrolls to its step.
    const from = scrollY
    await jump(canvas, /^Customs/)
    await expect(scrollY).toBeGreaterThan(from + innerHeight)

    // The world draws once it's near, with no pictures in its place.
    await waitFor(() => expect(canvasElement.querySelector("canvas")).toBeVisible(), { timeout: 20_000 })
    await expect(canvasElement.querySelectorAll("canvas ~ img")).toHaveLength(0)
  }
})

// Playing scrolls the page, until someone scrolls it themselves. It does so over the pictures too, which spares the test
// drawing the world all the way.
export const Playing = meta.story({
  beforeEach: withoutWebGL,
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Play the journey" }))
    const from = scrollY
    await waitFor(() => expect(scrollY).toBeGreaterThan(from + 40), { timeout: 10_000 })
    dispatchEvent(new WheelEvent("wheel"))
    await expect(await canvas.findByRole("button", { name: "Play the journey" })).toBeVisible()
  }
})

// Without WebGL the steps still play, over a picture of each.
export const WithoutWebGL = meta.story({
  beforeEach: withoutWebGL,
  play: async ({ canvas, canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelectorAll("canvas ~ img")).toHaveLength(6), { timeout: 10_000 })
    await jump(canvas, /^Ship/)
  }
})

// With reduced motion the steps are laid out one after another, with nothing to play.
export const ReducedMotion = meta.story({
  beforeEach: reduceMotion,
  play: async ({ canvas, canvasElement }) => {
    await expect(canvasElement.querySelector("section")).toHaveAttribute("data-scene", "still")
    await expect(canvas.getAllByRole("listitem").length).toBeGreaterThan(6)
  }
})

// The supplier's side of the same trip ends with the delivery.
export const Suppliers = meta.story({
  args: { audience: "suppliers" },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("region", { name: "Follow orders through delivery." })).toBeVisible()
    await expect(canvas.getByRole("heading", { level: 3, name: "Delivery confirmed." })).toBeInTheDocument()
  }
})
