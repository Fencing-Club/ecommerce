;(() => {
  const R = (globalThis.MerchantKitRewards = globalThis.MerchantKitRewards || {})
  const cents = (amount, rate) => Math.round(Number(amount) * rate * 100)
  const inDates = (reward, now) =>
    (!reward.startsAt || now >= Date.parse(reward.startsAt)) && (!reward.endsAt || now < Date.parse(reward.endsAt))
  const tierOf = (item, tiers) =>
    tiers?.find((t) =>
      t.gifts.some(
        (g) =>
          g.type === "product" &&
          String(g.variantId) === String(item.variant_id) &&
          item.properties?._mk_rewards === `${t.id}:${g.id}`
      )
    )?.id
  const giftsOn = (data, now) => Boolean(data.gifts && inDates(data.gifts, now))
  const offered = (tier) => tier.gifts.filter((gift) => gift.available)
  const fill = (text, values) => text.replace(/\[(\w+)\]/g, (match, key) => (key in values ? values[key] : match))
  const giftTotal = (data, cart) =>
    cart.items.reduce(
      (sum, item) =>
        tierOf(item, data.gifts?.tiers) ||
        item.gift_card ||
        (data.gifts?.counting ? data.gifts.skip[item.product_id] !== false : data.gifts?.skip[item.product_id])
          ? sum
          : sum + item.original_line_price,
      0
    )
  const tierCents = (tier, rate) => tier.own ?? cents(tier.minimum, rate)

  function progress(data, cart, now) {
    const gifts = giftTotal(data, cart)
    const stops = []
    if (data.shipping?.validUntil * 1000 > now && inDates(data.shipping, now)) {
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
  let ctx, data, gifts, timer, pending
  const escape = (value) => String(value).replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`)
  const icon = (name, size) =>
    `<svg class="mk-icon" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${data.icons[name]}"/></svg>`
  function money(amount, short) {
    const currency = ctx.cart.currency
    const digits =
      short && amount % 100 === 0
        ? 0
        : new Intl.NumberFormat(ctx.locale, { style: "currency", currency }).resolvedOptions().maximumFractionDigits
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
    const tight = stops.some(
      (s, i) => s.amount - (stops[i - 1]?.amount ?? 0) < highest * 0.18 || money(s.amount, true).length > 7
    )
    return `<div class="mk-rewards${tight ? " mk-tight" : ""}"><p class="mk-rewards__message">${message}</p>${R.gifts?.note?.(ctx) || ""}<div class="mk-rewards__meter" aria-hidden="true"><span class="mk-rewards__fill" style="width:${filled.toFixed(2)}%"></span>${markers}</div><div class="mk-rewards__labels" aria-hidden="true">${labels}</div><p class="mk-sr">${escape(fill(text.summary, { rewards: summary.join(", ") }))}</p></div>`
  }

  function renderAll(fresh) {
    if (fresh) ctx.version += 1
    document.querySelectorAll(hosts).forEach((host, index) => {
      if (host.dataset.mkVersion === String(ctx.version) || host.closest("[data-rewards-theme]")) return
      const bar = host.hasAttribute("data-mk-rewards-bar")
      const html = bar ? barHtml() : R.gifts?.html?.(ctx, index) || ""
      const note = host.querySelector(".mk-editor-note")
      if ((html || !note) && host.mkHtml !== html) {
        host.innerHTML = html
        host.mkHtml = html
      }
      host.hidden = !html && !note
      host.dataset.mkVersion = String(ctx.version)
    })
  }

  const hosts = "[data-mk-rewards-bar],[data-mk-gift-choice]"
  const mounted = () => [...document.querySelectorAll(hosts)].some((host) => !host.closest("[data-rewards-theme]"))

  function loadGifts() {
    if (
      !mounted() ||
      gifts ||
      (!data.gifts &&
        !data.customChoices?.some((t) => t.choices.includes(ctx.cart.attributes?.[`mk_rewards:${t.id}`]))) ||
      (!ctx.design && !ctx.cart.item_count)
    )
      return
    gifts = new Promise((resolve, reject) => {
      const script = document.createElement("script")
      script.src = data.giftsScript
      script.onload = () => resolve()
      script.onerror = reject
      document.head.append(script)
    })
      .then(() => R.gifts.start(ctx))
      .catch(() => {
        if (!R.gifts?.sync) gifts = null
      })
  }

  let lastRead = 0
  async function refresh() {
    R.placeEmbed?.()
    if (!mounted()) return
    const read = ++lastRead
    const response = await nativeFetch(`${ctx.root}cart.js`, { headers: { Accept: "application/json" } })
    if (!response.ok) throw new Error("Cart refresh failed")
    const cart = await response.json()
    if (read !== lastRead) return
    ctx.cart = cart
    renderAll(true)
    if (R.gifts?.sync) await R.gifts.sync()
    else loadGifts()
  }

  async function changed(event) {
    if (event?.detail?.sourceId === "rewards-cart") return
    clearTimeout(timer)
    lastRead++
    if (event?.promise) {
      const operation = (pending = event.promise)
      await Promise.resolve(operation).catch(() => {})
      if (pending !== operation) return
      pending = null
    } else if (pending) return
    timer = setTimeout(() => refresh().catch(() => {}), 50)
  }

  function start() {
    data = read("script[data-mk-rewards]")
    if (!data || R.refresh) return
    data.rate = Number(shopify.currency?.rate || 1)
    const root = shopify.routes?.root || "/"
    const locale = document.documentElement.lang || undefined
    ctx = { data, cart: data.cart, root, locale, design: Boolean(shopify.designMode), version: 0 }
    Object.assign(ctx, { nativeFetch, escape, icon, money, renderAll, refresh })
    R.refresh = refresh
    const ttl = data.shipping?.validUntil * 1000 - Date.now()
    if (ttl > 0 && ttl <= 900000) setTimeout(() => renderAll(true), ttl + 5)
    globalThis.addEventListener("pageshow", changed)

    for (const event of [
      "cart:update",
      "cart:updated",
      "cart:change",
      "shopify:section:load",
      "rewards:refresh",
      "shopify:cart:lines-update",
      "shopify:cart:attributes-update",
      "shopify:cart:discount-update",
      "shopify:cart:view"
    ])
      document.addEventListener(event, changed)
    if (!customElements.get("mk-rewards-host")) {
      customElements.define(
        "mk-rewards-host",
        class extends HTMLElement {
          connectedCallback() {
            changed()
          }
        }
      )
    }
    R.placeEmbed?.()
    renderAll(true)
    loadGifts()
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start)
  else start()
})()
