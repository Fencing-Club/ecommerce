import { expect, userEvent, within } from "storybook/test"
import preview from "#.storybook/preview"
import { cn } from "@/lib/utils"
import { reduceMotion } from "@/stories/fixtures/marketing"
import { Agents } from "./agents"
import { frame } from "./site-styles"

// Two agents' worth of a seller's restock, short enough to read here.
const meta = preview.meta({
  title: "Components/Marketing/Agents",
  component: Agents,
  args: {
    title: "Let your agent handle restocks.",
    text: "Ask your agent to check stock and draft a purchase order.",
    talk: {
      ask: "Reorder Ridge bottles for FBA before we run out.",
      steps: ["Checked stock and lead time", "Drafted the order"],
      partners: [
        { role: "Supplier", name: "Lotus Manufacturing", says: "Packing list ready for 75 cartons." },
        { role: "Forwarder", name: "Bayline Freight", says: "Pickup confirmed for September 7." }
      ],
      messages: [
        { party: "yours", sends: true, text: "Check stock", step: 0 },
        { party: "yours", sends: true, text: "PO-1048", step: 1, status: { text: "Draft", settled: false } },
        { party: "first", sends: true, text: "Packing list", says: true, status: { text: "Packed", settled: true } },
        {
          party: "second",
          sends: true,
          text: "Pickup Sep 7",
          says: true,
          status: { text: "Pickup Sep 7", settled: true }
        }
      ]
    },
    cli: {
      title: "Automate your restock report.",
      text: "Send stock counts and reorder dates to your own tools.",
      commands: ["copacker inventory list --json"]
    }
  } satisfies React.ComponentProps<typeof Agents>,
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <div className={cn(frame)}>
        <Story />
      </div>
    )
  ]
})

// How it ends, which is all of it with reduced motion: every step done and everyone heard from.
export const Settled = meta.story({
  beforeEach: reduceMotion,
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("region", { name: "Let your agent handle restocks." })).toBeVisible()
    const talk = within(
      canvas.getByRole("figure", {
        name: "Your agent and your partners’ agents working on one purchase order through Copacker"
      })
    )
    await expect(talk.getByText("Your agent")).toBeVisible()
    await expect(talk.getByText("Supplier’s agent")).toBeVisible()
    await expect(talk.getByText("Forwarder’s agent")).toBeVisible()
    await expect(talk.getByText("Reorder Ridge bottles for FBA before we run out.")).toBeVisible()
    await expect(talk.getByText("Packing list ready for 75 cartons.")).toBeVisible()
    await expect(talk.getByText("1,200 bottles")).toBeVisible()
    // The order is where the last message left it.
    await expect(talk.getByText("Pickup Sep 7", { ignore: "[aria-hidden=true]" })).toBeVisible()
    await expect(talk.queryByText("Draft")).toBeNull()
    // Then how to connect yours.
    await expect(canvas.getByRole("heading", { level: 3, name: "Connect your agent." })).toBeVisible()
    await expect(canvas.getByRole("heading", { level: 3, name: "Automate your restock report." })).toBeVisible()
  }
})

// Moving, the order starts out new and moves on as the messages land.
export const Moving = meta.story({
  play: async ({ canvas }) => {
    const talk = within(canvas.getByRole("figure"))
    await expect(await talk.findByText("New", {}, { timeout: 15_000 })).toBeVisible()
    await expect(await talk.findByText("Draft", {}, { timeout: 15_000 })).toBeVisible()
    await userEvent.click(talk.getByRole("button", { name: "Pause the animation" }))
    await expect(talk.getByRole("button", { name: "Play the animation" })).toBeVisible()
  }
})
