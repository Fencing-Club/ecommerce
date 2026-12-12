import type { Translate } from "../../shared/PackPriceTable"

type Props = {
  /** The bar's ID, which `api.saveBar.show` and `hide` take. */
  id: string
  t: Translate
  saving: boolean
  onSave(): void
  onDiscard(): void
  /** Asks before discarding, for a form whose changes take long to redo, such as an email. */
  discardConfirmation?: boolean
}

/** App Bridge reads which button saves, and whether it's working, from attributes buttons don't otherwise have. */
const saveButton = (saving: boolean) => ({ variant: "primary", loading: saving ? "" : undefined })

/**
 * The admin's save bar for a page's form. It shows while `api.saveBar.show` says so, and keeps staff from leaving with
 * unsaved changes. See docs/embedded-admin.md.
 */
export function SaveBar({ id, t, saving, onSave, onDiscard, discardConfirmation }: Props) {
  return (
    <ui-save-bar id={id} discardconfirmation={discardConfirmation ? "" : undefined}>
      <button {...saveButton(saving)} onClick={onSave}>
        {t("saveBar.save")}
      </button>
      <button onClick={onDiscard}>{t("saveBar.discard")}</button>
    </ui-save-bar>
  )
}
