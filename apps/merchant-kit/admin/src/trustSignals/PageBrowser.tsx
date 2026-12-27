import { useEffect, useRef, useState } from "preact/hooks"
import type { Translate } from "../../../shared/translate"
import type { AdminApi } from "../adminApi"
import { publishedPages } from "./sources"

type Props = {
  query: AdminApi["query"]
  scopes?: Pick<NonNullable<AdminApi["scopes"]>, "request">
  t: Translate
  onSelect(path: string): void
}
type Search = { filter: string; history: (string | null)[] }
type Result = { search: Search } & (
  | { page: Awaited<ReturnType<typeof publishedPages>>; error?: never }
  | { error: "denied" | "failed"; page?: never }
)

function firstPage(filter: string): Search {
  return { filter, history: [null] }
}

/** App Bridge's resource picker is limited to catalog resources. Only load pages when requested. */
export function PageBrowser({ query, scopes, t, onSelect }: Props) {
  const modal = useRef<HTMLElementTagNameMap["s-modal"]>(null)
  const [search, setSearch] = useState<Search>()
  const [result, setResult] = useState<Result>()
  // Never offer a selection from the previous search, even during the debounce.
  const { page, error } = result && result.search === search ? result : {}
  const { filter, history } = search ?? firstPage("")
  function retry() {
    setSearch((current) => (current && current === search ? { ...current } : current))
  }
  useEffect(() => {
    if (!search) {
      return
    }
    let active = true
    const timer = setTimeout(() => {
      void publishedPages(query, search.filter, search.history.at(-1) ?? null)
        .then((page) => {
          if (active) {
            setResult({ search, page })
          }
        })
        .catch((cause: unknown) => {
          if (active) {
            const denied = cause instanceof Error && /access|permission|denied/i.test(cause.message)
            setResult({ search, error: denied ? "denied" : "failed" })
          }
        })
    }, 200)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [query, search])
  return (
    <>
      <s-link
        onClick={() => {
          setSearch(firstPage(""))
          modal.current?.showOverlay()
        }}
      >
        {t("dynamic.browsePages")}
      </s-link>
      <s-modal ref={modal} id="trust-pages" heading={t("dynamic.browsePages")} onHide={() => setSearch(undefined)}>
        <s-stack gap="base">
          <s-search-field
            label={t("dynamic.findPage")}
            value={filter}
            onInput={(event) => {
              setSearch(firstPage(event.currentTarget.value))
            }}
          />
          {error ? (
            <s-banner tone="warning" heading={t(error === "denied" ? "dynamic.pageAccess" : "dynamic.pagesFailed")}>
              {t("dynamic.manualLink")}
              {error === "denied" && scopes ? (
                <s-button
                  slot="secondary-actions"
                  onClick={async () => {
                    try {
                      const response = await scopes.request(["read_online_store_pages"])
                      if (response.result === "granted-all") {
                        retry()
                      }
                    } catch {
                      // Keep the access banner in place if Shopify declines the request.
                    }
                  }}
                >
                  {t("dynamic.requestAccess")}
                </s-button>
              ) : null}
              <s-button slot="secondary-actions" onClick={retry}>
                {t("dynamic.retry")}
              </s-button>
            </s-banner>
          ) : null}
          {!error && !page ? <s-spinner accessibilityLabel={t("dynamic.loadingPages")} /> : null}
          {page ? (
            <>
              {page.nodes.length ? (
                page.nodes.map(({ title, handle }) => {
                  const path = "/pages/" + handle
                  return (
                    <div className="trust-page-link" key={handle}>
                      <s-icon type="page" />
                      <div>
                        <strong>{title}</strong>
                        <div className="trust-detail">{path}</div>
                      </div>
                      <s-button
                        accessibilityLabel={t("dynamic.usePage", { title })}
                        onClick={() => {
                          onSelect(path)
                          modal.current?.hideOverlay()
                        }}
                      >
                        {t("dynamic.choosePage")}
                      </s-button>
                    </div>
                  )
                })
              ) : (
                <s-paragraph>{t("dynamic.noPages")}</s-paragraph>
              )}
              {history.length > 1 || page.pageInfo.hasNextPage ? (
                <div className="trust-toolbar">
                  <s-button
                    disabled={history.length === 1}
                    onClick={() => setSearch({ filter, history: history.slice(0, -1) })}
                  >
                    {t("dynamic.previous")}
                  </s-button>
                  <s-button
                    disabled={!page.pageInfo.hasNextPage || !page.pageInfo.endCursor}
                    onClick={() => setSearch({ filter, history: [...history, page.pageInfo.endCursor] })}
                  >
                    {t("dynamic.next")}
                  </s-button>
                </div>
              ) : null}
            </>
          ) : null}
        </s-stack>
        <s-button slot="secondary-actions" commandFor="trust-pages" command="--hide">
          {t("edit.cancel")}
        </s-button>
      </s-modal>
    </>
  )
}
