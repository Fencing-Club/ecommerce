import type { ComponentType } from "preact"
import { useLayoutEffect, useState } from "preact/hooks"
import type { AdminApi } from "./adminApi"
import type { Params } from "./router"

type PageProps = { api: AdminApi; params: Params }
type Page = ComponentType<PageProps>

/** Keep the navigation mounted. Cache only the page component, never a shop or an editor draft. */
export function deferredPage(load: () => Promise<Page>) {
  let loaded: Page | undefined
  return function DeferredPage(props: PageProps) {
    const [Page, setPage] = useState<Page | undefined | null>(() => loaded)
    useLayoutEffect(() => {
      if (Page !== undefined) {
        return
      }
      let active = true
      void load().then(
        (component) => {
          loaded = component
          if (active) {
            setPage(() => component)
          }
        },
        () => {
          if (active) {
            setPage(null)
          }
        }
      )
      return () => {
        active = false
      }
    }, [Page])

    const t = props.api.i18n.translate
    if (Page === undefined) {
      return <s-spinner accessibilityLabel={t("page.loading")} />
    }
    if (Page === null) {
      // Reload the entry document too. An older entry may refer to a chunk removed by a release.
      return (
        <s-page>
          <s-banner tone="critical" heading={t("page.failed")}>
            <s-button slot="secondary-actions" onClick={() => location.reload()}>
              {t("page.reload")}
            </s-button>
          </s-banner>
        </s-page>
      )
    }
    return <Page {...props} />
  }
}
