import { expect } from "storybook/test"
import preview from "#.storybook/preview"
import { cn } from "@/lib/utils"
import { Hero, HeroCard, HeroDate, HeroStage } from "./hero"
import { cta, frame } from "./site-styles"

// The top of a page: what it's for, beside cards over a picture of packed cartons.
const meta = preview.meta({
  title: "Components/Marketing/Hero",
  component: Hero,
  args: {
    turns: ["Turn your catalog"],
    end: "into orders.",
    text: "Let buyers see their prices, check available stock and order directly from you.",
    actions: (
      <a href="#join" className={cta}>
        Join the waitlist
      </a>
    ),
    children: (
      <HeroStage alt="Cartons with Amazon FBA labels, ready for pickup">
        <HeroDate label="Pickup" date="Sep 7" detail="Bayline Freight" />
        <HeroCard spot="order">PO-1048</HeroCard>
      </HeroStage>
    )
  },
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
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("region", { name: "Turn your catalog into orders." })).toBeVisible()
    await expect(canvas.getByText(/^Let buyers see their prices/)).toBeVisible()
    await expect(canvas.getByRole("link", { name: "Join the waitlist" })).toBeVisible()
    await expect(canvas.getByRole("img", { name: "Cartons with Amazon FBA labels, ready for pickup" })).toBeVisible()
    await expect(canvas.getByText("PO-1048")).toBeVisible()
    await expect(canvas.getByText("Sep 7")).toBeVisible()
  }
})

// The cards slide in, solid from the first frame. With reduced motion they're simply in place.
export const CardsSlideIn = meta.story({
  play: async ({ canvas }) => {
    const cards = [canvas.getByText("PO-1048"), canvas.getByText("Pickup").parentElement!]
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches
    for (const card of cards) {
      // Test runs end every animation at once, so this reads the frame it starts from.
      const starts = card.getAnimations().map((slide) => (slide.effect as KeyframeEffect).getKeyframes()[0])
      await expect(starts).toHaveLength(still ? 0 : 1)
      for (const start of starts) {
        await expect(start).toMatchObject({ opacity: "1", transform: expect.stringContaining("22px") })
      }
    }
  }
})

// The picture keeps its cartons on the right in a language read from the right, and the cards' words turn.
export const RightToLeft = meta.story({
  globals: { locale: "ur" },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("PO-1048")).toHaveAttribute("dir", "rtl")
  }
})
