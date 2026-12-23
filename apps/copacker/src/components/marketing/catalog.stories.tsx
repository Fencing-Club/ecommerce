import { expect } from "storybook/test"
import preview from "#.storybook/preview"
import { cn } from "@/lib/utils"
import { CatalogPortal, CatalogPrices } from "./catalog"
import { frame } from "./site-styles"

// A supplier's catalog, on the gray tray the supplier page sets it on.
const meta = preview.meta({
  title: "Components/Marketing/Catalog",
  component: CatalogPortal,
  decorators: [
    (Story) => (
      <div className={cn(frame, "max-w-3xl bg-(--steel) p-9")}>
        <Story />
      </div>
    )
  ]
})

// What a buyer sees: their own price beside the usual one, and what's in stock.
export const Portal = meta.story({
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Lotus Manufacturing")).toBeVisible()
    await expect(canvas.getByRole("img", { name: "An ember orange Ridge bottle" })).toBeVisible()
    await expect(canvas.getByRole("heading", { name: "Ridge bottle" })).toBeVisible()
    await expect(canvas.getByText("Price for Harbor Goods")).toBeVisible()
    await expect(canvas.getByText("$7.20")).toBeVisible()
    await expect(canvas.getByText("$8.00").tagName).toBe("S")
    await expect(canvas.getByText("10% off")).toBeVisible()
    await expect(canvas.getByText("3,600 available")).toBeVisible()
    await expect(canvas.getByText("$8,640.00")).toBeVisible()
    // The button is part of the picture, so there's nothing to press.
    await expect(canvas.queryByRole("button")).toBeNull()
  }
})

// The prices behind it, by buyer and by quantity.
export const Prices = meta.story({
  render: () => <CatalogPrices />,
  play: async ({ canvas }) => {
    const prices = canvas.getByRole("table", { name: "Price by buyer" })
    await expect(prices).toBeVisible()
    await expect(canvas.getByRole("row", { name: "Harbor Goods 10% off the catalog $7.20" })).toBeVisible()
    await expect(canvas.getByRole("row", { name: "Summit Outfitters Set price for this product $6.90" })).toBeVisible()
    await expect(canvas.getByRole("row", { name: "Other buyers Catalog price $8.00" })).toBeVisible()
    await expect(canvas.getByRole("heading", { name: "Price breaks" })).toBeVisible()
    await expect(canvas.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "1,200 units$8.00",
      "2,400 units$7.60",
      "4,800 units$7.20"
    ])
  }
})
