import { useEffect, useRef, useState } from "preact/hooks"
import type { Format } from "./format"
import { type CustomersField, type DatesField, ruleChecks, type RuleProblem, type TierField } from "./rewardsForm"
import { CustomersFields, DatesFields } from "./RuleFields"

export const tierRulesDialogId = "reward-tier-rules"

type Draft = { customers: CustomersField; dates: DatesField }

/**
 * A tier's own customers and dates, on top of the rules for all gifts. Its Customers menu starts with "Same as all
 * gifts", which adds no rule. Done checks the fields as Save would, then keeps them on the tier.
 */
export function TierRulesDialog({
  tier,
  tierName,
  storeTags,
  timeZone,
  onSave,
  onClose,
  format
}: {
  /** The tier being edited, or null when the dialog is closed. */
  tier: TierField | null
  tierName: string
  storeTags: readonly string[]
  timeZone: string
  onSave: (draft: Draft) => void
  onClose: () => void
  format: Format
}) {
  const { t } = format
  const modal = useRef<HTMLElementTagNameMap["s-modal"]>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [problems, setProblems] = useState<RuleProblem[]>([])

  useEffect(() => {
    if (tier) {
      setDraft({ customers: tier.customers, dates: tier.dates })
      setProblems([])
      modal.current?.showOverlay()
    } else {
      modal.current?.hideOverlay()
    }
    // Only a new tier resets the dialog.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [tier?.id])

  const error = (field: RuleProblem["field"]) => {
    const problem = problems.find((each) => each.field === field)
    return problem ? t(`rewards.checks.${problem.message}`) : undefined
  }

  const done = () => {
    if (!tier || !draft) {
      return
    }
    const found = ruleChecks(draft, tier.dates, timeZone, Date.now())
    setProblems(found)
    if (found.length === 0) {
      onSave(draft)
    }
  }

  return (
    <s-modal id={tierRulesDialogId} ref={modal} heading={t("rewards.tierRules.heading")} onHide={onClose}>
      {draft && (
        <s-stack gap="base">
          <s-text color="subdued">{t("rewards.tierRules.intro", { tier: tierName })}</s-text>
          <CustomersFields
            id="tier-rules"
            value={draft.customers}
            onChange={(customers) => setDraft({ ...draft, customers })}
            storeTags={storeTags}
            tagsError={error("tags")}
            everyoneLabel={t("rewards.tierRules.sameAsAll")}
            format={format}
          />
          <DatesFields
            id="tier-rules"
            value={draft.dates}
            onChange={(dates) => setDraft({ ...draft, dates })}
            error={error("dates")}
            format={format}
          />
        </s-stack>
      )}
      <s-button slot="secondary-actions" onClick={() => modal.current?.hideOverlay()}>
        {t("rewards.dialog.cancel")}
      </s-button>
      <s-button slot="primary-action" variant="primary" onClick={done}>
        {t("rewards.dialog.done")}
      </s-button>
    </s-modal>
  )
}
