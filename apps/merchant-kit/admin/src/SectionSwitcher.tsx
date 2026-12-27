import { useLayoutEffect, useRef, useState } from "preact/hooks"

type Props<Id extends string> = {
  label: string
  options: readonly { id: Id; label: string }[]
  selected: Id
  selectedLabel?: (label: string) => string
  fullWidth?: boolean
  onSelect: (id: Id) => void
  disabled?: boolean
}

/** For views within one page. Use links when each destination has its own URL. */
export function SectionSwitcher<Id extends string>({
  label,
  options,
  selected,
  selectedLabel,
  fullWidth = false,
  onSelect,
  disabled = false
}: Props<Id>) {
  const container = useRef<HTMLDivElement>(null)
  const row = useRef<HTMLFieldSetElement>(null)
  const restoreFocusRef = useRef(false)
  const [compact, setCompact] = useState(false)
  useLayoutEffect(() => {
    if (!restoreFocusRef.current) {
      return
    }
    restoreFocusRef.current = false
    const target = compact
      ? container.current?.querySelector("s-select")
      : row.current?.querySelector<HTMLElement>('s-button[aria-pressed="true"]')
    target?.focus()
  }, [compact])

  // Measure the translated buttons even while the picker is visible.
  useLayoutEffect(() => {
    const box = container.current
    const buttons = row.current
    if (!box || !buttons) {
      return
    }
    const measure = () => {
      const next = buttons.offsetWidth > box.clientWidth
      if (next !== compact) {
        restoreFocusRef.current = box.contains(document.activeElement)
        setCompact(next)
      }
    }
    let frame = 0
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(measure)
    })
    observer.observe(box)
    observer.observe(buttons)
    measure()
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [compact])
  return (
    <div ref={container} style={{ position: "relative", minWidth: 0 }}>
      <div
        style={compact ? { position: "absolute", inset: 0, overflow: "hidden", visibility: "hidden" } : undefined}
        inert={compact}
      >
        <fieldset aria-label={label} ref={row} style={{ width: "max-content", margin: 0, padding: 0, border: 0 }}>
          <s-stack direction="inline" gap="small-200">
            {options.map((option) => {
              const current = option.id === selected
              return (
                <s-button
                  key={option.id}
                  variant={current ? "secondary" : "tertiary"}
                  aria-pressed={current}
                  accessibilityLabel={current && selectedLabel ? selectedLabel(option.label) : option.label}
                  disabled={disabled}
                  onClick={() => onSelect(option.id)}
                >
                  {option.label}
                </s-button>
              )
            })}
          </s-stack>
        </fieldset>
      </div>
      {compact && (
        <s-box maxInlineSize={fullWidth ? "100%" : "260px"}>
          <s-select
            label={label}
            labelAccessibilityVisibility="exclusive"
            disabled={disabled}
            value={selected}
            onChange={(event) => {
              const id = options.find((option) => option.id === event.currentTarget.value)?.id
              if (id !== undefined) {
                onSelect(id)
              }
            }}
          >
            {options.map((option) => (
              <s-option key={option.id} value={option.id}>
                {option.label}
              </s-option>
            ))}
          </s-select>
        </s-box>
      )}
    </div>
  )
}
