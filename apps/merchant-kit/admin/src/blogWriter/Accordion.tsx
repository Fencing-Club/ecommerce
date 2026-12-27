import type { ComponentChildren } from "preact"
import { useId, useState } from "preact/hooks"
import "./accordion.css"

type Props = { label: string; context?: string; value?: string; children: ComponentChildren }

/** Keep focus on the trigger and preserve the panel's form state while collapsed. */
export function Accordion({ label, context, value, children }: Props) {
  const id = useId()
  const [expanded, setExpanded] = useState(false)
  const trigger = id + "-trigger"
  return (
    <s-box border="base" borderRadius="base">
      <div className="bw-accordion">
        <button
          type="button"
          id={trigger}
          aria-label={context ? [label, context, value].filter(Boolean).join(", ") : undefined}
          aria-controls={id}
          aria-expanded={expanded}
          onClick={() => setExpanded((open) => !open)}
        >
          <span>{label}</span>
          {value && <s-badge>{value}</s-badge>}
          <s-icon type={expanded ? "chevron-up" : "chevron-down"} tone="neutral" />
        </button>
        <section aria-labelledby={trigger} id={id} hidden={!expanded}>
          <s-box padding="small-100 base base">{children}</s-box>
        </section>
      </div>
    </s-box>
  )
}
