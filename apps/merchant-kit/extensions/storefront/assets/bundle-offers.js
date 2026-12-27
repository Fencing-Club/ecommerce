// Link only to a form that identifies this product. A missing or ambiguous match leaves the price list usable.
if (!customElements.get("mk-bundle-offers")) {
  // Section replacement must not reapply a default after the shopper made a choice.
  const initialized = new Set()
  customElements.define(
    "mk-bundle-offers",
    class extends HTMLElement {
      connectedCallback() {
        this.section = this.closest(".shopify-section")
        this.variants = new Set([this.dataset.variant, ...(this.dataset.variants || "").split(",")].filter(Boolean))
        this.unavailable = new Set((this.dataset.unavailable || "").split(","))
        if (!this.section) return
        this.listen = new AbortController()
        const { signal } = this.listen
        this.addEventListener("change", this.select, { signal })
        this.section.addEventListener("input", this.sync, { signal })
        this.section.addEventListener("change", this.sync, { signal })
        this.observer = new MutationObserver(this.sync)
        this.observer.observe(this.section, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: [
            "min",
            "max",
            "step",
            "readonly",
            "disabled",
            "value",
            "action",
            "form",
            "name",
            "type",
            "selected",
            "data-product",
            "data-mk-bundle-native",
            "data-mk-bundle-slot"
          ]
        })
        this.sync()
        if (document.readyState === "loading") {
          document.addEventListener("DOMContentLoaded", this.start, { once: true, signal })
        } else {
          queueMicrotask(() => {
            if (!signal.aborted) this.start()
          })
        }
      }

      start = () => {
        const key = JSON.stringify([this.section.id, this.dataset.block, this.dataset.product])
        if (!this.dataset.startPack || initialized.has(key)) return
        initialized.add(key)
        this.sync()
        const field = this.field()
        const pack = [...this.querySelectorAll("[data-pack-input]")].find(
          (input) => input.value === this.dataset.startPack
        )
        if (
          !field ||
          field.value !== "1" ||
          field.defaultValue !== "1" ||
          field.matches(":focus") ||
          this.touched ||
          !pack ||
          pack.disabled
        )
          return
        this.write(field, pack.value)
      }

      disconnectedCallback() {
        this.listen?.abort()
        this.observer?.disconnect()
      }

      field() {
        if (this.hidden || !this.hasAttribute("data-link-quantity")) return null
        const matches = []
        for (const form of this.section.querySelectorAll("form[action]")) {
          if (!/^https?:/.test(form.action) || (URL.canParse && !URL.canParse(form.action))) continue
          const url = new URL(form.action, document.baseURI)
          if (url.origin !== location.origin || !/\/cart\/add(?:\.js)?\/?$/.test(url.pathname)) continue
          const product = form.elements.namedItem("product-id")
          const variant = form.elements.namedItem("id")
          if (
            !variant?.value ||
            variant.matches?.(":disabled") ||
            this.unavailable.has(variant.value) ||
            (product && product.value !== this.dataset.product) ||
            !this.variants.has(variant.value)
          )
            continue
          const field = form.elements.namedItem("quantity")
          if (
            field instanceof HTMLInputElement &&
            (field.type === "number" || (field.type === "text" && field.getAttribute("inputmode") === "numeric")) &&
            this.section.contains(field) &&
            !field.readOnly &&
            !field.matches(":disabled")
          )
            matches.push(field)
        }
        return matches.length === 1 ? matches[0] : null
      }

      sync = (event) => {
        if (event?.type === "input" || event?.type === "change") {
          if (event.target.matches("[data-pack-input]")) return
          this.touched = true
        }
        const native = this.section.querySelectorAll("[data-mk-bundle-native]")
        this.hidden = [...native].some(
          (block) =>
            block.dataset.product === this.dataset.product && block.dataset.mkBundleNative === this.dataset.mkBundleSlot
        )
        const hint = this.querySelector("[data-quantity-hint]")
        if (!hint) return
        const field = this.field()
        const choices = [...this.querySelectorAll("[data-pack-input]")]
        const available = choices.filter((choice) => {
          if (!field) return false
          const n = Number(choice.value)
          return (
            n >= Number(field.min || 1) &&
            (!field.max || n <= Number(field.max)) &&
            (field.step === "any" || (n - Number(field.min || field.defaultValue || 0)) % Number(field.step || 1) === 0)
          )
        })
        const linked = available.length > 1
        this.toggleAttribute("data-linked", linked)
        hint.hidden = linked
        for (const choice of choices) {
          choice.hidden = !linked
          const disabled = !linked || !available.includes(choice)
          if (choice.disabled !== disabled) choice.disabled = disabled
          choice.checked = !disabled && choice.value === field.value
          choice.closest("[data-pack-quantity]")?.toggleAttribute("data-selected", choice.checked)
        }
      }

      select = (event) => {
        const radio = event.target
        if (!radio.matches("[data-pack-input]") || !radio.checked) return
        const field = this.field()
        this.sync()
        if (!field || radio.disabled) return
        this.write(field, radio.value)
      }

      write(field, value) {
        field.value = value
        field.dispatchEvent(new Event("input", { bubbles: true }))
        if (this.field() === field) field.dispatchEvent(new Event("change", { bubbles: true }))
        this.sync()
      }
    }
  )
}
