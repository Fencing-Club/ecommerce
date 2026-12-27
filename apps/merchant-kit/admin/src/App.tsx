import type { ComponentType } from "preact"
import type { AdminApi } from "./adminApi"
import { deferredPage } from "./deferredPage"
import { OffersPage } from "./offers/OffersPage"
import { matchPath, type Params, usePath } from "./router"

type Page = {
  /** The page's path under the app. A part such as `:kind` takes any value, which the page gets in `params`. */
  path: string
  /** The `nav` key of its name in the app's menu, or nothing for a page the menu doesn't list. */
  nav?: string
  Page: ComponentType<{ api: AdminApi; params: Params }>
}

/**
 * The app's pages. The first is its home, which the app's name in the admin's menu also opens. Every page with a `nav`
 * key is listed under the app's name, the home page included, so Bundle and save has its own entry beside the others.
 * Choosing one there, or following a link to one, shows it at its path.
 */
export const pages: readonly Page[] = [
  { path: "/", nav: "offers", Page: OffersPage },
  {
    path: "/order-merge",
    nav: "orderMerge",
    Page: deferredPage(() => import("./orderMerge/OrderMergePage").then((m) => m.OrderMergePage))
  },
  {
    path: "/rewards",
    nav: "rewards",
    Page: deferredPage(() => import("./rewards/RewardsPage").then((module) => module.RewardsPage))
  },
  {
    path: "/back-in-stock",
    nav: "restock",
    Page: deferredPage(() => import("./restock/RestockPage").then((module) => module.RestockPage))
  },
  {
    path: "/vacation",
    nav: "vacation",
    Page: deferredPage(() => import("./vacation/VacationPage").then((module) => module.VacationPage))
  },
  {
    path: "/emails/:kind",
    Page: deferredPage(() => import("./emails/EmailEditor").then((module) => module.EmailEditor))
  },
  {
    path: "/structured-data",
    nav: "structuredData",
    Page: deferredPage(() => import("./structured-data/StructuredDataPage").then((module) => module.StructuredDataPage))
  },
  {
    path: "/structured-data/issues",
    Page: deferredPage(() => import("./structured-data/issues/IssuesPage").then((module) => module.IssuesPage))
  },
  {
    path: "/trust-signals",
    nav: "trustSignals",
    Page: deferredPage(() => import("./trustSignals/TrustSignalsPage").then((module) => module.TrustSignalsPage))
  },
  {
    path: "/blog-writer",
    nav: "blogWriter",
    Page: deferredPage(() => import("./blogWriter/BlogWriterPage").then((module) => module.BlogWriterPage))
  },
  {
    path: "/settings",
    nav: "settings",
    Page: deferredPage(() => import("./settings/SettingsPage").then((module) => module.SettingsPage))
  }
]

/** The page at a path, with its parts by name. A path the app doesn't have shows its home. */
function listingPages(feature?: string | null) {
  if (!feature) {
    return pages
  }
  const home = feature === "offers" ? "/" : "/" + feature
  const email = ["order-merge", "vacation", "back-in-stock"].includes(feature)
  return pages.filter(
    ({ path }) =>
      path === home ||
      path.startsWith(home + "/") ||
      (path === "/settings" && (email || feature === "structured-data")) ||
      (email && path === "/emails/:kind")
  )
}

function pageAt(path: string, available: readonly Page[], feature?: string | null) {
  for (const page of available) {
    const params = matchPath(page.path, path)
    if (params && (!feature || !params.kind || params.kind === feature)) {
      return { page, params }
    }
  }
  return { page: available[0], params: {} }
}

export function App({ api }: { api: AdminApi }) {
  const path = usePath(api.saveBar)
  const feature =
    typeof document === "undefined" ? null : document.querySelector('meta[name="app-feature"]')?.getAttribute("content")
  const available = listingPages(feature)
  const { page, params } = pageAt(path, available, feature)
  if (!page) {
    return null
  }
  return (
    <>
      <s-app-nav>
        {available.flatMap(({ path, nav }) =>
          nav
            ? [
                <s-link key={path} href={path}>
                  {api.i18n.translate(`nav.${nav}`)}
                </s-link>
              ]
            : []
        )}
      </s-app-nav>
      <page.Page key={path} api={api} params={params} />
    </>
  )
}
