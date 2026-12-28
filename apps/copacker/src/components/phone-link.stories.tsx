import { expect } from "storybook/test"
import preview from "#.storybook/preview"
import { PhoneLink } from "./phone-link"

const meta = preview.meta({
  title: "Components/Display/Phone link",
  component: PhoneLink,
  args: { number: "+865798555 1234" }
})

export const Default = meta.story({
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("link", { name: "+86 579 8555 1234" })).toHaveAttribute("href", "tel:+8657985551234")
  }
})

// A number saved without its country's code reads as one from the address's country.
export const FromTheAddressCountry = meta.story({
  args: { number: "4252602501", countryCode: "US" },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("link", { name: "+1 (425) 260-2501" })).toHaveAttribute("href", "tel:4252602501")
  }
})
