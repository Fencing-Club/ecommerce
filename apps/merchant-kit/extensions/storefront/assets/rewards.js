/* Merchant Kit Rewards: the rewards bar, in Rewards blocks and the embed's cart. See docs/rewards-storefront.md. */
;(() => {
  const R = (globalThis.MerchantKitRewards = globalThis.MerchantKitRewards || {})
  /** An amount in the store's currency as cents of the cart's, as checkout converts it. */
  const cents = (amount, rate) => Math.round(Number(amount) * rate * 100)
  const inDates = (reward, now) =>
    (!reward.startsAt || now >= Date.parse(reward.startsAt)) && (!reward.endsAt || now < Date.parse(reward.endsAt))
  const tierOf = (item) => (item.properties && item.properties._reward) || null
  const giftsOn = (data, now) => Boolean(data.gifts && inDates(data.gifts, now))
  const offered = (tier) => tier.gifts.filter((gift) => gift.available)
  const fill = (text, values) => text.replace(/\[(\w+)\]/g, (match, key) => (key in values ? values[key] : match))
  /** Gifts count the subtotal before discounts, less gift lines and lines that don't count. */
  const giftTotal = (data, cart) =>
    cart.items.reduce(
      (sum, item) =>
        tierOf(item) || item.gift_card || data.gifts?.skip[item.product_id] ? sum : sum + item.original_line_price,
      0
    )
  /** A tier's amount in cents: its own in the cart's currency, or its minimum converted. */
  const tierCents = (tier, rate) => tier.own ?? cents(tier.minimum, rate)

  /** Each reward as a stop with the total it counts, the next stop, and the fill: to the next stop's total. */
  function progress(data, cart, now) {
    const gifts = giftTotal(data, cart)
    const stops = []
    if (data.shipping && inDates(data.shipping, now)) {
      stops.push({ kind: "shipping", amount: cents(data.shipping.minimum, data.rate), total: cart.total_price })
    }
    for (const tier of giftsOn(data, now) ? data.gifts.tiers : []) {
      const list = offered(tier)
      if (list.length && inDates(tier, now))
        stops.push({ kind: "gift", tier, gifts: list, amount: tierCents(tier, data.rate), total: gifts })
    }
    stops.sort((a, b) => a.amount - b.amount)
    const next = stops.find((stop) => stop.total < stop.amount) || null
    const highest = stops.length ? stops[stops.length - 1].amount : 0
    const measure = next ? next.total : Math.max(cart.total_price, gifts)
    return { stops, next, highest, gifts, fill: highest ? Math.min(100, (measure * 100) / highest) : 0 }
  }

  /** A tier's gifts named: one name, two or three as a choice, or a count from four on. */
  function giftWords(gifts, text, locale, forMessage) {
    if (gifts.length > 3) return fill(forMessage ? text.freeGiftChoiceMany : text.giftChoice, { total: gifts.length })
    const names = new Intl.ListFormat(locale, { type: "disjunction" }).format(gifts.map((gift) => gift.name))
    if (!forMessage) return names
    if (gifts.length > 1) return fill(text.freeGiftChoice, { gifts: names })
    return fill(gifts[0].count > 1 ? text.freeGiftSet : text.freeGift, { gift: names })
  }

  Object.assign(R, { cents, inDates, tierOf, giftsOn, offered, fill, giftTotal, tierCents, progress, giftWords })
  if (typeof document === "undefined") return

  const shopify = globalThis.Shopify || {}
  const nativeFetch = globalThis.fetch.bind(globalThis)
  const read = (selector) => JSON.parse(document.querySelector(selector)?.textContent || "null")
  let ctx, data, embed, gifts, timer, queued
  const escape = (value) => String(value).replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`)
  const icon = (name, size) =>
    `<svg class="mk-icon" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${data.icons[name]}"/></svg>`
  function money(amount, short) {
    const currency = ctx.cart.currency
    const digits = short && amount % 100 === 0 ? 0 : 2
    const format = { style: "currency", currency, currencyDisplay: "narrowSymbol", minimumFractionDigits: digits }
    const text = new Intl.NumberFormat(ctx.locale, { ...format, maximumFractionDigits: digits }).format(amount / 100)
    return short || currency === data.currency ? text : `${text} ${currency}`
  }

  function barHtml() {
    const { stops, next, highest, fill: filled } = progress(data, ctx.cart, Date.now())
    if (!stops.length || (!ctx.design && !ctx.cart.item_count)) return ""
    const text = data.text
    let message = `${icon("gift", 16)}<span>${escape(text.unlocked)}</span>`
    if (next) {
      const amount = money(next.amount - next.total, false)
      const words =
        next.kind === "shipping"
          ? fill(text.shippingRemaining, { amount })
          : fill(text.giftRemaining, { amount, gift: giftWords(next.gifts, text, ctx.locale, true) })
      message = `${icon(next.kind === "shipping" ? "truck" : "gift", 16)}<span>${escape(words)}</span>`
    }
    const summary = []
    let markers = ""
    let labels = ""
    for (const stop of stops) {
      const at = `--at:${((stop.amount * 100) / highest).toFixed(2)}%`
      const reward = stop.kind === "shipping" ? text.freeShipping : giftWords(stop.gifts, text, ctx.locale, false)
      const amount = money(stop.amount, true)
      summary.push(fill(text.stop, { reward, amount }))
      markers += `<span class="mk-rewards__stop" style="${at}" data-tooltip="${escape(reward)}"${stop.total >= stop.amount ? " data-reached" : ""}>${icon(stop.kind === "shipping" ? "truck" : "gift", 16)}</span>`
      labels += `<span class="mk-rewards__amount" style="${at}">${escape(amount)}</span>`
    }
    return `<div class="mk-rewards"><p class="mk-rewards__message">${message}</p>${R.gifts?.note?.(ctx) || ""}<div class="mk-rewards__meter" aria-hidden="true"><span class="mk-rewards__fill" style="width:${filled.toFixed(2)}%"></span>${markers}</div><div class="mk-rewards__labels" aria-hidden="true">${labels}</div><p class="mk-sr">${escape(fill(text.summary, { rewards: summary.join(", ") }))}</p></div>`
  }

  function renderAll(fresh) {
    if (fresh) ctx.version += 1
    document.querySelectorAll("[data-mk-rewards-bar], [data-mk-gift-choice]").forEach((host, index) => {
      if (host.dataset.mkVersion === String(ctx.version) || host.closest("[data-rewards-theme]")) return
      const bar = host.hasAttribute("data-mk-rewards-bar")
      const html = bar ? barHtml() : R.gifts?.html?.(ctx, index) || ""
      const note = host.querySelector(".mk-editor-note")
      if (html || !note) host.innerHTML = html
      host.hidden = !html && !note
      host.dataset.mkVersion = String(ctx.version)
    })
  }

  /** Puts the embed's bar above the items in the theme's cart drawer and cart page, and its gift choice below. */
  function placeEmbed() {
    if (!embed) return
    const places = [
      embed.drawer && document.querySelector(embed.drawers),
      embed.page && /\/cart\/?$/.test(location.pathname) && document.querySelector("main")
    ]
    for (const place of places) {
      const items = place && !place.closest("[data-rewards-theme]") && place.querySelector(embed.items)
      for (const [kind, where] of items ? Object.entries({ "rewards-bar": "before", "gift-choice": "after" }) : []) {
        if (place.querySelector(`[data-mk-${kind}]`)) continue
        const host = document.createElement("div")
        host.className = "mk-rewards-host mk-rewards-host--embed"
        host.setAttribute(`data-mk-${kind}`, "")
        host.setAttribute("style", embed.style)
        host.hidden = true
        items[where](host)
      }
    }
  }

  /** Loads rewards-gifts.js once the cart has items, or in the theme editor. */
  function loadGifts() {
    if (gifts || !data.gifts || (!ctx.design && !ctx.cart.item_count)) return
    gifts = new Promise((resolve, reject) => {
      const script = document.createElement("script")
      script.src = data.giftsScript
      script.onload = () => resolve(R.gifts.start(ctx))
      script.onerror = reject
      document.head.append(script)
    }).catch(() => {})
  }

  async function refresh() {
    const response = await nativeFetch(`${ctx.root}cart.js`, { headers: { Accept: "application/json" } })
    if (!response.ok) return
    ctx.cart = await response.json()
    renderAll(true)
    if (R.gifts?.sync) await R.gifts.sync()
    else loadGifts()
  }

  function changed() {
    clearTimeout(timer)
    timer = setTimeout(() => refresh().catch(() => {}), 50)
  }

  function start() {
    data = read("script[data-mk-rewards]")
    if (!data || document.querySelector("[data-rewards-theme]")) return
    embed = read("script[data-mk-rewards-embed]")
    data.rate = Number(shopify.currency?.rate || 1)
    const root = shopify.routes?.root || "/"
    const locale = document.documentElement.lang || undefined
    ctx = { data, cart: data.cart, root, locale, design: Boolean(shopify.designMode), version: 0 }
    Object.assign(ctx, { nativeFetch, escape, icon, money, renderAll, refresh })
    R.refresh = refresh

    // Any cart change the theme makes, through fetch or XMLHttpRequest, draws Rewards again.
    const changes = /\/cart\/(add|change|update|clear)(\.js)?(\?|$)/
    globalThis.fetch = (input, init) => {
      const request = nativeFetch(input, init)
      if (changes.test(String(input?.url || input?.href || input))) {
        request.then((response) => response.ok && changed()).catch(() => {})
      }
      return request
    }
    const open = XMLHttpRequest.prototype.open
    XMLHttpRequest.prototype.open = function (method, url, ...rest) {
      if (changes.test(String(url))) this.addEventListener("load", () => this.status < 400 && changed())
      return open.call(this, method, url, ...rest)
    }
    new MutationObserver(() => {
      if (queued) return
      queued = true
      requestAnimationFrame(() => {
        queued = false
        placeEmbed()
        renderAll(false)
      })
    }).observe(document.body, { childList: true, subtree: true })

    placeEmbed()
    renderAll(true)
    loadGifts()
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start)
  else start()
})()
