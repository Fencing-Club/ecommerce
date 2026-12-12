// A small set of tabs drawn as a segmented control, which Polaris's components don't offer: the editor's Edit and
// Preview on phones, and the preview's Desktop and Phone. Arrow keys, Home and End move between them, as tabs do.
import type { ComponentChild } from "preact"
import { useRef } from "preact/hooks"

export type Tab<Id extends string> = { id: Id; label: string; icon?: ComponentChild }

type Props<Id extends string> = {
  /** Names the set for screen readers. */
  label: string
  tabs: readonly Tab<Id>[]
  selected: Id
  onSelect(id: Id): void
  /** The start of each tab's ID; its panel is `<idPrefix>-<id>-panel`, when it controls one. */
  idPrefix: string
  controlsPanels?: boolean
  /** Stretches the tabs across the width. */
  fill?: boolean
}

export const tabPanelId = (idPrefix: string, id: string) => `${idPrefix}-${id}-panel`
export const tabId = (idPrefix: string, id: string) => `${idPrefix}-${id}-tab`

export function SegmentedTabs<Id extends string>({
  label,
  tabs,
  selected,
  onSelect,
  idPrefix,
  controlsPanels = false,
  fill = false
}: Props<Id>) {
  const listRef = useRef<HTMLDivElement>(null)

  function move(event: KeyboardEvent, index: number) {
    const last = tabs.length - 1
    const next = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: last }[event.key]
    if (next === undefined) {
      return
    }
    event.preventDefault()
    const target = tabs[(next + tabs.length) % tabs.length]
    if (target) {
      onSelect(target.id)
      listRef.current?.querySelector<HTMLElement>(`#${CSS.escape(tabId(idPrefix, target.id))}`)?.focus()
    }
  }

  return (
    <div
      ref={listRef}
      role="tablist"
      aria-label={label}
      className={fill ? "segmented-tabs segmented-tabs--fill" : "segmented-tabs"}
    >
      {tabs.map((tab, index) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          id={tabId(idPrefix, tab.id)}
          className="segmented-tabs__tab"
          aria-selected={tab.id === selected}
          aria-controls={controlsPanels ? tabPanelId(idPrefix, tab.id) : undefined}
          tabIndex={tab.id === selected ? 0 : -1}
          onClick={() => onSelect(tab.id)}
          onKeyDown={(event) => move(event, index)}
        >
          {tab.icon}
          {tab.label}
        </button>
      ))}
    </div>
  )
}
