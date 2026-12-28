import { useLayoutEffect, useRef, useState } from "preact/hooks"
// The Signals card: one row per signal in the list's order, which each place shows them in. Rows reorder by dragging
// their handle, by keyboard on the handle, or from their actions menu. See docs/trust-signals-page.md#the-list.
import type { Translate } from "../../../shared/translate"
import type { StoreValues, TrustSignal } from "../../../shared/trustSignals"
import { maxSignals } from "../../../shared/trustSignals"
import { plainSentence } from "./copy"
import { IconTile, Sentence } from "./SignalParts"
import type { RowBadge } from "./signalRules"

type Props = {
  t: Translate
  signals: readonly TrustSignal[]
  values: StoreValues
  badge(signal: TrustSignal): RowBadge | undefined
  /** A row's countries and dates, such as "United States, Dec 1 to Dec 18", or "" for everyone with no dates. */
  placeNames(signal: TrustSignal): string
  conditions(signal: TrustSignal): string
  /** A badge's reason, such as "Ended Dec 18" or "Free shipping minimum isn't set". */
  reason(badge: RowBadge): string
  onOpen(id: string): void
  onDuplicate(id: string): void
  onMove(from: number, to: number): void
  onToggle(id: string): void
  onDelete(id: string): void
}

const badgeTones = {
  off: "neutral",
  ended: "neutral",
  scheduled: "info",
  notShowing: "warning"
} as const

/** A signal's name in labels and announcements: its sentence as shoppers read it, or "No sentence". */
const signalName = (signal: TrustSignal, values: StoreValues, t: Translate) =>
  signal.name?.trim() || (signal.text.trim() === "" ? t("list.noText") : plainSentence(signal.text, values))

/** How rows slide aside during a drag and into their places after a reorder. */
const slide = { duration: 200, easing: "cubic-bezier(0.2, 0, 0, 1)" }
const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches

/** Rows slide aside as a drag passes them, and the dragged row follows the pointer without delay. */
function slideAside(rows: Map<string, HTMLElement>, dragged: string) {
  for (const [id, row] of rows) {
    row.style.transition = id === dragged || reducedMotion() ? "none" : `transform ${slide.duration}ms ${slide.easing}`
  }
}

/** A drag in progress: the row, its place when picked up and now, and each row's box at the start, in list order. */
type Drag = {
  id: string
  name: string
  from: number
  to: number
  startY: number
  slots: { id: string; top: number; height: number }[]
}

export function SignalList(props: Props) {
  const { t, signals, values, onMove } = props
  const rowsRef = useRef(new Map<string, HTMLElement>())
  /** The row picked up by keyboard, and where it started, so Escape can put it back. */
  const [picked, setPicked] = useState<{ id: string; from: number }>()
  const [dragging, setDragging] = useState<string>()
  const [announcement, setAnnouncement] = useState("")
  const dragRef = useRef<Drag | undefined>(undefined)
  /** Where each row was drawn just before a reorder, so rows slide from there to their new places. */
  const beforeRef = useRef<Map<string, number> | undefined>(undefined)
  /** Each row's handle, and the row whose handle takes focus back after a keyboard move re-orders the rows. */
  const handlesRef = useRef(new Map<string, HTMLElement>())
  const refocusRef = useRef<string | undefined>(undefined)
  useLayoutEffect(() => {
    const before = beforeRef.current
    beforeRef.current = undefined
    for (const [id, top] of before ?? []) {
      const row = rowsRef.current.get(id)
      if (row) {
        for (const animation of row.getAnimations()) {
          animation.cancel()
        }
        const offset = top - row.getBoundingClientRect().top
        if (Math.abs(offset) >= 1 && !reducedMotion()) {
          row.animate([{ transform: `translateY(${offset}px)` }, { transform: "none" }], slide)
        }
      }
    }
    if (refocusRef.current !== undefined) {
      handlesRef.current.get(refocusRef.current)?.focus()
      refocusRef.current = undefined
    }
  })

  /** Where each row is drawn now, mid-slide included. */
  const rowTops = () => new Map([...rowsRef.current].map(([id, row]) => [id, row.getBoundingClientRect().top]))

  function move(from: number, to: number) {
    if (from !== to) {
      beforeRef.current = rowTops()
      onMove(from, to)
    }
  }

  function startDrag(event: PointerEvent, signal: TrustSignal) {
    if (event.button !== 0) {
      return
    }
    event.preventDefault()
    if (event.currentTarget instanceof HTMLElement) {
      event.currentTarget.setPointerCapture(event.pointerId)
    }
    const rows = rowsRef.current
    const slots = signals.flatMap(({ id }) => {
      const row = rows.get(id)
      if (!row) {
        return []
      }
      for (const animation of row.getAnimations()) {
        animation.finish()
      }
      const box = row.getBoundingClientRect()
      return [{ id, top: box.top + scrollY, height: box.height }]
    })
    const from = slots.findIndex(({ id }) => id === signal.id)
    if (from < 0) {
      return
    }
    dragRef.current = { id: signal.id, name: signalName(signal, values, t), from, to: from, startY: event.pageY, slots }
    slideAside(rows, signal.id)
    setDragging(signal.id)

    // The row follows the pointer within the list. Rows it passes slide out of its way by its height, and the row
    // takes the place their slide left open.
    const follow = (moveEvent: PointerEvent) => {
      const drag = dragRef.current
      const self = drag?.slots[drag.from]
      const first = drag?.slots[0]
      const last = drag?.slots.at(-1)
      if (!drag || !self || !first || !last) {
        return
      }
      const offset = Math.min(
        Math.max(moveEvent.pageY - drag.startY, first.top - self.top),
        last.top + last.height - self.top - self.height
      )
      const middle = self.top + self.height / 2 + offset
      let to = drag.from
      for (const [index, slot] of drag.slots.entries()) {
        const row = rows.get(slot.id)
        const passed =
          (index < drag.from && middle < slot.top + slot.height / 2) ||
          (index > drag.from && middle > slot.top + slot.height / 2)
        if (passed) {
          to = index < drag.from ? Math.min(to, index) : Math.max(to, index)
        }
        if (row && index === drag.from) {
          row.style.transform = `translateY(${offset}px)`
        } else if (row) {
          row.style.transform = passed ? `translateY(${index < drag.from ? self.height : -self.height}px)` : ""
        }
      }
      drag.to = to
    }
    const drop = (endEvent: PointerEvent) => {
      removeEventListener("pointermove", follow)
      removeEventListener("pointerup", drop)
      removeEventListener("pointercancel", drop)
      const drag = dragRef.current
      dragRef.current = undefined
      // Rows slide from where they're drawn into their places in the new order, or back if the drag was cancelled.
      beforeRef.current = rowTops()
      for (const row of rows.values()) {
        row.style.transform = ""
        row.style.transition = ""
      }
      setDragging(undefined)
      if (drag && endEvent.type === "pointerup" && drag.to !== drag.from) {
        onMove(drag.from, drag.to)
        setAnnouncement(t("list.dropped", { signal: drag.name, position: drag.to + 1, count: drag.slots.length }))
      }
    }
    addEventListener("pointermove", follow)
    addEventListener("pointerup", drop)
    addEventListener("pointercancel", drop)
  }

  function handleKey(event: KeyboardEvent, signal: TrustSignal) {
    const from = signals.findIndex(({ id }) => id === signal.id)
    const name = signalName(signal, values, t)
    const count = signals.length
    if (event.key === " " || event.key === "Enter") {
      event.preventDefault()
      if (picked?.id === signal.id) {
        setPicked(undefined)
        setAnnouncement(t("list.dropped", { signal: name, position: from + 1, count }))
      } else {
        setPicked({ id: signal.id, from })
        setAnnouncement(t("list.picked", { signal: name }))
      }
    } else if (picked?.id === signal.id && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
      event.preventDefault()
      const to = Math.max(0, Math.min(count - 1, from + (event.key === "ArrowUp" ? -1 : 1)))
      if (to !== from) {
        // Moving the row's element blurs its handle, so the handle takes focus back once the rows re-render.
        refocusRef.current = signal.id
        move(from, to)
        setAnnouncement(t("list.moved", { signal: name, position: to + 1, count }))
      }
    } else if (picked?.id === signal.id && event.key === "Escape") {
      event.preventDefault()
      refocusRef.current = signal.id
      move(from, picked.from)
      setPicked(undefined)
      setAnnouncement(t("list.cancelled", { signal: name, position: picked.from + 1 }))
    }
  }

  const full = signals.length >= maxSignals
  const [search, setSearch] = useState("")
  const [filter, setFilter] = useState("")
  const term = filter || search.trim().toLocaleLowerCase()
  const matches = signals.filter(
    (signal) =>
      (!filter || signal.places.some((place) => place === filter)) &&
      [
        signalName(signal, values, t),
        signal.detail,
        signal.text,
        props.conditions(signal),
        ...signal.places.map((place) => t("places." + place))
      ]
        .join(" ")
        .toLocaleLowerCase()
        .includes(search.trim().toLocaleLowerCase())
  )

  return (
    <section className="trust-card">
      <div className="trust-toolbar">
        <h2>{t("list.heading", { count: signals.length })}</h2>
        <div className="trust-filter">
          <s-select
            label={t("preview.place")}
            labelAccessibilityVisibility="exclusive"
            value={filter}
            onChange={(e) => setFilter(e.currentTarget.value)}
          >
            <s-option value="">{t("dynamic.all")}</s-option>
            {["product", "collection", "cart", "home", "thank_you"].map((place) => (
              <s-option key={place} value={place}>
                {t("places." + place)}
              </s-option>
            ))}
          </s-select>
        </div>
      </div>
      {full ? <s-paragraph color="subdued">{t("list.limit", { max: maxSignals })}</s-paragraph> : null}
      {term ? <s-paragraph color="subdued">{t("list.filteredHelp")}</s-paragraph> : null}
      {!term && signals.length > 1 ? (
        <s-query-container>
          <s-box display="@container (inline-size <= 500px) none, auto">
            <s-paragraph color="subdued">{t("list.help")}</s-paragraph>
          </s-box>
          <s-box display="@container (inline-size <= 500px) auto, none">
            <s-paragraph color="subdued">{t("list.phoneHelp")}</s-paragraph>
          </s-box>
        </s-query-container>
      ) : null}
      {signals.length > 6 || search ? (
        <s-search-field label={t("list.search")} value={search} onInput={(e) => setSearch(e.currentTarget.value)} />
      ) : null}
      {term ? (
        <output>
          <s-stack gap="small-200" direction="inline" alignItems="center">
            <s-text>{matches.length ? t("list.found", { count: matches.length }) : t("list.noResults")}</s-text>
            <s-button
              variant="tertiary"
              onClick={() => {
                setSearch("")
                setFilter("")
              }}
            >
              {t("list.clear")}
            </s-button>
          </s-stack>
        </output>
      ) : null}
      <div aria-live="assertive">
        <s-text accessibilityVisibility="exclusive">{announcement}</s-text>
      </div>
      {/* On narrow screens rows drop their drag handle, as the actions menu moves them there. */}
      <s-query-container>
        <ul aria-label={t("list.label")} style={{ listStyle: "none", margin: 0, padding: 0 }}>
          {matches.map((signal, index) => {
            const name = signalName(signal, values, t)
            const badge = props.badge(signal)
            const conditions = props.conditions(signal)
            const menuId = `signal-actions-${signal.id}`
            const held = dragging === signal.id
            const lifted = picked?.id === signal.id || held
            // A dragged row is a raised card; a row picked up by keyboard is shaded.
            let background: "base" | "subdued" | "transparent" = "transparent"
            if (held) {
              background = "base"
            } else if (lifted) {
              background = "subdued"
            }
            return (
              <li
                key={signal.id}
                ref={(element) => {
                  if (element) {
                    rowsRef.current.set(signal.id, element)
                  } else {
                    rowsRef.current.delete(signal.id)
                  }
                }}
                style={
                  held
                    ? {
                        position: "relative",
                        zIndex: 1,
                        borderRadius: "0.75rem",
                        boxShadow: "0 8px 16px -4px rgba(26, 26, 26, 0.22), 0 0 0 1px rgba(26, 26, 26, 0.07)"
                      }
                    : undefined
                }
              >
                {index > 0 ? (
                  <div style={{ visibility: held ? "hidden" : undefined }}>
                    <s-divider />
                  </div>
                ) : null}
                <s-box paddingBlock="small-200" background={background} borderRadius={lifted ? "large" : "none"}>
                  <s-grid
                    gridTemplateColumns={
                      term ? "1fr auto" : "@container (inline-size <= 500px) 1fr auto, auto 1fr auto"
                    }
                    gap="small-200"
                    alignItems="center"
                  >
                    {/* A plain button rather than s-button, whose own pointer cursor would hide the grab cursor. */}
                    <s-box display={term ? "none" : "@container (inline-size <= 500px) none, auto"}>
                      <button
                        type="button"
                        ref={(element) => {
                          if (element) {
                            handlesRef.current.set(signal.id, element)
                          } else {
                            handlesRef.current.delete(signal.id)
                          }
                        }}
                        aria-label={t("list.reorder", { signal: name })}
                        onPointerDown={(event) => startDrag(event, signal)}
                        onKeyDown={(event) => handleKey(event, signal)}
                        onBlur={() => {
                          if (refocusRef.current !== signal.id) {
                            setPicked(undefined)
                          }
                        }}
                        style={{
                          display: "grid",
                          placeItems: "center",
                          inlineSize: "28px",
                          blockSize: "28px",
                          padding: 0,
                          border: "none",
                          borderRadius: "0.5rem",
                          background: "transparent",
                          color: "inherit",
                          touchAction: "none",
                          cursor: held ? "grabbing" : "grab"
                        }}
                      >
                        <s-icon type="drag-handle" />
                      </button>
                    </s-box>
                    {/* No label of its own: screen readers read the whole row, its status and places too. */}
                    <s-clickable onClick={() => props.onOpen(signal.id)} padding="small-200" borderRadius="base">
                      <div className="trust-row">
                        <IconTile icon={signal.icon} />
                        <div className="trust-row-copy">
                          <Sentence
                            text={signal.name || signal.text || name}
                            values={values}
                            valueName={(value) => t("valuesLower." + value)}
                          />
                          {signal.kind && signal.name ? (
                            <span className="trust-detail trust-description">
                              {t("dynamic.descriptions." + signal.kind)}
                            </span>
                          ) : null}
                          {(!signal.kind || !signal.name) && signal.detail ? (
                            <Sentence
                              text={signal.detail}
                              values={values}
                              valueName={(value) => t("valuesLower." + value)}
                              color="subdued"
                            />
                          ) : null}
                          {badge && badge.kind !== "off" ? (
                            <span className="trust-detail">{props.reason(badge)}</span>
                          ) : null}
                        </div>
                        <div className="trust-row-pages">
                          {props.placeNames(signal)}
                          {conditions ? <div className="trust-detail">{conditions}</div> : null}
                        </div>
                        <div className="trust-status">
                          {badge ? (
                            <s-badge tone={badgeTones[badge.kind]}>{t("badge." + badge.kind)}</s-badge>
                          ) : (
                            <s-badge tone="success">{t("edit.on")}</s-badge>
                          )}
                        </div>
                      </div>
                    </s-clickable>
                    <s-button
                      variant="tertiary"
                      icon="menu-horizontal"
                      commandFor={menuId}
                      accessibilityLabel={t("list.actions", { signal: name })}
                    />
                    <s-menu id={menuId} accessibilityLabel={t("list.actions", { signal: name })}>
                      <s-button icon="edit" onClick={() => props.onOpen(signal.id)}>
                        {t("menu.edit")}
                      </s-button>
                      <s-button icon="duplicate" disabled={full} onClick={() => props.onDuplicate(signal.id)}>
                        {t("menu.duplicate")}
                      </s-button>
                      {!term && index > 1 ? (
                        <s-button icon="rank-top" onClick={() => move(index, 0)}>
                          {t("menu.moveTop")}
                        </s-button>
                      ) : null}
                      {!term && index > 0 ? (
                        <s-button icon="arrow-up" onClick={() => move(index, index - 1)}>
                          {t("menu.moveUp")}
                        </s-button>
                      ) : null}
                      {!term && index < signals.length - 1 ? (
                        <s-button icon="arrow-down" onClick={() => move(index, index + 1)}>
                          {t("menu.moveDown")}
                        </s-button>
                      ) : null}
                      <s-button icon={signal.enabled ? "hide" : "view"} onClick={() => props.onToggle(signal.id)}>
                        {t(signal.enabled ? "menu.turnOff" : "menu.turnOn")}
                      </s-button>
                      <s-button icon="delete" tone="critical" onClick={() => props.onDelete(signal.id)}>
                        {t("menu.delete")}
                      </s-button>
                    </s-menu>
                  </s-grid>
                </s-box>
              </li>
            )
          })}
        </ul>
      </s-query-container>
      {/* Keeps the grabbing cursor wherever the pointer goes during a drag. */}
      {dragging ? <div style={{ position: "fixed", inset: 0, zIndex: 2, cursor: "grabbing" }} /> : null}
    </section>
  )
}
