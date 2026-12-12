import type { ComponentType } from "preact"
import type { AdminApi } from "./adminApi"
import { OffersPage } from "./offers/OffersPage"
import { RewardsPage } from "./rewards/RewardsPage"
import { StructuredDataPage } from "./structured-data/StructuredDataPage"
import { TrustSignalsPage } from "./trustSignals/TrustSignalsPage"

type Page = {
  /** The page's path under the app. */
  path: string
  /** The `nav` key of its name in the app's menu. */
  nav: string
  Page: ComponentType<{ api: AdminApi }>
}

/**
 * The app's pages. The first is its home, which the app's name in the admin's menu also opens. Every page is listed
 * under the app's name, the home page included, so Bundle and save has its own entry beside the others. Choosing one
 * there loads the app at its path.
 */
export const pages: readonly Page[] = [
  { path: "/", nav: "offers", Page: OffersPage },
  { path: "/rewards", nav: "rewards", Page: RewardsPage },
  { path: "/structured-data", nav: "structuredData", Page: StructuredDataPage },
  { path: "/trust-signals", nav: "trustSignals", Page: TrustSignalsPage }
]

export function App({ api, path }: { api: AdminApi; path: string }) {
  const { Page } = pages.find((page) => page.path === path) ?? pages[0]
  return (
    <>
      <s-app-nav>
        {pages.map((page) => (
          <s-link key={page.path} href={page.path}>
            {api.i18n.translate(`nav.${page.nav}`)}
          </s-link>
        ))}
      </s-app-nav>
      <Page api={api} />
    </>
  )
}
