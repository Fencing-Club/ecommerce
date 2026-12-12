import type { ComponentType } from "preact"
import type { AdminApi } from "./adminApi"
import { EmailEditor } from "./emails/EmailEditor"
import { EmailsPage } from "./emails/EmailsPage"
import { OffersPage } from "./offers/OffersPage"
import { RestockPage } from "./restock/RestockPage"
import { matchPath, type Params, usePath } from "./router"
import { SettingsPage } from "./settings/SettingsPage"
import { VacationPage } from "./vacation/VacationPage"

type Page = {
  /** The page's path under the app. A part such as `:kind` takes any value, which the page gets in `params`. */
  path: string
  /** The `nav` key of its name in the app's menu, or nothing for a page the menu doesn't list. */
  nav?: string
  Page: ComponentType<{ api: AdminApi; params: Params }>
}

/**
 * The app's pages. The first is its home, which the app's name in the admin's menu opens; the rest with a `nav` key
 * are listed under it. Choosing one there, or following a link to one, shows it at its path.
 */
export const pages: readonly Page[] = [
  { path: "/", nav: "offers", Page: OffersPage },
  { path: "/back-in-stock", nav: "restock", Page: RestockPage },
  { path: "/vacation", nav: "vacation", Page: VacationPage },
  { path: "/emails", nav: "emails", Page: EmailsPage },
  { path: "/emails/:kind", Page: EmailEditor },
  { path: "/settings", nav: "settings", Page: SettingsPage }
]

/** Marks the menu's link to the app's home, which the menu doesn't list. Polaris's types don't know App Bridge's `rel`. */
const homeLink = { rel: "home" }

/** The page at a path, with its parts by name. A path the app doesn't have shows its home. */
function pageAt(path: string) {
  for (const page of pages) {
    const params = matchPath(page.path, path)
    if (params) {
      return { page, params }
    }
  }
  return { page: pages[0], params: {} }
}

export function App({ api }: { api: AdminApi }) {
  const path = usePath()
  const { page, params } = pageAt(path)
  const [home, ...rest] = pages
  return (
    <>
      <s-app-nav>
        <s-link href={home.path} {...homeLink}>
          {api.i18n.translate(`nav.${home.nav}`)}
        </s-link>
        {rest.flatMap(({ path, nav }) =>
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
