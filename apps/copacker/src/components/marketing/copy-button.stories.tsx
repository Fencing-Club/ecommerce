import { useState } from "react"
import { expect, fn, userEvent } from "storybook/test"
import preview from "#.storybook/preview"
import { cn } from "@/lib/utils"
import { CopyButton } from "./copy-button"
import { frame } from "./site-styles"

// What's read out beside the button.
function announcement(root: HTMLElement) {
  const live = root.querySelector("[aria-live=polite]")
  if (!live) {
    throw new Error("The button has its live region")
  }
  return live
}

// The button is drawn for the dark panels it sits on.
const meta = preview.meta({
  title: "Components/Marketing/Copy button",
  component: CopyButton,
  args: { label: "Copy the setup", copied: false, onCopy: fn() },
  decorators: [
    (Story) => (
      <div className={cn(frame, "w-fit bg-(--ink) p-6 [--focus:white]")}>
        <Story />
      </div>
    )
  ]
})

export const Ready = meta.story({
  play: async ({ args, canvas, canvasElement }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Copy the setup" }))
    await expect(args.onCopy).toHaveBeenCalledOnce()
    // Nothing is announced until whoever holds the clipboard says it's copied.
    await expect(announcement(canvasElement)).toBeEmptyDOMElement()
  }
})

// With the clipboard's holder: the button says it worked, keeps its name, and it's announced beside it.
export const Copying = meta.story({
  render: function Render(args) {
    const [copied, setCopied] = useState(false)
    return (
      <CopyButton
        {...args}
        copied={copied}
        onCopy={() => {
          args.onCopy()
          setCopied(true)
        }}
      />
    )
  },
  play: async ({ args, canvas, canvasElement }) => {
    const button = canvas.getByRole("button", { name: "Copy the setup" })
    await userEvent.click(button)
    await expect(args.onCopy).toHaveBeenCalledOnce()
    await expect(button).toHaveTextContent("Copied")
    await expect(button).toHaveAccessibleName("Copy the setup")
    await expect(announcement(canvasElement)).toHaveTextContent("Copied")
  }
})
