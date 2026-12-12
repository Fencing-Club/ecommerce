import { render } from "preact"
import { useEffect, useState } from "preact/hooks"
import { OffersHome } from "./OffersHome"
import { VacationPage } from "./VacationPage"

type Listener = (type: string, listener: () => void) => void

/** The browser's Navigation API, which the app home runtime gives for routing; TypeScript's DOM types lack it. */
const hasNavigation = (
  scope: object
): scope is { navigation: { addEventListener: Listener; removeEventListener: Listener } } =>
  "navigation" in scope &&
  typeof scope.navigation === "object" &&
  scope.navigation !== null &&
  "addEventListener" in scope.navigation &&
  typeof scope.navigation.addEventListener === "function"

/** The app's pages: the Offers page at the app's home, and the Vacation page. The admin's sidebar links them. */
function App() {
  const [path, setPath] = useState(location.pathname)
  useEffect(() => {
    if (!hasNavigation(globalThis)) {
      return
    }
    const update = () => setPath(location.pathname)
    globalThis.navigation.addEventListener("currententrychange", update)
    return () => globalThis.navigation.removeEventListener("currententrychange", update)
  }, [])
  return (
    <>
      <s-app-nav>
        <s-link href="/vacation">{shopify.i18n.translate("nav.vacation")}</s-link>
      </s-app-nav>
      {path.endsWith("/vacation") ? <VacationPage api={shopify} /> : <OffersHome api={shopify} />}
    </>
  )
}

export default async () => {
  render(<App />, document.body)
}
