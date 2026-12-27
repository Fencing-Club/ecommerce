import { useLayoutEffect, useState } from "preact/hooks"
import type { AdminApi } from "./adminApi"

type SaveBarProps = {
  api: Pick<AdminApi, "saveBar" | "i18n">
  id: string
  dirty: boolean
  saving: boolean
  disabled?: boolean
  onSave(): void
  onDiscard(): void
  discardConfirmation?: boolean
}

/** The editor owns its draft. This component owns the mounted App Bridge element and its visibility. */
export function SaveBar({ api, id, dirty, saving, disabled, onSave, onDiscard, discardConfirmation }: SaveBarProps) {
  const {
    saveBar,
    i18n: { translate: t }
  } = api
  const [failed, setFailed] = useState(false)
  const [attempt, retry] = useState(0)
  useLayoutEffect(() => {
    if (!dirty) {
      return
    }
    let active = true
    setFailed(false)
    void saveBar.show(id).catch(() => {
      if (active) {
        setFailed(true)
      }
    })
    return () => {
      active = false
      void saveBar.hide(id).catch(() => console.warn("Could not close the admin save bar"))
    }
  }, [dirty, saveBar, id, attempt])

  // App Bridge reads the primary action and loading state from these attributes.
  const primary = { variant: "primary", loading: saving ? "" : undefined }
  return (
    <>
      <ui-save-bar id={id} discardConfirmation={discardConfirmation}>
        <button {...primary} disabled={saving || disabled} onClick={onSave}>
          {t("saveBar.save")}
        </button>
        <button disabled={saving} onClick={onDiscard}>
          {t("saveBar.discard")}
        </button>
      </ui-save-bar>
      {dirty && failed && (
        <s-banner tone="critical" heading={t("saveBar.failed")}>
          <s-button slot="secondary-actions" onClick={() => retry(attempt + 1)}>
            {t("tryAgain")}
          </s-button>
        </s-banner>
      )}
    </>
  )
}
