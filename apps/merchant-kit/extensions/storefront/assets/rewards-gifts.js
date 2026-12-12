/**
 * Merchant Kit Rewards' gifts, which rewards.js loads once the cart has items: the gift choice, and keeping gift lines
 * and custom gift choices in step with what the cart has earned, as checkout expects. A product gift is a cart line
 * with a _reward property naming its tier; a custom gift is the tier's cart attribute holding the gift's name.
 */
;(() => {
  const R = globalThis.MerchantKitRewards
  const { cents, inDates, tierOf, giftsOn, offered, fill, giftTotal, tierCents } = R
  const attributePrefix = "Free gift at "
  const giftLine = (tier, gift) => ({ id: Number(gift.variantId), quantity: 1, properties: { _reward: tier.id } })
  const isLineOf = (gift, item) => gift.type === "product" && String(gift.variantId) === String(item.variant_id)

  /** The cart changes that bring gift lines and custom gift choices in step with the tiers the cart reaches. */
  function syncPlan(data, cart, now) {
    const plan = { updates: {}, attributes: {}, add: [] }
    const on = giftsOn(data, now)
    const tiers = data.gifts ? data.gifts.tiers : []
    const attributes = cart.attributes || {}
    const total = giftTotal(data, cart)
    for (const tier of tiers) {
      const reached = on && inDates(tier, now) && total >= tierCents(tier, data.rate)
      const gifts = offered(tier)
      let kept = null
      for (const item of cart.items.filter((line) => tierOf(line) === tier.id)) {
        if (reached && !kept && gifts.some((gift) => isLineOf(gift, item))) {
          kept = item
          if (item.quantity !== 1) plan.updates[item.key] = 1
        } else {
          plan.updates[item.key] = 0
        }
      }
      const chosen = attributes[tier.attribute] || ""
      const custom = reached && !kept && gifts.some((gift) => gift.type === "custom" && gift.name === chosen)
      if (chosen && !custom) plan.attributes[tier.attribute] = ""
      if (reached && !kept && !custom && gifts.length === 1) {
        if (gifts[0].type === "product") plan.add.push(giftLine(tier, gifts[0]))
        else plan.attributes[tier.attribute] = gifts[0].name
      }
    }
    const ids = new Set(tiers.map((tier) => tier.id))
    const names = new Set(tiers.map((tier) => tier.attribute))
    for (const item of cart.items) if (tierOf(item) && !ids.has(tierOf(item))) plan.updates[item.key] = 0
    for (const [name, value] of Object.entries(attributes)) {
      if (value && name.startsWith(attributePrefix) && !names.has(name)) plan.attributes[name] = ""
    }
    return plan
  }

  /** The cart changes that make a gift its tier's choice, in place of the tier's gift line or custom choice. */
  function choosePlan(tier, gift, cart) {
    const plan = { updates: {}, attributes: {}, add: [] }
    for (const item of cart.items) if (tierOf(item) === tier.id) plan.updates[item.key] = 0
    if (gift.type === "custom") plan.attributes[tier.attribute] = gift.name
    else {
      plan.add.push(giftLine(tier, gift))
      if ((cart.attributes || {})[tier.attribute]) plan.attributes[tier.attribute] = ""
    }
    return plan
  }

  /** The gift a tier holds in the cart: its gift line's, or its custom choice. */
  function chosenGift(tier, cart) {
    const line = cart.items.find((item) => tierOf(item) === tier.id)
    if (line) return tier.gifts.find((gift) => isLineOf(gift, line)) || null
    const chosen = (cart.attributes || {})[tier.attribute]
    return (chosen && tier.gifts.find((gift) => gift.type === "custom" && gift.name === chosen)) || null
  }

  const isEmpty = (plan) =>
    Object.keys(plan.updates).length + Object.keys(plan.attributes).length + plan.add.length === 0

  /** Whether a line is a product that doesn't count toward gifts, as opposed to a gift or a gift card. */
  const leftOut = (data, item) => !tierOf(item) && !item.gift_card && Boolean(data.gifts.skip[item.product_id])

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
    const unknown = ctx.cart.items.filter((item) => !tierOf(item) && !item.gift_card && !(item.product_id in skip))
    if (!counting || unknown.length === 0) return false
    const response = await ctx.nativeFetch(counting.url, { headers: { Accept: "application/json" } })
    const found = response.ok ? await response.json() : {}
    for (const { product_id: id } of unknown) {
      const inCollections = (found[id] || []).some((collection) => counting.ids.includes(String(collection)))
      skip[id] = inCollections !== (counting.mode === "only")
    }
    return true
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
    if (preview) reached = tiers.filter(({ tier }) => offered(tier).length > 1).slice(0, 1)
    const open = reached.filter(({ tier }) => !chosenGift(tier, cart) && offered(tier).length > 1)
    const later = tiers.find(({ amount }) => total < amount && !preview)
    let out = ""
    for (const { tier, amount } of reached) {
      const chosen = chosenGift(tier, cart)
      const choice = offered(tier).length > 1
      const group = `mk-gift-${index}-${tier.id}`
      const list = (layout) =>
        `<fieldset class="mk-gifts mk-gifts--${layout}" aria-labelledby="${group}-title">${tier.gifts.map((gift) => giftHtml(ctx, gift, tier, group, chosen, preview)).join("")}</fieldset><p class="mk-feedback" role="status"></p>`
      if (!chosen && choice) {
        const title = open.length > 1 ? fill(text.tierReady, { amount: money(amount, true) }) : text.ready
        const next =
          later && tier === open[open.length - 1].tier
            ? `<p class="mk-gift-choice__next">${icon("lock", 14)}<span>${escape(fill(text.next, { amount: money(later.amount, true), remaining: money(later.amount - total, false) }))}</span></p>`
            : ""
        out += `<section class="mk-gift-choice" data-tier="${escape(tier.id)}" aria-labelledby="${group}-title"><div class="mk-gift-choice__head"><span class="mk-gift-choice__badge">${icon("gift", 18)}</span><div class="mk-gift-choice__text"><h3 class="mk-gift-choice__title" id="${group}-title">${escape(title)}</h3><p class="mk-gift-choice__body">${escape(text.readyBody)}</p></div></div>${list("grid")}${next}</section>`
      } else if (chosen && (choice || chosen.type === "custom")) {
        const photo = chosen.image
          ? `<img src="${escape(chosen.image)}" alt="" width="40" height="40" loading="lazy">`
          : ""
        const head = `<span class="mk-gift-line__photo">${photo}</span><span class="mk-gift-line__text"><span class="mk-gift-line__label" id="${group}-title">${escape(text.yours)}</span><span class="mk-gift-line__name">${escape(chosen.name)}</span></span>`
        out += choice
          ? `<details class="mk-gift-line" data-tier="${escape(tier.id)}"><summary>${head}<span class="mk-gift-line__change">${escape(text.change)}</span></summary>${list("list")}</details>`
          : `<div class="mk-gift-line" data-tier="${escape(tier.id)}"><div class="mk-gift-line__row">${head}</div></div>`
      }
    }
    return out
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
      const source = "merchant-kit-rewards"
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
      document.dispatchEvent(new CustomEvent("merchant-kit:rewards-cart", { detail: { cart } }))
    }

    let rounds = 0
    /** Brings the cart in step. It stops after three rounds, so a cart that won't change can't loop. */
    async function sync() {
      if (await learn(ctx).catch(() => false)) ctx.renderAll(true)
      const plan = syncPlan(data, ctx.cart, Date.now())
      if (isEmpty(plan) || ctx.design) {
        rounds = 0
        return
      }
      if (rounds >= 3) return
      rounds += 1
      try {
        await apply(plan)
      } finally {
        await ctx.refresh()
        tellTheme()
      }
    }

    async function choose(input) {
      const host = input.closest("[data-mk-gift-choice]")
      const tier = data.gifts.tiers.find((entry) => entry.id === input.dataset.tier)
      const gift = tier && tier.gifts.find((entry) => entry.id === input.value)
      if (!host || !gift) return
      const previous = chosenGift(tier, ctx.cart)
      const within = (selector) => host.querySelector(`[data-tier="${CSS.escape(tier.id)}"] ${selector}`)
      host.setAttribute("aria-busy", "true")
      host.querySelectorAll(".mk-gift__input").forEach((radio) => (radio.disabled = true))
      try {
        await apply(choosePlan(tier, gift, ctx.cart))
        await ctx.refresh()
        tellTheme()
        const placed = within("summary")
        if (placed) placed.focus({ preventScroll: true })
      } catch {
        await ctx.refresh().catch(() => {})
        const feedback = within(".mk-feedback")
        if (feedback)
          feedback.textContent = fill(previous ? data.text.changeError : data.text.addError, { gift: gift.name })
      } finally {
        host.removeAttribute("aria-busy")
      }
    }

    document.addEventListener("change", (event) => {
      const input = event.target
      if (input instanceof HTMLInputElement && input.matches("[data-mk-gift-choice] .mk-gift__input")) choose(input)
    })
    Object.assign(R.gifts, { html, sync })
    ctx.renderAll(true)
    return sync()
  }

  R.gifts = { syncPlan, choosePlan, chosenGift, isEmpty, note, learn, start }
})()
