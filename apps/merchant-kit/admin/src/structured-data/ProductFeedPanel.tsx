import { useId, useRef, useState } from "preact/hooks"
import type { CoverageReport } from "../../../shared/structuredDataCoverage"
import { compareFeed } from "./feedComparison"

type FileState =
  | { status: "reading"; name: string }
  | { status: "failed"; message: string }
  | { status: "ready"; name: string; rows: NonNullable<ReturnType<typeof compareFeed>> }

export function ProductFeedPanel({
  feed,
  t
}: {
  feed: NonNullable<CoverageReport["feed"]>
  t: (key: string, values?: Record<string, string | number>) => string
}) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [fileState, setFileState] = useState<FileState>()
  const zoneRef = useRef<HTMLElementTagNameMap["s-drop-zone"]>(null)
  const chooseRef = useRef<HTMLElementTagNameMap["s-button"]>(null)
  const selectionRef = useRef(0)

  function clear(message?: string) {
    selectionRef.current++
    if (zoneRef.current) {
      zoneRef.current.value = ""
    }
    setFileState(message ? { status: "failed", message } : undefined)
  }

  async function choose(files: readonly File[]) {
    const file = files[0]
    if (files.length !== 1 || !file || !/\.(tsv|txt)$/i.test(file.name)) {
      clear("feedType")
      return
    }
    if (file.size > 5_000_000) {
      clear("feedSize")
      return
    }
    const current = ++selectionRef.current
    setFileState({ status: "reading", name: file.name })
    try {
      const text = await file.text()
      if (selectionRef.current !== current || !zoneRef.current) {
        return
      }
      const rows = compareFeed(feed, text)
      if (!rows) {
        clear("feedInvalid")
        return
      }
      setFileState({ status: "ready", name: file.name, rows })
    } catch {
      if (current === selectionRef.current && zoneRef.current) {
        clear("feedRead")
      }
    }
  }

  function result(differences: string[] | null) {
    if (!differences) {
      return <s-badge>{t("feedUnknown")}</s-badge>
    }
    if (differences.length) {
      return <s-badge tone="warning">{t("feedDifference", { fields: differences.join(", ") })}</s-badge>
    }
    return <s-badge tone="success">{t("feedMatch")}</s-badge>
  }

  return (
    <s-box border="base" borderRadius="base">
      {/* App Home's s-clickable doesn't forward aria-expanded to its focusable button. */}
      <button
        className="sd-feed-toggle"
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        {t("compare")}
        <s-icon type={open ? "chevron-up" : "chevron-down"} tone="neutral" />
      </button>
      <div id={id} hidden={!open}>
        <s-box padding="small-100 base base">
          <s-stack gap="small">
            <s-text color="subdued">
              {feed.country ? t("feedScope", { country: feed.country }) + " " : null}
              {t("feedHelp")}
            </s-text>
            <s-drop-zone
              ref={zoneRef}
              accept=".tsv,.txt"
              label={t("feedLabel")}
              labelAccessibilityVisibility="exclusive"
              error={fileState?.status === "failed" ? t(fileState.message) : undefined}
              onDropRejected={() => clear("feedType")}
              onInput={(e) => void choose(e.currentTarget.files)}
            >
              <s-stack gap="small-200" alignItems="center">
                <s-button ref={chooseRef}>{t("feedChoose")}</s-button>
                <span className="sd-drop-hint">
                  <s-text color="subdued">{t("feedDrop")}</s-text>
                </span>
              </s-stack>
            </s-drop-zone>
            <s-text color="subdued">{t("feedPrivate")}</s-text>
            {fileState && fileState.status !== "failed" ? (
              <s-grid gridTemplateColumns="minmax(0,1fr) auto" alignItems="center" gap="small">
                <s-text type="strong">{fileState.name}</s-text>
                <s-button
                  variant="tertiary"
                  onClick={() => {
                    clear()
                    chooseRef.current?.focus()
                  }}
                >
                  {t("feedRemove")}
                </s-button>
              </s-grid>
            ) : null}
            <div aria-live="polite">
              {fileState?.status === "reading" ? t("feedReading", { file: fileState.name }) : null}
              {fileState?.status === "ready" ? (
                <s-stack gap="small">
                  {!fileState.rows.length ? t("feedEmpty") : null}
                  {fileState.rows.slice(0, 100).map((row) => (
                    <div key={row.id}>
                      <s-divider />
                      <s-box paddingBlockStart="small">
                        <s-stack direction="inline" justifyContent="space-between" alignItems="center" gap="small">
                          <s-text>{row.id}</s-text>
                          {result(row.differences)}
                        </s-stack>
                      </s-box>
                    </div>
                  ))}
                  {fileState.rows.length > 100 ? t("feedMore") : null}
                </s-stack>
              ) : null}
            </div>
          </s-stack>
        </s-box>
      </div>
    </s-box>
  )
}
