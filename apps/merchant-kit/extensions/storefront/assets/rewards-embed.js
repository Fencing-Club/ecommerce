;(() => {
  const api = (globalThis.MerchantKitRewards ??= {})
  const embed = JSON.parse(document.querySelector("script[data-mk-rewards-embed]")?.textContent || "null")
  if (!embed || api.placeEmbed) return

  api.placeEmbed = () => {
    const drawer = document.querySelector(embed.drawers)
    const main = document.querySelector("main")
    for (const place of [embed.drawer && drawer, embed.page && /\/cart\/?$/.test(location.pathname) && main]) {
      if (!place || place.closest("[data-rewards-theme]")) continue
      const local = (selector) =>
        [...place.querySelectorAll(selector)].find((node) => place !== main || !node.closest(embed.drawers))
      const items = local(embed.items)
      if (!items || items.closest("table,[data-rewards-theme]")) continue
      for (const [kind, where] of Object.entries({ "rewards-bar": "before", "gift-choice": "after" })) {
        if (local(`[data-mk-${kind}]`)) continue
        const host = document.createElement("div")
        host.className = "mk-rewards-host mk-rewards-host--embed"
        host.setAttribute(`data-mk-${kind}`, "")
        host.setAttribute("style", embed.style)
        host.hidden = true
        items[where](host)
      }
    }
  }
  if (api.refresh) document.dispatchEvent(new CustomEvent("rewards:refresh"))
})()
