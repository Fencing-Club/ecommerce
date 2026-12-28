// Re-render just the block from the current product section. A delayed response cannot restore an older variant.
if (!customElements.get("mk-trust-signals")) {
  customElements.define(
    "mk-trust-signals",
    class extends HTMLElement {
      connectedCallback() {
        this.disconnect()
        const scope = this.closest('[id^="shopify-section-"]')
        if (!scope || !this.dataset.productId || !this.hasAttribute("data-trust-refresh")) return
        this.events = new AbortController()
        const options = { signal: this.events.signal }
        this.failed = this.hasAttribute("data-trust-stale")
        this.selection = this.dataset.variant
        const product = this.dataset.productId
        const modal = "dialog,[role=dialog]"
        const section = (node) =>
          node.closest('[id^="shopify-section-"]') === scope && node.closest(modal) === this.closest(modal)
        const owner = (form) =>
          form.elements.namedItem("product-id")?.value || form.closest("[data-product-id]")?.dataset.productId
        const forms = () =>
          [...scope.querySelectorAll("form")].filter(
            (form) => section(form) && /\/cart\/add(?:\.js)?$/.test(form.getAttribute("action") ?? "")
          )
        const value = (form) => form.elements.namedItem("id")?.value
        // Remember the instance when a theme only supplies the initial variant.
        const initial = forms().filter(
          (form) => value(form) === this.dataset.variant && (!owner(form) || owner(form) === product)
        )
        const linked = (form) => (owner(form) ? owner(form) === product : initial.length === 1 && initial[0] === form)
        const check = () => {
          const ids = new Set(forms().filter(linked).map(value))
          if (ids.size) this.select(ids.size === 1 ? [...ids][0] : null)
        }
        scope.addEventListener(
          "change",
          (event) => {
            const form = event.target.form
            if (!form || !forms().includes(form) || !linked(form)) return
            if (event.target.name === "id") this.select(value(form))
            else
              queueMicrotask(() => {
                if (!options.signal.aborted) check()
              })
          },
          options
        )
        scope.addEventListener(
          "shopify:product:select",
          async (event) => {
            if (!event.promise || !section(event.target) || event.product?.id !== "gid://shopify/Product/" + product)
              return
            this.select(null)
            const ticket = this.ticket
            try {
              const { variant } = await event.promise
              if (ticket !== this.ticket || !variant?.availableForSale) return
              const id = /^gid:\/\/shopify\/ProductVariant\/(\d+)$/.exec(variant.id)?.[1]
              if (id) this.select(id)
            } catch {
              // A failed lookup leaves the unverified rows hidden.
            }
          },
          options
        )
        for (const name of ["variant:change", "variant:changed", "product:variant-change"]) {
          scope.addEventListener(
            name,
            (event) => {
              if (!section(event.target)) return
              const data = event.detail ?? {}
              const id = data.productId ?? data.product?.id ?? data.variant?.product_id
              const form = event.target.closest("form")
              if (form && !linked(form)) return
              if (id == null ? !form : String(id) !== product) return
              if (data.sectionId && data.sectionId !== this.dataset.section) return
              this.select(data.variantId ?? data.variant?.id ?? data.id)
            },
            options
          )
        }
        window.addEventListener(
          "popstate",
          () => {
            if (new URL(this.dataset.product, location.origin).pathname === location.pathname) check()
          },
          options
        )
        this.observer = new MutationObserver((records) => {
          const changed = forms()
            .filter(linked)
            .some((form) =>
              records.some(
                ({ target, addedNodes }) =>
                  (form.contains(target) && target.matches?.("[name=id],option")) ||
                  [...addedNodes].some((node) => node.contains(form) || node.contains(form.querySelector("[name=id]")))
              )
            )
          if (changed) check()
        })
        this.observer.observe(scope, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ["value", "selected"]
        })
        this.addEventListener(
          "click",
          (event) => {
            const trigger = event.target.closest("[data-trust-pickup-toggle]")
            if (!trigger || typeof HTMLDialogElement === "undefined") {
              return
            }
            const content = trigger.nextElementSibling
            if (!content) {
              return
            }
            event.preventDefault()
            const panel = document.createElement("dialog")
            panel.className = "mk-trust__drawer"
            panel.setAttribute("aria-label", trigger.textContent)
            const heading = document.createElement("strong")
            heading.textContent = trigger.textContent
            const close = document.createElement("button")
            close.type = "button"
            close.textContent = "×"
            close.className = "mk-trust__close"
            close.setAttribute("aria-label", trigger.parentElement.dataset.close)
            close.addEventListener("click", () => panel.close())
            panel.append(heading, close, content.cloneNode(true))
            this.append(panel)
            panel.addEventListener(
              "close",
              () => {
                panel.remove()
                trigger.focus()
              },
              { once: true }
            )
            panel.showModal()
          },
          options
        )
        this.addEventListener(
          "keydown",
          (event) => {
            if (event.key === "Escape") {
              const panel = this.querySelector("details[open]")
              if (panel) {
                panel.open = false
                panel.querySelector("summary")?.focus()
              }
            }
          },
          options
        )
        if (this.hasAttribute("data-trust-clock")) {
          const tick = () => {
            if (
              !document.hidden &&
              Date.now() - this.last >= 60000 &&
              !this.pending &&
              !this.failed &&
              !this.querySelector("dialog[open],details[open]")
            )
              this.refresh(this.selection)
          }
          this.last = Date.now()
          document.addEventListener("visibilitychange", tick, options)
          this.timer = setInterval(tick, 60000)
        }
        check()
        if (this.failed && this.selection) this.select(this.selection)
      }
      disconnectedCallback() {
        this.disconnect()
      }
      disconnect() {
        this.events?.abort()
        this.observer?.disconnect()
        clearInterval(this.timer)
        this.cancel()
      }
      cancel() {
        this.ticket = {}
        clearTimeout(this.retry)
        clearTimeout(this.timeout)
        this.pending?.abort()
        this.pending = null
      }
      suspend() {
        this.querySelector("dialog[open]")?.close()
        this.setAttribute("data-trust-stale", "")
        for (const row of this.querySelectorAll("[data-trust-dynamic]")) row.remove()
      }
      select(id) {
        if (!this.isConnected || (id != null && id === this.selection && !this.failed)) return
        this.cancel()
        this.selection = id == null ? "" : String(id)
        this.failed = false
        this.suspend()
        if (/^[1-9]\d*$/.test(this.selection)) this.refresh(this.selection)
      }
      async refresh(id, retry = true) {
        if (!id || !this.isConnected || !this.dataset.section || !this.dataset.block) return
        const controller = new AbortController()
        this.pending = controller
        const timeout = setTimeout(() => controller.abort(), 10000)
        this.timeout = timeout
        try {
          const url = new URL(this.dataset.product, location.origin)
          if (url.origin !== location.origin) throw Error()
          url.searchParams.set("variant", id)
          url.searchParams.set("section_id", this.dataset.section)
          const response = await fetch(url, { signal: controller.signal, cache: "no-store" })
          if (!response.ok || response.redirected) throw Error()
          const html = await response.text()
          if (controller !== this.pending) return
          const root = new DOMParser().parseFromString(html, "text/html")
          const matches = [...root.querySelectorAll("mk-trust-signals")].filter(
            (item) =>
              ["section", "block", "productId"].every((key) => item.dataset[key] === this.dataset[key]) &&
              item.dataset.variant === id
          )
          if (matches.length !== 1) throw Error()
          const next = matches[0]
          if (this.innerHTML !== next.innerHTML) this.replaceChildren(...next.childNodes)
          this.removeAttribute("data-trust-stale")
          this.dataset.variant = id
          this.last = Date.now()
          this.failed = false
        } catch {
          if (controller !== this.pending) return
          this.suspend()
          this.failed = true
          if (retry) this.retry = setTimeout(() => this.refresh(id, false), 5000)
        } finally {
          clearTimeout(timeout)
          if (controller === this.pending) this.pending = null
        }
      }
    }
  )
}
