import { useEffect, useState } from "preact/hooks"
import type { AdminApi } from "../adminApi"
import { type Reference, type StoreKind, safeUrl, searchSources, sourceKind } from "./references"

type Props = {
  api: AdminApi
  references: Reference[]
  canInsert: boolean
  onChange: (items: Reference[]) => void
  onInsert: (source: Reference) => void
}
type Results = { items: Reference[]; next: string | null }
type Search = { state: "ready"; results: Results } | { state: "loading" | "access" | "denied" | "failed" }

export function ReferencePanel({ api, references, onChange, onInsert, canInsert }: Props) {
  const t = (key: string, title = "") => api.i18n.translate("blogWriter." + key, { title })
  const [kind, setKind] = useState<StoreKind>("products")
  const [custom, setCustom] = useState(false)
  const [name, setName] = useState("")
  const [address, setAddress] = useState("")
  const [invalid, setInvalid] = useState("")
  const [term, setTerm] = useState("")
  const [pages, setPages] = useState<(string | null)[]>([null])
  const [requesting, setRequesting] = useState(false)
  const [declined, setDeclined] = useState(false)
  const [search, setSearch] = useState<Search>({ state: "loading" })
  const after = pages.at(-1) ?? null
  const activeScope = "read_online_store_pages"
  function reset() {
    setDeclined(false)
    setPages([null])
    setSearch({ state: "loading" })
  }
  useEffect(() => {
    if (custom) {
      return
    }
    let active = true
    async function run(): Promise<Search> {
      if (kind !== "products" && api.scopes) {
        const scopes = await api.scopes.query()
        if (
          !scopes.granted.some((scope) =>
            [activeScope, "read_content", "write_content", "write_online_store_pages"].includes(scope)
          )
        ) {
          return { state: scopes.optional.includes(activeScope) ? "access" : "denied" }
        }
      }
      if (!active) {
        return { state: "loading" }
      }
      return { state: "ready", results: await searchSources(api.query, kind, term, after) }
    }
    const timer = setTimeout(
      () => {
        void run()
          .then((result) => {
            if (active) {
              setSearch(result)
            }
          })
          .catch((error: unknown) => {
            if (active) {
              setSearch({
                state: error instanceof Error && /denied|access|permission/i.test(error.message) ? "denied" : "failed"
              })
            }
          })
      },
      term ? 250 : 0
    )
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [api, kind, term, after, pages, custom])
  function addUrl() {
    const url = safeUrl(address.trim())
    if (!url) {
      setInvalid("urlError")
      return
    }
    if (references.some((ref) => ref.url === url)) {
      setInvalid("duplicate")
      return
    }
    onChange([...references, { kind: "url", title: name.trim() || new URL(url).hostname, url }])
    setName("")
    setAddress("")
    setInvalid("")
    setCustom(false)
    reset()
  }
  const tip = canInsert ? "insertHelp" : "insertInRich"
  const results = search.state === "ready" ? search.results : undefined
  return (
    <aside className="bw-side" aria-label={t("references")}>
      <s-section>
        <s-stack gap="base">
          <s-heading>{t("references")}</s-heading>
          <s-stack direction="inline" gap="small">
            <s-button
              aria-pressed={!custom}
              variant={custom ? "tertiary" : "secondary"}
              onClick={() => {
                setCustom(false)
                reset()
              }}
            >
              {t("store")}
            </s-button>
            <s-button aria-pressed={custom} variant={custom ? "secondary" : "tertiary"} onClick={() => setCustom(true)}>
              {t("addUrl")}
            </s-button>
          </s-stack>
          {custom && (
            <>
              <s-text-field label={t("name")} value={name} onInput={(e) => setName(e.currentTarget.value)} />
              <s-text-field
                label={t("address")}
                value={address}
                placeholder="https://"
                error={invalid ? t(invalid) : undefined}
                onInput={(e) => {
                  setAddress(e.currentTarget.value)
                  setInvalid("")
                }}
              />
              <s-button onClick={addUrl}>{t("addReference")}</s-button>
            </>
          )}
          {!custom && (
            <>
              <s-search-field
                label={t("search")}
                placeholder={t("search")}
                labelAccessibilityVisibility="exclusive"
                value={term}
                onInput={(e) => {
                  setTerm(e.currentTarget.value)
                  reset()
                }}
              />
              <s-select
                label={t("type")}
                labelAccessibilityVisibility="exclusive"
                value={kind}
                onChange={(e) => {
                  const value = e.currentTarget.value
                  if (sourceKind(value)) {
                    setKind(value)
                    reset()
                  }
                }}
              >
                {["products", "pages", "articles"].map((key) => (
                  <s-option key={key} value={key}>
                    {t(key)}
                  </s-option>
                ))}
              </s-select>
              {search.state === "loading" && <output>{t("loading")}</output>}
              {search.state === "access" && (
                <s-banner heading={t("read")} tone="info">
                  {declined && <s-text>{t("declined")}</s-text>}
                  <s-button
                    slot="secondary-actions"
                    loading={requesting}
                    onClick={async () => {
                      setRequesting(true)
                      try {
                        const response = await api.scopes?.request([activeScope])
                        if (response?.result === "granted-all") {
                          reset()
                        } else {
                          setDeclined(true)
                        }
                      } catch {
                        setDeclined(true)
                      } finally {
                        setRequesting(false)
                      }
                    }}
                  >
                    {t("access")}
                  </s-button>
                </s-banner>
              )}
              {(search.state === "denied" || search.state === "failed") && (
                <s-banner heading={t(search.state)} tone="warning">
                  <s-button slot="secondary-actions" onClick={reset}>
                    {t("retry")}
                  </s-button>
                </s-banner>
              )}
              {results && !results.items.length && <s-text color="subdued">{t("noResults")}</s-text>}
              {results?.items.map((source) => {
                const used = references.some((item) => item.url === source.url)
                return (
                  <div className="bw-source" key={source.url}>
                    <s-link href={source.url} target="_blank">
                      {source.title}
                    </s-link>
                    {used ? (
                      <s-badge tone="success">{t("added")}</s-badge>
                    ) : (
                      <s-button
                        accessibilityLabel={t("addTitle", source.title)}
                        onClick={() => onChange([...references, source])}
                      >
                        {t("add")}
                      </s-button>
                    )}
                  </div>
                )
              })}
              {results && (results.next || pages.length > 1) && (
                <s-stack direction="inline" gap="small">
                  <s-button
                    disabled={pages.length === 1}
                    onClick={() => {
                      setSearch({ state: "loading" })
                      setPages(pages.slice(0, -1))
                    }}
                  >
                    {t("previous")}
                  </s-button>
                  <s-button
                    disabled={!results.next}
                    onClick={() => {
                      setSearch({ state: "loading" })
                      setPages([...pages, results.next])
                    }}
                  >
                    {t("next")}
                  </s-button>
                </s-stack>
              )}
            </>
          )}
        </s-stack>
      </s-section>
      <s-section>
        <s-stack gap="base">
          <s-heading>{t("saved")}</s-heading>
          <s-text color="subdued">{t(references.length ? tip : "empty")}</s-text>
          {references.map((source, index) => (
            <div className="bw-source" key={source.url}>
              <s-stack gap="small-300">
                <s-link href={source.url} target="_blank">
                  {source.title}
                </s-link>
                <s-text color="subdued">{new URL(source.url).hostname}</s-text>
              </s-stack>
              <s-stack direction="inline" gap="small-300">
                <s-button
                  disabled={!canInsert}
                  accessibilityLabel={t("insertTitle", source.title)}
                  onClick={() => onInsert(source)}
                >
                  {t("insert")}
                </s-button>
                <s-button
                  icon="x"
                  variant="tertiary"
                  accessibilityLabel={t("remove", source.title)}
                  onClick={() => {
                    onChange(references.filter((_, i) => i !== index))
                    setInvalid("")
                  }}
                />
              </s-stack>
            </div>
          ))}
        </s-stack>
      </s-section>
    </aside>
  )
}
