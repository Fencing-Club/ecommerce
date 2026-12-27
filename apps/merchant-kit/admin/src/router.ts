// The app's page for the admin's current address. App Bridge moves the app between its pages without a reload when
// staff pick one in the admin's menu or follow a link in the app, so the page follows the address as it changes.
import { useLayoutEffect, useState } from "preact/hooks"
import type { AdminApi } from "./adminApi"

export type Params = Readonly<Record<string, string>>

/**
 * A path's parts by name when it matches a pattern, such as `{ kind: "back-in-stock" }` for `/emails/back-in-stock`
 * and `/emails/:kind`, or null.
 */
export function matchPath(pattern: string, path: string): Params | null {
  const want = pattern.split("/").filter(Boolean)
  const have = path.split("/").filter(Boolean)
  if (want.length !== have.length) {
    return null
  }
  const params: Record<string, string> = {}
  for (const [index, part] of want.entries()) {
    const value = have[index] ?? ""
    if (part.startsWith(":")) {
      try {
        params[part.slice(1)] = decodeURIComponent(value)
      } catch {
        return null
      }
    } else if (part !== value) {
      return null
    }
  }
  return params
}

/** The address's path, kept current as App Bridge moves the app between its pages. */
export function usePath(saveBar: AdminApi["saveBar"]) {
  const [path, setPath] = useState(location.pathname)
  useLayoutEffect(() => {
    let current = true
    let move = 0
    // Same-page history (for example, a Trust signals editor) belongs to that page.
    const follow = async () => {
      const next = location.pathname
      const request = ++move
      if (next === path) {
        return
      }
      try {
        await saveBar.leaveConfirmation()
      } catch {
        // Keep the editor and its draft if App Bridge cannot confirm leaving.
        return
      }
      if (current && request === move && next === location.pathname) {
        setPath(next)
      }
    }
    addEventListener("popstate", follow)
    return () => {
      current = false
      removeEventListener("popstate", follow)
    }
  }, [path, saveBar])
  return path
}
