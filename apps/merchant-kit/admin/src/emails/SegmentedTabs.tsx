// Each group has one active choice. Arrow keys, Home and End move between choices.
import { useLayoutEffect, useRef } from "preact/hooks"

type Tab<Id extends string | number> = { id: Id; label: string; icon?: "desktop" | "mobile" }

type Props<Id extends string | number> = {
  /** Names the set for screen readers. */
  label: string
  tabs: readonly Tab<Id>[]
  selected: Id
  onSelect(id: Id): void
}

export function SegmentedTabs<Id extends string | number>({ label, tabs, selected, onSelect }: Props<Id>) {
  const listRef = useRef<HTMLFieldSetElement>(null)
  useLayoutEffect(() => {
    const group = listRef.current
    if (!group) {
      return
    }
    function move(event: KeyboardEvent) {
      const buttons = Array.from(listRef.current?.querySelectorAll("s-press-button") ?? [])
      const index = buttons.findIndex((button) => event.target === button)
      const next = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: buttons.length - 1 }[event.key]
      if (index < 0 || next === undefined) {
        return
      }
      event.preventDefault()
      const position = (next + buttons.length) % buttons.length
      const tab = tabs[position]
      if (tab) {
        buttons[position]?.focus()
        onSelect(tab.id)
      }
    }
    group.addEventListener("keydown", move)
    return () => group.removeEventListener("keydown", move)
  }, [tabs, onSelect])
  return (
    <fieldset
      ref={listRef}
      style={{ display: "flex", flexWrap: "wrap", gap: 4, margin: 0, padding: 0, border: 0 }}
      aria-label={label}
    >
      {tabs.map((tab) => (
        <s-press-button
          key={tab.id}
          variant="tertiary"
          icon={tab.icon}
          pressed={tab.id === selected}
          onClick={(event) => {
            // A press button toggles itself even when the active choice hasn't changed.
            event.currentTarget.pressed = true
            onSelect(tab.id)
          }}
        >
          {tab.label}
        </s-press-button>
      ))}
    </fieldset>
  )
}
