import type { ComponentChildren } from "preact"
import "./structuredData.css"

/** Native disclosure keeps its open state and keyboard behavior across data refreshes. */
export function Accordion({ label, children }: { label: string; children: ComponentChildren }) {
  return (
    <details className="sd-accordion">
      <summary>
        {label}
        <s-icon type="chevron-down" tone="neutral" />
      </summary>
      <div>{children}</div>
    </details>
  )
}
