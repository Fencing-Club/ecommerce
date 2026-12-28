import { findByText, waitFor } from "@testing-library/dom"
import { render } from "preact"
import { type AdminApi, createI18n } from "../adminApi"
import { BlogWriterPage } from "./BlogWriterPage"
import type { Client } from "./workspace"
export default { title: "Merchant Kit/Blog writer", excludeStories: ["fixture", "namedButton"] }

export function fixture(mode: "ready" | "read" | "empty" | "failed" = "ready", client?: Client) {
  const root = document.createElement("div")
  const detail = { optional: ["read_online_store_pages"], required: ["read_products"], granted: ["read_products"] }
  if (mode !== "read") {
    detail.granted.push("read_online_store_pages")
  }
  const api: AdminApi = {
    i18n: createI18n("en-US"),
    intents: {},
    appId: "sample",
    loading: () => undefined,
    toast: { show: () => undefined },
    idToken: async () => "",
    pickCollections: async () => null,
    pickVariant: async () => null,
    saveBar: {
      show: async (id) => {
        root.querySelector("#" + id)?.setAttribute("data-visible", "true")
      },
      hide: async (id) => {
        root.querySelector("#" + id)?.removeAttribute("data-visible")
      },
      leaveConfirmation: async () => undefined
    },
    scopes: {
      query: async () => detail,
      request: async (scopes) => {
        detail.granted.push(...scopes)
        return { result: "granted-all", detail }
      },
      revoke: async () => ({ detail })
    },
    query: async (document, options) => {
      if (document.startsWith("query WriterScheduleBlog")) {
        return Response.json({ data: { blog: { id: options?.variables?.id, title: "Journal" } } }).json()
      }
      if (!document.startsWith("query Writing")) {
        throw new Error("Unexpected operation")
      }
      if (mode === "failed") {
        throw new Error("Unavailable")
      }
      const source = document.split("Writing")[1].split("(")[0]
      const titles: Record<string, string[]> = {
        Products: ["Ceramic dripper", "Paper filters", "House blend", "Digital scale", "Glass carafe"],
        Pages: ["Coffee brewing guide", "Shipping and returns", "About our roastery"],
        Articles: [
          "A guide to grind sizes",
          "Understanding brew ratios",
          "Light and dark roasts",
          "Choosing a coffee grinder"
        ]
      }
      const keyword = String(options?.variables?.q).split('"')[1]?.toLowerCase() ?? ""
      const nodes =
        mode === "empty"
          ? []
          : titles[source]
              .filter((title) => title.toLowerCase().includes(keyword))
              .map((title) => {
                const handle = title.toLowerCase().replaceAll(" ", "-")
                return {
                  id: "gid://shopify/" + source.slice(0, -1) + "/" + (titles[source].indexOf(title) + 1),
                  title,
                  handle,
                  onlineStoreUrl: "https://example.com/products/" + handle,
                  isPublished: true,
                  publishedAt: "2026-01-10T00:00:00Z",
                  blog: { handle: "journal" }
                }
              })
      return Response.json({
        data: {
          shop: { primaryDomain: { url: "https://example.com" } },
          results: { nodes, pageInfo: { hasNextPage: false, endCursor: null } }
        }
      }).json()
    }
  }
  render(
    <BlogWriterPage
      api={api}
      client={
        client ??
        (async () => {
          throw new Error("Offline fixture")
        })
      }
    />,
    root
  )
  return root
}
export function namedButton(root: HTMLElement, label: string): Promise<HTMLElement> {
  return waitFor(() => {
    const match = Array.from(root.querySelectorAll("s-button")).find(
      (button) => button.getAttribute("accessibilityLabel") === label || button.textContent === label
    )
    if (!match) {
      throw new Error("Missing button " + label)
    }
    return match
  })
}
type Canvas = { canvasElement: HTMLElement }
export const Write = {
  render: () => fixture(),
  play: async ({ canvasElement: root }: Canvas) => {
    const add = await namedButton(root, "Add Ceramic dripper")
    add.click()
    const insert = await namedButton(root, "Insert link to Ceramic dripper")
    const body = root.querySelector<HTMLElement>('[aria-label="Article body"]')
    if (!body || body.textContent) {
      throw new Error("Adding a reference changed the article")
    }
    insert.click()
    await findByText(body, "Ceramic dripper")
    const remove = await namedButton(root, "Remove Ceramic dripper from references")
    remove.click()
    await namedButton(root, "Add Ceramic dripper")
    if (
      !body.querySelector('a.mk-reference[href="https://example.com/products/ceramic-dripper"][data-product-id="1"]')
    ) {
      throw new Error("Inserted link lost")
    }
  }
}
export const Empty = {
  render: () => fixture("empty"),
  play: async ({ canvasElement: root }: Canvas) => {
    await findByText(root, /No published matches/)
    const add = await namedButton(root, "Add a URL")
    add.click()
    await namedButton(root, "Add reference")
  }
}
