if (!customElements.get("mk-restock")) {
  let sequence = 0
  const overlay = "dialog,[role=dialog],product-recommendations"
  const variantOf = (form) => form?.elements.namedItem("id")?.value
  class RestockSignup extends HTMLElement {
    connectedCallback() {
      this.life = new AbortController()
      const { signal } = this.life
      const start = () => {
        if (!signal.aborted) mount(this, signal)
      }
      if (!this.querySelector("template") && document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", start, { once: true, signal })
      } else queueMicrotask(start)
    }
    disconnectedCallback() {
      this.life.abort()
    }
  }

  function mount(host, signal) {
    const find = (name) => host.querySelector("[data-" + name + "]")
    const template = host.querySelector("template")
    if (!template || host.closest("form")) return
    host.replaceChildren(template, template.content.cloneNode(true))
    const form = find("signup")
    const input = find("email")
    const button = find("submit")
    const note = find("feedback")
    note.id = "mk-restock-feedback-" + ++sequence
    const picker = find("picker")
    const scope = host.closest('[id^="shopify-section-"],.shopify-section') ?? host.parentElement
    const data = host.dataset
    const params = new URLSearchParams(location.search)
    const test = params.get("mk_restock_test")
    const editor = "editor" in data || window.Shopify?.designMode
    const native = () => !!document.querySelector('[data-mk-restock-native="' + CSS.escape(data.product) + '"]')
    const option = (id) => id && [...picker.options].find((o) => o.value === id)
    let epoch = 0,
      request,
      linked,
      initialId,
      variant,
      url
    function stop() {
      epoch++
      request?.abort()
      host.hidden = true
    }
    signal.addEventListener("abort", stop)
    form.addEventListener("submit", submit, { signal })
    picker.addEventListener("change", () => show(picker.value, picker.selectedOptions[0]?.textContent, true), {
      signal
    })
    scope.addEventListener("shopify:product:select", select, { signal })
    scope.addEventListener(
      "change",
      ({ target }) => {
        if (target.name !== "id" || !target.form) return
        if (target.form === purchaseForm()) readForm(target.form)
        else if (target.form === linked) stop()
      },
      { signal }
    )
    document.addEventListener(
      "shopify:section:load",
      ({ target }) => {
        if (target.contains?.(host)) initial()
      },
      { signal }
    )
    document.addEventListener(
      "mk:restock-native",
      ({ detail }) => {
        if (String(detail?.product) !== data.product) return
        if (native()) stop()
        else if (host.hidden) initial()
      },
      { signal }
    )
    window.addEventListener("popstate", initial, { signal })
    initial()

    function purchaseForm() {
      const forms = [...scope.querySelectorAll("form")].filter((f) => {
        if (!/\/cart\/add(?:\.js)?$/.test(f.getAttribute("action")) || f.closest(overlay)) return false
        const product = f.elements.namedItem("product-id")
        const id = variantOf(f)
        return product ? product.value === data.product : id && (id === data.variant || option(id))
      })
      return forms.length === 1 ? forms[0] : null
    }
    function readForm(f) {
      linked = f
      const id = variantOf(f)
      const choice = option(id)
      if (!choice) return stop()
      show(id, choice.textContent, true)
    }
    function initial() {
      stop()
      if (native()) return
      if (data.state === "success" && location.href === url) {
        host.hidden = false
        return
      }
      if (editor) {
        find("description").textContent = data.editor || data.generic
        input.value = ""
        show(data.variant, data.label)
        input.disabled = button.disabled = true
        return
      }
      if (!data.product || !data.variant) return
      const selected = new URLSearchParams(location.search).get("variant")
      linked = purchaseForm()
      if (selected && selected !== data.variant && !host.closest(overlay)) {
        const choice = option(selected)
        if (choice) show(selected, choice.textContent, true)
        return
      }
      if (linked && !test && variantOf(linked) !== data.variant) return readForm(linked)
      if (!("soldOut" in data)) return
      const choose = !("single" in data) && !test
      show(choose ? "" : data.variant, data.label, choose)
    }
    async function select(event) {
      if (
        editor ||
        event.product?.id !== "gid://shopify/Product/" + data.product ||
        !event.promise ||
        event.target.closest?.(overlay) !== host.closest(overlay)
      )
        return
      stop()
      linked = null
      const ticket = epoch
      try {
        const result = await event.promise
        const v = result.variant
        if (ticket !== epoch || v?.availableForSale !== false) return
        const id = /^gid:\/\/shopify\/ProductVariant\/(\d+)$/.exec(v.id)?.[1]
        if (id && !data.excluded?.split(",").includes(id))
          show(id, "single" in data ? data.label : v.title || data.productTitle)
      } catch {
        // Keep an unresolved selection hidden.
      }
    }
    function reset() {
      note.textContent = ""
      input.removeAttribute("aria-invalid")
      input.removeAttribute("aria-describedby")
    }
    function show(id, label, choose = false) {
      stop()
      if (native() || (test !== null && params.get("variant") !== id)) return
      variant = id
      initialId = variantOf(linked)
      url = location.href
      find("heading").textContent = label ? data.heading.replace("__variant__", () => label) : data.generic
      form.hidden = false
      find("choice").hidden = picker.disabled = !choose
      picker.required = choose
      if (choose) picker.value = id
      reset()
      busy(false)
      host.hidden = false
      if (test !== null && !editor) {
        input.value = "signup-test@example.invalid"
        find("description").textContent = data.test
        visibleTest(epoch)
      }
    }
    async function visibleTest(ticket) {
      button.disabled = true
      if (!host.getClientRects().length || getComputedStyle(host).visibility !== "visible") return
      try {
        await post("visible")
      } catch {
        if (current(ticket)) fail(data.error)
      }
      if (current(ticket)) button.disabled = false
    }
    function busy(working) {
      form.setAttribute("aria-busy", String(working))
      data.state = working ? "busy" : "ready"
      button.disabled = working || !variant
      input.readOnly = working || test !== null
    }
    function current(ticket) {
      return ticket === epoch && !native() && url === location.href
    }
    function fail(message, invalid = false) {
      data.state = "error"
      note.textContent = message
      if (invalid) {
        input.setAttribute("aria-invalid", "true")
        input.setAttribute("aria-describedby", note.id)
        input.focus()
      } else note.focus()
    }
    async function post(stage) {
      const { proxy, root, product, country } = data
      const match = /^\/?(apps|a|tools|community)\/([\w-]+)\/?$/.exec(proxy)
      if (!match) throw new Error("Invalid proxy")
      const base = (window.Shopify?.routes?.root || root || "/").replace(/\/$/, "")
      const path = new URL(base + "/" + match[1] + "/" + match[2] + "/restock", location.origin)
      if (path.origin !== location.origin) throw new Error("Invalid root")
      request = new AbortController()
      const payload = {
        host: location.hostname,
        root: base || "/",
        locale: data.locale || undefined,
        product_id: product,
        variant_id: variant,
        email: input.value.trim(),
        country
      }
      if (test !== null) Object.assign(payload, { test, stage, theme_id: window.Shopify?.theme?.id })
      const response = await fetch(path.pathname, {
        method: "POST",
        redirect: "error",
        signal: request.signal,
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(payload)
      })
      const result = await response.json()
      if (!response.ok || result?.ok !== true || (test !== null && result.stage !== stage))
        throw new Error(result?.error)
    }
    async function submit(event) {
      event.preventDefault()
      if (editor || button.disabled || host.hidden || form.hidden || native()) return
      if (url !== location.href || (linked && !scope.contains(linked))) return initial()
      if (variantOf(linked) !== initialId) return readForm(linked)
      if (!input.checkValidity()) return fail(data.invalid, true)
      reset()
      const ticket = epoch
      busy(true)
      try {
        await post("submitted")
        if (!current(ticket)) return
        busy(false)
        form.hidden = true
        data.state = "success"
        note.textContent = test !== null ? data.tested : data.success
        note.focus()
      } catch (error) {
        if (!current(ticket)) return
        busy(false)
        if (error.message === "invalid-email") return fail(data.invalid, true)
        if (error.message === "unknown-variant") return fail(data.unavailable)
        fail(error.message === "too-many" ? data.throttled : data.error)
      }
    }
  }
  customElements.define("mk-restock", RestockSignup)
}
