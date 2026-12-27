import { findByRole, findByText, getByText, queryByText, waitFor } from "@testing-library/dom"
import { control, offerPage } from "./OffersPage.stories"

export default { title: "Merchant Kit/Bundle and save/Product check" }

function enter(field: HTMLElementTagNameMap["s-number-field" | "s-search-field"], value: string) {
  field.value = value
  field.dispatchEvent(new Event("input"))
}

export const RetryVariant = {
  render: () => offerPage(1, "variant"),
  play: async ({ canvasElement: root }: { canvasElement: HTMLElement }) => {
    const sections = await findByRole(root, "group", { name: "Bundle and save" })
    getByText(sections, "Check a product").click()
    const field = await control(root, "s-search-field", "Search products")
    enter(field, "socks")
    await findByText(root, "Cotton socks")
    await findByText(root, "1 product", { selector: "output" })
    const picker = await control(root, "s-button", "Choose a variant")
    picker.click()
    const retry = await control(root, "s-button", "Try again")
    if (!retry.closest('s-banner[tone="critical"]')) {
      throw new Error("Show lookup failures in the critical banner")
    }
    retry.click()
    await control(root, "s-number-field", "Quantity")
    await findByText(root, /M \/ \$11.95/)
  }
}

export const LimitedStock = {
  render: () => offerPage(1),
  play: async ({ canvasElement: root }: { canvasElement: HTMLElement }) => {
    const sections = await findByRole(root, "group", { name: "Bundle and save" })
    const check = getByText(sections, "Check a product")
    const offers = getByText(sections, "Offers")
    const assertSelected = (selected: HTMLElement, other: HTMLElement) => {
      if (
        selected.getAttribute("aria-pressed") !== "true" ||
        selected.getAttribute("variant") !== "secondary" ||
        selected.getAttribute("accessibilityLabel") !== selected.textContent + ", selected" ||
        other.getAttribute("aria-pressed") !== "false" ||
        other.getAttribute("variant") !== "tertiary"
      ) {
        throw new Error("Mark only the selected section visually and for screen readers")
      }
    }
    assertSelected(offers, check)
    const search = await control(root, "s-search-field", "Search offers")
    enter(search, "Socks")
    check.click()
    const choose = await control(root, "s-button", "Choose a variant")
    assertSelected(check, offers)
    choose.click()
    const quantity = await control(root, "s-number-field", "Quantity")
    await findByRole(root, "heading", { name: "Cotton socks" })
    if (!root.querySelector('.bundle-photo[aria-hidden="true"] s-icon[type="image"]')) {
      throw new Error("The decorative fallback should leave the product name to the heading")
    }
    if (!root.querySelector('aside s-badge[icon="check-circle"][tone="success"]')) {
      throw new Error("Show the matching offer as active")
    }
    enter(quantity, "3")
    await findByText(root, "$34.08")
    if (queryByText(root, /Add 2 more/)) {
      throw new Error("The next tier needs more stock than the variant has")
    }
    enter(quantity, "5")
    const warning = await findByText(root, /Only 3 available online/)
    if (!warning.closest('s-banner[tone="warning"]')) {
      throw new Error("Show the stock limit as a warning")
    }
    enter(quantity, "0")
    await waitFor(() => {
      if (!quantity.getAttribute("error") || root.querySelector(".bundle-total")) {
        throw new Error("Flag invalid quantities on the field and clear the estimate")
      }
    })
    offers.click()
    await waitFor(() => {
      assertSelected(offers, check)
    })
    const restored = await control(root, "s-search-field", "Search offers")
    if ((restored.value ?? restored.getAttribute("value")) !== "Socks") {
      throw new Error("Keep the offer search")
    }
  }
}
