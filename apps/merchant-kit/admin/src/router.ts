// The app's page for the admin's current address. App Bridge moves the app between its pages without a reload when
// staff pick one in the admin's menu or follow a link in the app, so the page follows the address as it changes.
import { useEffect, useState } from "preact/hooks"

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
      params[part.slice(1)] = decodeURIComponent(value)
    } else if (part !== value) {
      return null
    }
  }
  return params
}

/** The address's path, kept current as App Bridge moves the app between its pages. */
export function usePath() {
  const [path, setPath] = useState(location.pathname)
  useEffect(() => {
    const follow = () => setPath(location.pathname)
    addEventListener("popstate", follow)
    return () => removeEventListener("popstate", follow)
  }, [])
  return path
}
