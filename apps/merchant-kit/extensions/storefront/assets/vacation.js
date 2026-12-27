// Shopify loads a shared block asset once, even when several sections use it.
;(() => {
  const owner = "data-mk-vacation-notice"
  const origin = "[data-mk-vacation-origin]"
  const selector = "[" + owner + "]"
  const marker = Symbol.for("vacation.storefront")
  if (document[marker]) {
    return
  }
  document[marker] = true
  // A block can live in a different section from the product form. Match only
  // that product, never a recommendation, quick view or unrelated cart form.
  class VacationProduct extends HTMLElement {
    revision = 0
    connectedCallback() {
      this.controller = new AbortController()
      const { signal } = this.controller
      const ids = new Set(this.dataset.physical.split(",").filter(Boolean))
      const overlay = 'dialog,[role="dialog"],product-recommendations'
      const matches = (element) => element.closest?.(overlay) === this.closest(overlay)
      const owns = (form) =>
        form &&
        matches(form) &&
        /\/cart\/add(?:\.js)?$/.test(form.getAttribute("action") ?? "") &&
        form.elements.namedItem("product-id")?.value === this.dataset.product
      const change = (event) => {
        const form = event.target.form
        if (!owns(form) || event.target.name !== "id") return
        this.revision++
        this.hidden = !ids.has(form.elements.namedItem("id")?.value)
      }
      document.addEventListener("change", change, { signal })
      document.addEventListener("input", change, { signal })
      document.addEventListener(
        "shopify:product:select",
        async (event) => {
          if (
            event.product?.id !== "gid://shopify/Product/" + this.dataset.product ||
            !matches(event.target) ||
            !event.promise
          )
            return
          this.hidden = true
          const revision = ++this.revision
          try {
            const { variant } = await event.promise
            if (signal.aborted || revision !== this.revision) return
            const id = /^gid:\/\/shopify\/ProductVariant\/(\d+)$/.exec(variant?.id)?.[1]
            this.hidden = !ids.has(id)
          } catch {
            // A failed selection cannot support a dispatch claim.
          }
        },
        { signal }
      )
      const forms = [...document.forms].filter(owns)
      if (forms.length === 1) this.hidden = !ids.has(forms[0].elements.namedItem("id")?.value)
    }
    disconnectedCallback() {
      this.controller.abort()
    }
  }
  customElements.define("mk-vacation-product", VacationProduct)
  let anchor
  let bar
  let fixed
  const resize = new ResizeObserver(offset)
  function offset() {
    if (!bar || bar.hidden) return
    const bottom = fixed?.getBoundingClientRect().bottom || 0
    const top =
      bar.getBoundingClientRect().top +
      window.scrollY -
      (Number.parseFloat(bar.style.getPropertyValue("--mk-vacation-offset")) || 0)
    const gap = Math.max(0, Math.ceil(bottom - top))
    bar.style.setProperty("--mk-vacation-offset", gap + "px")
  }

  // Only move the optional embed. Keep a marker in Shopify's block wrapper so an
  // editor replacement also removes a previously positioned notice.
  function position() {
    resize.disconnect()
    fixed = null
    if (!bar || bar.hidden) return
    const header = document.querySelector("header, [role=banner]")
    let container = header || document.querySelector("main, [role=main]")
    if (!container) return
    while (container.parentElement && container.parentElement !== document.body) {
      if (getComputedStyle(container).position === "fixed") fixed = container
      container = container.parentElement
    }
    if (getComputedStyle(container).position === "fixed") fixed = container
    if (container.previousElementSibling !== bar) container.before(bar)
    if (fixed) resize.observe(fixed)
    offset()
  }

  function reconcile() {
    if (bar && (!anchor.isConnected || (anchor.querySelector(selector) && !anchor.contains(bar)))) {
      bar.remove()
      bar = null
    }
    if (!bar?.isConnected) {
      bar = document.querySelector(origin + " " + selector)
      anchor = bar?.closest(origin)
    }
    const notices = document.querySelectorAll(selector)
    const first =
      document.querySelector('[data-mk-vacation-notice="native"]') ||
      document.querySelector('[data-mk-vacation-notice="placed"]') ||
      bar
    for (const notice of notices) {
      if (notice !== first) {
        notice.hidden = true
        notice.setAttribute("data-mk-vacation-suppressed", "")
      } else if (notice.hasAttribute("data-mk-vacation-suppressed")) {
        notice.hidden = false
        notice.removeAttribute("data-mk-vacation-suppressed")
      }
    }
    position()
  }

  function start() {
    reconcile()
    const relevant = selector + ", " + origin + ", header, [role=banner]"
    const changed = (node) => node.nodeType === 1 && (node.matches(relevant) || node.querySelector(relevant))
    new MutationObserver((records) => {
      if (records.some((record) => [...record.addedNodes, ...record.removedNodes].some(changed))) reconcile()
    }).observe(document.body, { childList: true, subtree: true })
    window.addEventListener("resize", position)
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true })
  else start()
})()
