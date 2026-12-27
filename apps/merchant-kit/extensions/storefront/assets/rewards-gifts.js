;(() => {
  const R = globalThis.MerchantKitRewards
  const { cents, inDates, tierOf, giftsOn, offered, fill, giftTotal, tierCents } = R
  const slot = (tier) => `mk_rewards:${tier.id}`
  const owned = (tier, item) => tierOf(item, [tier]) === tier.id && item.quantity === 1
  const custom = (tier, cart) => tier.gifts.find((g) => g.type === "custom" && g.id === cart.attributes?.[slot(tier)])
  const empty = () => ({ updates: {}, attributes: {}, add: [] })

  // Missing is a decision. Never infer consent, even for a single choice.
  function syncPlan(data, cart, now) {
    const plan = empty()
    for (const known of data.customChoices ?? []) {
      const chosen = cart.attributes?.[slot(known)]
      if (known.choices.includes(chosen) && !data.gifts?.tiers.some((t) => t.id === known.id && custom(t, cart)))
        plan.attributes[slot(known)] = ""
    }
    for (const tier of data.gifts?.tiers ?? []) {
      const gift = custom(tier, cart)
      if (
        gift &&
        (!gift.available ||
          !giftsOn(data, now) ||
          !inDates(tier, now) ||
          giftTotal(data, cart) < tierCents(tier, data.rate))
      )
        plan.attributes[slot(tier)] = ""
    }
    return plan
  }

  function choosePlan(tier, gift, cart) {
    const plan = empty()
    const key = slot(tier)
    if (cart.attributes?.[key] && !custom(tier, cart)) return plan
    for (const item of cart.items) {
      if (owned(tier, item) && item.properties._mk_rewards !== `${tier.id}:${gift?.id}`) plan.updates[item.key] = 0
    }
    if (gift?.type === "custom") plan.attributes[key] = gift.id
    else {
      if (custom(tier, cart)) plan.attributes[key] = ""
      if (
        gift &&
        !cart.items.some((item) => owned(tier, item) && item.properties._mk_rewards === `${tier.id}:${gift.id}`)
      )
        plan.add.push({ id: Number(gift.variantId), quantity: 1, properties: { _mk_rewards: `${tier.id}:${gift.id}` } })
    }
    return plan
  }

  function chosenGift(tier, cart) {
    const item = cart.items.find((line) => owned(tier, line))
    return item
      ? tier.gifts.find((g) => item.properties._mk_rewards === `${tier.id}:${g.id}`)
      : custom(tier, cart) || null
  }

  const isEmpty = (plan) =>
    Object.keys(plan.updates).length + Object.keys(plan.attributes).length + plan.add.length === 0

  /** Whether a line is a product that doesn't count toward gifts, as opposed to a gift or a gift card. */
  const leftOut = (data, item) =>
    !tierOf(item, data.gifts?.tiers) && !item.gift_card && Boolean(data.gifts.skip[item.product_id])

  /**
   * The bar's note when the cart has a line that doesn't count toward gifts, naming the collections: "Sale and
   * Clearance items don't count toward free gifts."
   */
  function note(ctx) {
    const { data, cart, escape } = ctx
    const counting = giftsOn(data, Date.now()) && data.gifts.counting
    if (!counting || !cart.items.some((item) => leftOut(data, item))) return ""
    const names = new Intl.ListFormat(ctx.locale, { type: "conjunction" }).format(counting.titles)
    const words = fill(counting.mode === "only" ? data.text.countOnly : data.text.countExcept, { collections: names })
    return `<p class="mk-rewards__note">${escape(words)}</p>`
  }

  /**
   * Learns whether the cart's products added since the page was drawn count toward gifts. Liquid lists the products
   * the page knew; the app proxy renders the collections of the cart's products, as Shopify has them now. Gives true
   * when it learned any.
   */
  async function learn(ctx) {
    const { counting, skip } = ctx.data.gifts
    const unknown = ctx.cart.items.filter(
      (item) => !tierOf(item, ctx.data.gifts.tiers) && !item.gift_card && !(item.product_id in skip)
    )
    if (!counting || unknown.length === 0) return false
    if (!/^\/(?:[a-z0-9_-]+\/)+rewards-cart$/i.test(counting.url)) return false
    const response = await ctx
      .nativeFetch(counting.url, { redirect: "error", headers: { Accept: "application/json" } })
      .catch(() => null)
    if (!response?.ok) return false
    const found = await response.json().catch(() => null)
    let learned = false
    for (const { product_id: id } of unknown) {
      if (!Array.isArray(found?.[id])) continue
      learned = true
      const inCollections = (found[id] || []).some((collection) => counting.ids.includes(String(collection)))
      skip[id] = inCollections !== (counting.mode === "only")
    }
    return learned
  }

  function giftHtml(ctx, gift, tier, group, chosen, preview) {
    const { escape, money, data } = ctx
    const value = gift.type === "product" ? gift.price : gift.value === null ? null : cents(gift.value, data.rate)
    const price = gift.available
      ? `<span class="mk-gift__free">${escape(data.text.free)}</span>${value ? `<s>${escape(money(value, false))}</s>` : ""}`
      : escape(data.text.unavailable)
    const photo = gift.image ? `<img src="${escape(gift.image)}" alt="" width="56" height="56" loading="lazy">` : ""
    const about = gift.description ? `<span class="mk-gift__description">${escape(gift.description)}</span>` : ""
    return `<label class="mk-gift"${gift.available ? "" : " data-unavailable"}><input class="mk-gift__input" type="radio" name="${group}" value="${escape(gift.id)}" data-tier="${escape(tier.id)}"${chosen === gift ? " checked" : ""}${!gift.available || preview ? " disabled" : ""}><span class="mk-gift__photo">${photo}</span><span class="mk-gift__details"><span class="mk-gift__name">${escape(gift.name)}</span>${about}<span class="mk-gift__price">${price}</span></span><span class="mk-gift__radio" aria-hidden="true"></span></label>`
  }

  /**
   * The gift choice: a panel for each reached tier with a choice still to make, and the chosen gift with Change gift
   * for a tier with a choice. A custom gift shows even without a choice, since the theme's cart doesn't list it. In the
   * theme editor, an empty cart previews the first tier with a choice.
   */
  function html(ctx, index) {
    const { data, cart, escape, icon, money } = ctx
    const now = Date.now()
    if (!giftsOn(data, now)) return ""
    const text = data.text
    const total = giftTotal(data, cart)
    const tiers = data.gifts.tiers
      .filter((tier) => inDates(tier, now))
      .map((tier) => ({ tier, amount: tierCents(tier, data.rate) }))
      .sort((a, b) => a.amount - b.amount)
    let reached = tiers.filter(({ amount }) => total >= amount)
    const preview = ctx.design && reached.length === 0
    if (preview) reached = tiers.filter(({ tier }) => offered(tier).length > 0).slice(0, 1)
    const open = reached.filter(({ tier }) => !chosenGift(tier, cart) && offered(tier).length > 0)
    const later = tiers.find(({ amount }) => total < amount && !preview)
    let out = ""
    for (const { tier, amount } of reached) {
      const chosen = chosenGift(tier, cart)
      const choice = offered(tier).length > 0
      const group = `mk-gift-${index}-${tier.id}`
      const list = (layout) =>
        `<fieldset class="mk-gifts mk-gifts--${layout}" aria-labelledby="${group}-title">${tier.gifts.map((gift) => giftHtml(ctx, gift, tier, group, chosen, preview)).join("")}${chosen ? `<button type="button" data-tier="${escape(tier.id)}" data-mk-remove>${escape(text.remove)}</button>` : ""}</fieldset><p class="mk-feedback" role="status"></p>`
      if (!chosen && choice) {
        const title = open.length > 1 ? fill(text.tierReady, { amount: money(amount, true) }) : text.ready
        const next =
          later && tier === open[open.length - 1].tier
            ? `<p class="mk-gift-choice__next">${icon("lock", 14)}<span>${escape(fill(text.next, { amount: money(later.amount, true), remaining: money(later.amount - total, false) }))}</span></p>`
            : ""
        out += `<section class="mk-gift-choice" data-tier="${escape(tier.id)}" aria-labelledby="${group}-title"><div class="mk-gift-choice__head"><span class="mk-gift-choice__badge">${icon("gift", 18)}</span><div class="mk-gift-choice__text"><h3 class="mk-gift-choice__title" id="${group}-title">${escape(title)}</h3><p class="mk-gift-choice__body">${escape(text.readyBody)}</p></div></div>${list("grid")}${next}</section>`
      } else if (chosen) {
        const photo = chosen.image
          ? `<img src="${escape(chosen.image)}" alt="" width="40" height="40" loading="lazy">`
          : ""
        const head = `<span class="mk-gift-line__photo">${photo}</span><span class="mk-gift-line__text"><span class="mk-gift-line__label" id="${group}-title">${escape(text.yours)}</span><span class="mk-gift-line__name">${escape(chosen.name)}</span></span>`
        out += `<details class="mk-gift-line" data-tier="${escape(tier.id)}"><summary>${head}<span class="mk-gift-line__change">${escape(text.change)}</span></summary>${list("list")}</details>`
      }
    }
    return out
  }

  /** Confirm a replacement is in stock before clearing the shopper's previous choice. */
  async function replaceChoice(plan, post) {
    if (plan.add.length) await post("cart/add.js", { items: plan.add })
    if (Object.keys(plan.updates).length || Object.keys(plan.attributes).length) {
      await post("cart/update.js", { updates: plan.updates, attributes: plan.attributes })
    }
  }

  function start(ctx) {
    const { data } = ctx
    const post = (path, body) =>
      ctx
        .nativeFetch(`${ctx.root}${path}`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify(body)
        })
        .then((response) => {
          if (!response.ok) throw new Error(`Cart ${path} failed`)
          return response.json()
        })

    async function apply(plan) {
      if (Object.keys(plan.updates).length + Object.keys(plan.attributes).length > 0) {
        await post("cart/update.js", { updates: plan.updates, attributes: plan.attributes })
      }
      if (plan.add.length > 0) await post("cart/add.js", { items: plan.add })
    }

    /** Tells the theme the cart changed, through Horizon's and Dawn's cart events, so its cart shows a gift line. */
    function tellTheme() {
      const { cart } = ctx
      const source = "rewards-cart"
      document.dispatchEvent(
        new CustomEvent("cart:update", {
          bubbles: true,
          detail: { resource: cart, sourceId: source, data: { source, itemCount: cart.item_count } }
        })
      )
      // Dawn's pubsub.js defines publish and PUB_SUB_EVENTS as globals.
      if (typeof globalThis.publish === "function" && typeof PUB_SUB_EVENTS !== "undefined") {
        globalThis.publish(PUB_SUB_EVENTS.cartUpdate, { source, cartData: cart })
      }
      document.dispatchEvent(new CustomEvent("rewards:cart", { detail: { cart } }))
    }

    async function current() {
      const response = await ctx.nativeFetch(`${ctx.root}cart.js`)
      if (!response.ok) throw new Error("Cart unavailable")
      return response.json()
    }
    const snapshot = (cart) =>
      JSON.stringify([
        cart.currency,
        cart.items.map((i) => [i.key, i.quantity, i.original_line_price]),
        Object.entries(cart.attributes ?? {}).sort()
      ])
    const sameCart = (cart) =>
      (!ctx.cart.token || ctx.cart.token === cart.token) && snapshot(cart) === snapshot(ctx.cart)
    let rounds = 0
    /** Brings the cart in step. It stops after three rounds, so a cart that won't change can't loop. */
    async function sync() {
      if (choosing) return
      if (data.gifts && (await learn(ctx).catch(() => false))) ctx.renderAll(true)
      if (
        ![...document.querySelectorAll("[data-mk-gift-choice]")].some(
          (host) => !host.closest("[data-rewards-theme]")
        ) ||
        (data.gifts?.counting && ctx.cart.items.some((item) => !(item.product_id in data.gifts.skip)))
      )
        return
      const plan = syncPlan(data, ctx.cart, Date.now())
      if (isEmpty(plan) || ctx.design) {
        rounds = 0
        return
      }
      if (rounds >= 3) return
      rounds += 1
      try {
        if (sameCart(await current())) await apply(plan)
      } finally {
        await ctx.refresh()
        tellTheme()
      }
    }

    let choosing = false
    async function choose(input) {
      const host = input.closest("[data-mk-gift-choice]")
      const tier = data.gifts.tiers.find((entry) => entry.id === input.dataset.tier)
      const gift = tier && tier.gifts.find((entry) => entry.id === input.value)
      if (
        !host ||
        host.closest("[data-rewards-theme]") ||
        !tier ||
        (!input.hasAttribute("data-mk-remove") && !gift?.available) ||
        choosing ||
        ctx.design
      )
        return
      choosing = true
      const radios = [...document.querySelectorAll("[data-mk-gift-choice] .mk-gift__input:enabled")]
      const previous = chosenGift(tier, ctx.cart)
      const within = (selector) => host.querySelector(`[data-tier="${CSS.escape(tier.id)}"] ${selector}`)
      host.setAttribute("aria-busy", "true")
      document.querySelectorAll("[data-mk-gift-choice] .mk-gift__input").forEach((radio) => (radio.disabled = true))
      try {
        const cart = await current()
        const now = Date.now()
        if (
          !sameCart(cart) ||
          (gift && (!giftsOn(data, now) || !inDates(tier, now) || giftTotal(data, cart) < tierCents(tier, data.rate)))
        )
          throw new Error("Cart changed")
        const plan = choosePlan(tier, gift, cart)
        if (isEmpty(plan)) throw new Error("Choice unavailable")
        if (plan.add.length) {
          await post("cart/add.js", { items: plan.add })
          const after = await current()
          if (
            after.token !== cart.token ||
            !after.items.some(
              (i) => owned(tier, i) && i.properties._mk_rewards === plan.add[0].properties._mk_rewards
            ) ||
            after.attributes?.[slot(tier)] !== cart.attributes?.[slot(tier)]
          )
            throw new Error("Cart changed")
          const remaining = choosePlan(tier, gift, after)
          if (
            remaining.add.length ||
            Object.keys(remaining.updates).some(
              (key) =>
                !cart.items.some(
                  (i) =>
                    owned(tier, i) &&
                    i.properties._mk_rewards === after.items.find((line) => line.key === key)?.properties._mk_rewards
                )
            )
          )
            throw new Error("Cart changed")
          await replaceChoice(remaining, post)
        } else await replaceChoice(plan, post)
        await ctx.refresh()
        if (chosenGift(tier, ctx.cart)?.id !== gift?.id) throw new Error("Choice did not save")
        tellTheme()
        const placed = within("summary") ?? within(".mk-gift__input:enabled")
        if (placed) placed.focus({ preventScroll: true })
      } catch {
        await ctx.refresh().catch(() => ctx.renderAll(true))
        const details = host.querySelector(`details[data-tier="${CSS.escape(tier.id)}"]`)
        if (details) details.open = true
        const feedback = within(".mk-feedback")
        if (feedback)
          feedback.textContent = fill(previous ? data.text.changeError : data.text.addError, {
            gift: gift?.name ?? previous?.name ?? ""
          })
        within(".mk-gift__input:enabled")?.focus({ preventScroll: true })
      } finally {
        for (const radio of radios)
          if (radio.isConnected) {
            radio.disabled = false
            radio.checked = radio.defaultChecked
          }
        choosing = false
        host.removeAttribute("aria-busy")
      }
    }

    document.addEventListener("click", (event) => {
      const button = event.target.closest?.("[data-mk-gift-choice] [data-mk-remove]")
      if (button) choose(button)
    })
    document.addEventListener("change", (event) => {
      const input = event.target
      if (input instanceof HTMLInputElement && input.matches("[data-mk-gift-choice] .mk-gift__input")) choose(input)
    })
    Object.assign(R.gifts, { html, sync })
    ctx.renderAll(true)
    return sync()
  }

  R.gifts = { syncPlan, choosePlan, replaceChoice, chosenGift, isEmpty, note, learn, start }
})()
