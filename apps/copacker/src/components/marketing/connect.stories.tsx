import { expect, fn, userEvent, waitFor } from "storybook/test"
import preview from "#.storybook/preview"
import { cn } from "@/lib/utils"
import { stubClipboard } from "@/stories/fixtures/marketing"
import { AgentTools } from "./connect"
import { setups } from "./setups"
import { frame } from "./site-styles"

const writeText = fn(async (_text: string) => undefined)
const commands = ["copacker inventory list --json", "copacker report restock --json"]

// The clients' setups and the CLI, on the dark panel the pages set them on.
const meta = preview.meta({
  title: "Components/Marketing/Connect",
  component: AgentTools,
  args: {
    cli: {
      title: "Automate your restock report.",
      text: "Send stock counts and reorder dates to your own tools.",
      commands
    }
  },
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <div className={cn(frame, "bg-(--ink) p-10 text-white [--focus:white]")}>
        <Story />
      </div>
    )
  ],
  beforeEach: () => stubClipboard(writeText)
})

function codeFor(name: string) {
  const setup = setups.find((entry) => entry.name === name)
  if (!setup) {
    throw new Error(`${name} has a setup`)
  }
  return setup.code
}

export const Setups = meta.story({
  play: async ({ canvas }) => {
    // Every client is a choice, Claude first.
    const clients = canvas.getByRole("combobox", { name: "Preview" })
    await expect(clients).toHaveDisplayValue("Claude")
    await expect(canvas.getAllByRole("option")).toHaveLength(setups.length)
    await expect(canvas.getByText("Add a custom connector in Claude.")).toBeVisible()

    // Another shows its own setup, ready to copy.
    await userEvent.selectOptions(clients, "Claude Code")
    await expect(canvas.getByText("Run in your terminal.")).toBeVisible()
    await expect(canvas.getByLabelText("Setup for Claude Code")).toHaveTextContent(codeFor("Claude Code"))
    const copy = canvas.getByRole("button", { name: "Copy the setup" })
    await userEvent.click(copy)
    await expect(writeText).toHaveBeenCalledWith(codeFor("Claude Code"))
    await waitFor(() => expect(copy).toHaveTextContent("Copied"))

    // Choosing another starts over.
    await userEvent.selectOptions(clients, "Cursor")
    await expect(copy).toHaveTextContent("Copy")
    await expect(canvas.getByText("~/.cursor/mcp.json")).toBeVisible()
    await userEvent.click(copy)
    await expect(writeText).toHaveBeenLastCalledWith(codeFor("Cursor"))

    // The last is for every client not named.
    await userEvent.selectOptions(clients, "Any MCP client")
    await expect(canvas.getByText("Server URL")).toBeVisible()
    await expect(canvas.getByLabelText("Setup for Any MCP client")).toHaveTextContent("https://copacker.ai/mcp")
  }
})

// The commands copy without their prompts.
export const CommandLine = meta.story({
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { name: "Automate your restock report." })).toBeVisible()
    await userEvent.click(canvas.getByRole("button", { name: "Copy the commands" }))
    await expect(writeText).toHaveBeenCalledWith(commands.join("\n"))
  }
})
