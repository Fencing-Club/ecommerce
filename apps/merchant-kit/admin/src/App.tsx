import type { ComponentType } from "preact"
import type { AdminApi } from "./adminApi"
import { EmailEditor } from "./emails/EmailEditor"
import { OffersPage } from "./offers/OffersPage"
import { RestockPage } from "./restock/RestockPage"
import { RewardsPage } from "./rewards/RewardsPage"
import { matchPath, type Params, usePath } from "./router"
import { SettingsPage } from "./settings/SettingsPage"
import { IssuesPage } from "./structured-data/issues/IssuesPage"
import { StructuredDataPage } from "./structured-data/StructuredDataPage"
import { TrustSignalsPage } from "./trustSignals/TrustSignalsPage"
import { VacationPage } from "./vacation/VacationPage"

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
  { path: "/rewards", nav: "rewards", Page: RewardsPage },
  { path: "/back-in-stock", nav: "restock", Page: RestockPage },
  { path: "/vacation", nav: "vacation", Page: VacationPage },
  { path: "/emails/:kind", Page: EmailEditor },
  { path: "/structured-data", nav: "structuredData", Page: StructuredDataPage },
  { path: "/structured-data/issues", Page: IssuesPage },
  { path: "/trust-signals", nav: "trustSignals", Page: TrustSignalsPage },
  { path: "/settings", nav: "settings", Page: SettingsPage }
]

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
  return (
    <>
      <s-app-nav>
        {pages.flatMap(({ path, nav }) =>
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
