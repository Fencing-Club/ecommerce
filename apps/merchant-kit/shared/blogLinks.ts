// Public storefront hooks only. Never serialize an evidence key, shop installation or job ID.
const resources = { product: "Product", page: "Page", article: "Article" } as const

function resource(url: string) {
  if (!URL.canParse(url)) {
    return
  }
  const parsed = new URL(url)
  if (parsed.protocol !== "https:" || parsed.username || parsed.password) {
    return
  }
  const match = /\/(products|pages|blogs\/[^/]+)\/([^/]+)\/?$/u.exec(parsed.pathname)
  if (!match) {
    return
  }
  if (match[1] === "products") {
    return { type: "product" as const, handle: match[2] }
  }
  return { type: match[1] === "pages" ? ("page" as const) : ("article" as const), handle: match[2] }
}

export function referenceAttributes(url: string, gid?: string) {
  const entry = resource(url)
  if (!entry || !gid) {
    return
  }
  const { type, handle } = entry
  const id = gid.split("/").at(-1)
  if (!id || !/^[1-9]\d{0,19}$/u.test(id) || gid !== "gid://shopify/" + resources[type] + "/" + id) {
    return
  }
  return {
    class: "mk-reference",
    "data-reference-type": type,
    ["data-" + type + "-id"]: id,
    ["data-" + type + "-handle"]: handle
  }
}

export function referenceId(url: string, get: (key: string) => string | undefined | null) {
  const entry = resource(url)
  if (!entry || get("data-reference-type") !== entry.type || get("data-" + entry.type + "-handle") !== entry.handle) {
    return
  }
  const id = get("data-" + entry.type + "-id")
  if (id && /^[1-9]\d{0,19}$/u.test(id)) {
    return "gid://shopify/" + resources[entry.type] + "/" + id
  }
}
