import { useState } from "preact/hooks"
import { researchSource, type Evidence, type WorkspaceResponse } from "../../../shared/blogWriter"
import { Accordion } from "./Accordion"
import type { Tools } from "./workspace"
export function EvidencePicker({
  tools,
  topic,
  pins,
  change
}: {
  tools: Tools
  topic?: string
  pins: Evidence[]
  change: (pins: Evidence[]) => void
}) {
  const { t, call, space, busy } = tools
  const [term, setTerm] = useState("")
  const [results, setResults] = useState<Evidence[]>()
  const [research, setResearch] = useState(!space.sources.length && !!space.features.research)
  const [questions, setQuestions] = useState<string>()
  const [warning, setWarning] = useState<WorkspaceResponse["researchWarning"]>()
  const query = questions ?? topic?.slice(0, 200) ?? ""
  const queries = query
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
  const invalid = queries.length > 2 || queries.some((line) => line.length > 200)
  function switchSearch(web: boolean) {
    setResearch(web)
    setResults(undefined)
    setWarning(undefined)
  }
  async function findReferences() {
    setResults(undefined)
    setWarning(undefined)
    const response = await call({ action: "research", queries })
    setResults(response?.results)
    setWarning(response?.researchWarning)
  }
  if (!space.sources.length && !pins.length && !space.features.research) {
    return null
  }
  return (
    <div className="bw-list">
      {space.features.research &&
        (space.sources.length ? (
          <fieldset className="bw-actions" aria-label={t("searchMode")}>
            <s-button
              variant={research ? "tertiary" : "secondary"}
              aria-pressed={!research}
              disabled={busy}
              onClick={() => switchSearch(false)}
            >
              {t("synced")}
            </s-button>
            <s-button
              variant={research ? "secondary" : "tertiary"}
              aria-pressed={research}
              disabled={busy}
              onClick={() => switchSearch(true)}
            >
              {t("research")}
            </s-button>
          </fieldset>
        ) : (
          <s-heading>{t("research")}</s-heading>
        ))}
      {research ? (
        <>
          <s-text-area
            label={t("questions")}
            value={query}
            details={t("questionLimit")}
            disabled={busy}
            error={invalid ? t("questionLimit") : undefined}
            onInput={(event) => {
              setQuestions(event.currentTarget.value)
              setResults(undefined)
              setWarning(undefined)
            }}
          />
          <s-text color="subdued">{t("researchHelp")}</s-text>
          <div className="bw-actions">
            <s-button icon="search" onClick={findReferences} disabled={busy || invalid || !queries.length}>
              {t("searchWeb")}
            </s-button>
          </div>
          {warning && <s-banner tone="warning">{t("researchWarning." + warning)}</s-banner>}
        </>
      ) : (
        !!space.sources.length && (
          <div className="bw-actions">
            <s-search-field
              label={t("find")}
              placeholder={t("find")}
              labelAccessibilityVisibility="exclusive"
              value={term}
              onInput={(e) => setTerm(e.currentTarget.value)}
            />
            <s-button
              disabled={busy}
              onClick={async () => setResults((await call({ action: "search", term }))?.results)}
            >
              {t("search")}
            </s-button>
          </div>
        )
      )}
      {!research && topic?.trim() && space.sources.some((s) => s.kind === "products" || s.kind === "articles") && (
        <>
          <s-button
            disabled={busy}
            onClick={async () =>
              setResults((await call({ action: "search", term: topic.slice(0, 200), related: true }))?.results)
            }
          >
            {t("relatedLinks")}
          </s-button>
          <s-text color="subdued">{t("linkHelp")}</s-text>
        </>
      )}
      {results && !results.length && !warning && <s-text color="subdued">{t("noResults")}</s-text>}
      {research && !!results?.length && <s-text color="subdued">{t("reviewSources")}</s-text>}
      {[...pins, ...(results ?? []).filter((v) => !pins.some((p) => p.id === v.id))].map((v, i) => {
        const pinned = i < pins.length
        return (
          <div className="bw-line" key={v.source + v.id}>
            <s-text color="subdued">
              {v.source === researchSource ? new URL(v.url).hostname : t("linkKinds." + v.kind)}
            </s-text>
            <div className="bw-foot">
              <a href={v.url} target="_blank" rel="noreferrer">
                {v.title}
              </a>
              <s-button
                disabled={!pinned && pins.length >= 8}
                accessibilityLabel={t(pinned ? "unpin" : "pin") + " " + v.title}
                onClick={() => change(pinned ? pins.filter((p) => p.id !== v.id) : [...pins, v])}
              >
                {t(pinned ? "unpin" : "pin")}
              </s-button>
            </div>
            <Accordion label={t("evidence")} context={v.title}>
              {v.excerpt}
            </Accordion>
          </div>
        )
      })}
    </div>
  )
}
