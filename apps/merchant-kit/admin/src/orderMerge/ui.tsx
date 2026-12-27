import type { ComponentChildren } from "preact"
import { useId, useRef } from "preact/hooks"
import { formatMoney, type Purchase } from "../../../shared/orderMerge"
export function Choice<T extends string>({
  label,
  value,
  items,
  change,
  labels
}: {
  label: string
  value: T
  items: readonly T[]
  change: (v: T) => void
  labels?: Partial<Record<T, string>>
}) {
  return (
    <s-select
      label={label}
      value={value}
      onChange={(e) => {
        const next = items.find((x) => x === e.currentTarget.value)
        if (next !== undefined) {
          change(next)
        }
      }}
    >
      {items.map((s) => (
        <s-option key={s} value={s}>
          {labels?.[s] ?? s}
        </s-option>
      ))}
    </s-select>
  )
}
export function Check({
  label,
  checked,
  change,
  disabled = false
}: {
  label: string
  checked: boolean
  change: (on: boolean) => void
  disabled?: boolean
}) {
  return (
    <s-checkbox label={label} checked={checked} disabled={disabled} onChange={(e) => change(e.currentTarget.checked)} />
  )
}
export function Pair({ label, children }: { label: ComponentChildren; children: ComponentChildren }) {
  return (
    <div className="between">
      <span className="muted">{label}</span>
      <span className="number">{children}</span>
    </div>
  )
}
export function Original({ order }: { order: { id: string; name: string } }) {
  return (
    <s-link href={"shopify:admin/orders/" + order.id.split("/").at(-1)} target="_blank">
      {order.name}
    </s-link>
  )
}
export type OrderRef = Pick<Purchase, "id" | "name">

export function OrderLinks({ orders }: { orders: OrderRef[] }) {
  return (
    <span className="order-links">
      {orders.map((order, i) => (
        <span key={order.id}>
          {i > 0 ? ", " : null}
          <Original order={order} />
        </span>
      ))}
    </span>
  )
}

// Activity and policy messages include display numbers. Match only known, complete order names.
export function OrderText({ orders, text }: { orders: OrderRef[]; text: string }) {
  const refs = orders.filter((o) => o.name).sort((a, b) => b.name.length - a.name.length)
  const parts: ComponentChildren[] = []
  let start = 0
  const word = (c: string | undefined) => !!c && /[\p{L}\p{N}_]/u.test(c)
  for (let i = 0; i < text.length; i++) {
    if (word(text[i - 1])) {
      continue
    }
    const ref = refs.find((o) => text.startsWith(o.name, i) && !word(text[i + o.name.length]))
    if (ref) {
      parts.push(text.slice(start, i), <Original key={i} order={ref} />)
      start = i + ref.name.length
      i = start - 1
    }
  }
  return (
    <>
      {parts}
      {text.slice(start)}
    </>
  )
}
export function Card({ heading, children }: { heading?: string; children: ComponentChildren }) {
  return (
    <s-section>
      <div className="stack">
        {heading && <h2>{heading}</h2>}
        {children}
      </div>
    </s-section>
  )
}
export function FilterMenu({
  id,
  label,
  value,
  options,
  change,
  icon
}: {
  id: string
  label: string
  value: string
  options: string[]
  change: (v: string) => void
  icon: "calendar" | "filter"
}) {
  return (
    <div className="filter-menu">
      <s-button commandFor={id} icon={icon} accessibilityLabel={label + ", " + value}>
        {value}
      </s-button>
      <s-menu id={id} accessibilityLabel={label}>
        {options.map((item) => (
          <s-button key={item} icon={item === value ? "check" : undefined} onClick={() => change(item)}>
            {item}
          </s-button>
        ))}
      </s-menu>
    </div>
  )
}
export function CheckLine({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="checkline feature">
      <span className="tile">
        <s-icon type="check-circle" tone="success" />
      </span>
      <div>
        <strong>{title}</strong>
        <p className="muted">{detail}</p>
      </div>
    </div>
  )
}
export const names = (orders: { name: string }[]) => orders.map((o) => o.name).join(", ")
export const sum = (orders: Purchase[], key: "paid" | "shipping") =>
  formatMoney(
    orders.reduce((total, o) => total + o[key], 0),
    orders[0]?.currency ?? "USD"
  )
export const toggle = (ids: string[], id: string) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id])
export function download(name: string, rows: string[][]) {
  const field = (text: string) => '"' + (/^[=+@\-\t\r]/.test(text) ? "'" : "") + text.replaceAll('"', '""') + '"'
  const link = document.createElement("a")
  link.href = URL.createObjectURL(
    new Blob([rows.map((r) => r.map(field).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" })
  )
  link.download = name + ".csv"
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
const parts = (text: string) => text.split(/(\{\{ (?:order_numbers|merge_date) \}\})/g)
const variables = { order_numbers: "Order numbers", merge_date: "Merge date" }
export function TemplateInput({ label, value, change }: { label: string; value: string; change: (s: string) => void }) {
  const id = useId()
  const root = useRef<HTMLDivElement>(null)
  const cursorRef = useRef<{ index: number; start: number; end: number }>()
  const list = parts(value)
  const update = (i: number, text: string) => change(list.map((s, j) => (i === j ? text : s)).join(""))
  function focusAt(index: number, offset: number) {
    requestAnimationFrame(() => {
      const el = root.current?.querySelectorAll("input")[index / 2]
      el?.focus()
      el?.setSelectionRange(offset, offset)
    })
  }
  function remove(i: number) {
    const left = list[i - 1] ?? ""
    const right = list[i + 1] ?? ""
    const trim = left.endsWith(" ") && right.startsWith(" ")
    change(list.toSpliced(i, 2, trim ? right.trimStart() : right).join(""))
    focusAt(i - 1, left.length)
  }
  function insert(token: string) {
    const active = cursorRef.current
    const i = Math.min(active?.index ?? list.length - 1, list.length - 1)
    const text = list[i] ?? ""
    const before = text.slice(0, active?.start ?? text.length)
    const after = text.slice(active?.end ?? text.length)
    const left = (before || i > 0) && !before.endsWith(" ") ? " " : ""
    const right = after && !/^[\s,.)!?]/.test(after) ? " " : ""
    update(i, before + left + "{{ " + token + " }}" + right + after)
    cursorRef.current = { index: i + 2, start: right.length, end: right.length }
    focusAt(i + 2, right.length)
  }
  function segment(text: string, i: number) {
    const last = i === list.length - 1
    return (
      <span className={last ? "note-end" : "note-text"}>
        {!last && <span aria-hidden="true">{text}</span>}
        <input
          aria-label={i ? label + " text " + (i / 2 + 1) : label}
          value={text}
          onBlur={(e) => {
            const el = e.currentTarget
            cursorRef.current = { index: i, start: el.selectionStart ?? 0, end: el.selectionEnd ?? 0 }
          }}
          onInput={(e) => update(i, e.currentTarget.value)}
          onKeyDown={(e) => {
            const el = e.currentTarget
            if (e.isComposing || el.selectionStart !== el.selectionEnd) {
              return
            }
            if (i > 0 && el.selectionStart === 0 && (e.key === "Backspace" || e.key === "ArrowLeft")) {
              e.preventDefault()
              if (e.key === "Backspace") {
                remove(i - 1)
              } else {
                focusAt(i - 2, list[i - 2]?.length ?? 0)
              }
            } else if (!last && el.selectionEnd === text.length && (e.key === "Delete" || e.key === "ArrowRight")) {
              e.preventDefault()
              if (e.key === "Delete") {
                remove(i + 1)
              } else {
                focusAt(i + 2, 0)
              }
            }
          }}
        />
      </span>
    )
  }
  return (
    <div className="template-field">
      <div className="between">
        <span>{label}</span>
        <s-button variant="tertiary" commandFor={id}>
          <span className="insert-variable">
            <span aria-hidden="true">{"{ }"}</span> Insert variable
          </span>
        </s-button>
        <s-menu id={id} accessibilityLabel="Insert variable">
          {Object.entries(variables).map(([token, name]) => (
            <s-button key={token} onClick={() => insert(token)}>
              {name}
            </s-button>
          ))}
        </s-menu>
      </div>
      <div className="note-field" ref={root}>
        {list.map((text, i) => {
          if (i % 2) {
            return null
          }
          const token = list[i + 1]
          if (!token) {
            return segment(text, i)
          }
          const name = token.includes("order_numbers") ? variables.order_numbers : variables.merge_date
          return (
            <span key={i} className="note-pair">
              {segment(text, i)}
              <button
                type="button"
                className="chip variable"
                aria-label={"Remove " + name}
                onClick={() => remove(i + 1)}
              >
                <span aria-hidden="true">{"{ }"}</span>
                {name}
                <span aria-hidden="true">×</span>
              </button>
            </span>
          )
        })}
      </div>
    </div>
  )
}
