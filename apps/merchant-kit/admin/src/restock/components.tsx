import { createContext, type ComponentChildren, type ComponentProps } from "preact"
import { useContext, useEffect, useRef, useState } from "preact/hooks"
import { numericId } from "../../../shared/adminApi"
import type { AdminApi } from "../adminApi"
import { loadTemplate, previewTemplate, type Rendered } from "../emails/emailsApi"
import type { Sale } from "./attribution"
import { Icon } from "./Icon"
import type { Desk, Entry, List } from "./model"
import { subtitle } from "./model"
import type { Item } from "./restockApi"

export type View =
  | "Overview"
  | "Waitlists"
  | "Requests"
  | "Sales"
  | "Settings"
  | "variant"
  | "detail"
  | "checks"
  | "setup"
  | "import"
  | "activate"
  | "review"
  | "round"
  | "sold"
  | "order"
  | "preview"
export type Route = {
  page?: number
  search?: string
  sort?: string
  view: View
  id?: string
  issue?: boolean
  market?: string
  count?: number
  override?: boolean
  previous?: Route
  problem?: "changed" | "unknown"
  sent?: boolean
}
export type PendingAction =
  | "refresh"
  | "export"
  | "checks"
  | "testPreview"
  | "testSend"
  | "save"
  | "pickVariant"
  | "locations"
  | "mark"
  | "delete"
  | "previewImport"
  | "import"
  | "send"
  | "recheck"
  | "pause"
  | "resolve"
  | `match-${number}`

type State = {
  api: AdminApi
  desk: Desk
  route: Route
  go: (route: Route, replace?: boolean) => void
  back: () => void
  refresh: () => Promise<void>
  sales: Sale[] | null | undefined
  days: number
  setDays: (n: number) => void
  busy: boolean
  pending: PendingAction | undefined
  run: (action: PendingAction, fn: () => Promise<void>) => void
  mobile: boolean
}
export const Context = createContext<State | null>(null)
export function useDesk() {
  const state = useContext(Context)
  if (!state) {
    throw new Error("Missing desk")
  }
  const { api, desk, route } = state
  const t = api.i18n.translate
  const date = (value: string | number, clock = false) =>
    api.i18n.formatDate(new Date(value), {
      month: "short",
      day: "numeric",
      ...(clock ? { hour: "numeric", minute: "2-digit" } : {}),
      timeZone: desk.shop.ianaTimezone
    })
  const time = (value: string | number) =>
    api.i18n.formatDate(new Date(value), { hour: "numeric", minute: "2-digit", timeZone: desk.shop.ianaTimezone })
  const money = (amount: number) =>
    api.i18n.formatNumber(amount, { style: "currency", currency: desk.shop.currencyCode, minimumFractionDigits: 0 })
  const region = (code: string) => (code ? api.i18n.formatCountry(code) : t("restock.onlineStore"))
  const list = desk.lists.find((l) => l.item.id === route.id)
  return { ...state, t, date, time, money, region, list }
}
export function useAlertPreview(variantId?: string) {
  const { api } = useDesk()
  const source = variantId ? "variant:" + variantId : "sample"
  const [result, setResult] = useState<{ source: string; preview?: Rendered }>()
  useEffect(() => {
    const abort = new AbortController()
    const finish = (preview?: Rendered) => {
      if (!abort.signal.aborted) {
        setResult({ source, preview })
      }
    }
    void loadTemplate(api, "back-in-stock")
      .then(({ template }) => previewTemplate(api, "back-in-stock", template, source, abort.signal))
      .then(
        (preview) => finish(!variantId || preview.source === source ? preview : undefined),
        () => finish()
      )
    return () => abort.abort()
  }, [api, source, variantId])
  return result?.source === source ? (result.preview ?? null) : undefined
}

type Children = { children?: ComponentChildren }
export function Card({
  children,
  title,
  action,
  flush = false,
  className = ""
}: Children & { title?: ComponentChildren; action?: ComponentChildren; flush?: boolean; className?: string }) {
  return (
    <section className={"card " + (flush ? "flush " : "") + className}>
      {title && (
        <div className="row between sectionHead">
          <h2>{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  )
}
export function Heading({ title, children, main = false }: Children & { title: string; main?: boolean }) {
  const { back, t, busy } = useDesk()
  return (
    <header className="row between">
      <div className="row">
        {!main && (
          <s-button
            icon="arrow-left"
            disabled={busy}
            accessibilityLabel={t("restock.back")}
            variant="tertiary"
            onClick={back}
          />
        )}
        <h1 tabIndex={-1}>{title}</h1>
      </div>
      <div className="row wrap pageActions">{children}</div>
    </header>
  )
}
export function Product({
  item,
  size = 40,
  detail,
  children
}: Children & { item: Item; size?: number; detail?: string }) {
  return (
    <div className="row product">
      {item.imageUrl ? (
        <img className="thumb" width={size} height={size} src={item.imageUrl} alt="" />
      ) : (
        <span className="thumb" style={{ width: size, height: size }} aria-hidden="true">
          <Icon name="image" />
        </span>
      )}
      <div>
        <strong>{item.productTitle}</strong>
        <div className="muted">{detail ?? subtitle(item)}</div>
        {children}
      </div>
    </div>
  )
}
export function Stats({ rows }: { rows: [string, ComponentChildren, ComponentChildren?][] }) {
  return (
    <div className="metrics">
      {rows.map(([key, value, sub]) => (
        <div key={key}>
          <div>{key}</div>
          <strong>{value}</strong>
          {sub && <small>{sub}</small>}
        </div>
      ))}
    </div>
  )
}
const noticeIcons = {
  blue: "info",
  amber: "warning",
  green: "success",
  critical: "error",
  retry: "issue"
} as const
export function Notice({
  title,
  children,
  action,
  tone = "blue"
}: Children & { title: ComponentChildren; action?: ComponentChildren; tone?: keyof typeof noticeIcons }) {
  return (
    <div className={"notice " + tone} aria-live="polite">
      <Icon name={noticeIcons[tone]} />
      <div className="grow">
        <strong>{title}</strong>
        {children && <div>{children}</div>}
      </div>
      {action && <div className="noticeAction">{action}</div>}
    </div>
  )
}
export function Badge({ children, tone = "" }: Children & { tone?: string }) {
  return <span className={"badge " + tone}>{children}</span>
}
export function Select({
  icon = "select",
  ...props
}: ComponentProps<"select"> & {
  icon?: "select" | "filter" | "market" | "sort" | "date"
}) {
  return (
    <span className="iconField">
      <select {...props} />
      <Icon name={icon} />
    </span>
  )
}
export function Search({
  value,
  onInput,
  placeholder
}: {
  value: string
  onInput: (v: string) => void
  placeholder: string
}) {
  return (
    <span className="iconField grow">
      <input
        type="search"
        aria-label={placeholder}
        value={value}
        placeholder={placeholder}
        onInput={(e) => onInput(e.currentTarget.value)}
      />
      <Icon name="search" />
    </span>
  )
}
export function Modal({
  title,
  children,
  close,
  actions
}: Children & { title: string; close: () => void; actions?: ComponentChildren }) {
  const ref = useRef<HTMLDialogElement>(null)
  const { t, busy } = useDesk()
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    dialog?.querySelector<HTMLElement>("s-number-field")?.focus()
    return () => dialog?.close()
  }, [title])
  return (
    <dialog
      aria-labelledby="restock-modal-title"
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) {
          close()
        }
      }}
    >
      <div className="row between dialogHead">
        <h2 id="restock-modal-title">{title}</h2>
        <s-button icon="x" variant="tertiary" disabled={busy} accessibilityLabel={t("restock.close")} onClick={close} />
      </div>
      <div className="body stack">{children}</div>
      {actions && <footer className="row end wrap">{actions}</footer>}
    </dialog>
  )
}
export function Timeline({ events }: { events: [string, string, string, import("./Icon").IconName?][] }) {
  return (
    <div className="timeline">
      {events.map(([title, detail, at, tone], i) => (
        <div className="row top" key={i}>
          <span className="eventIcon" aria-hidden="true">
            <Icon name={tone ?? "event"} />
          </span>
          <div className="grow">
            <div className="row between wrap">
              <strong>{title}</strong>
              <small>{at}</small>
            </div>
            <p>{detail}</p>
          </div>
        </div>
      ))}
    </div>
  )
}
export function Paged<T>({
  rows,
  head,
  render,
  size = 7
}: {
  rows: T[]
  head: ComponentChildren
  render: (row: T, index: number) => ComponentChildren
  size?: number
}) {
  const [index, set] = useState(0)
  const { t } = useDesk()
  const pages = Math.ceil(rows.length / size),
    page = Math.max(0, Math.min(index, pages - 1)),
    start = page * size
  if (!rows.length) {
    return <p className="body">{t("restock.noResults")}</p>
  }
  return (
    <>
      <table>
        {head}
        <tbody>{rows.slice(start, start + size).map((r, i) => render(r, i + start))}</tbody>
      </table>
      {pages > 1 && (
        <div className="row between pager">
          <span aria-live="polite" aria-atomic="true">
            {t("restock.FirstLastOfTotal", {
              first: start + 1,
              last: Math.min(start + size, rows.length),
              total: rows.length
            })}
          </span>
          <div className="row">
            {pages > 5 && (
              <Select aria-label={t("restock.page")} value={page} onChange={(e) => set(Number(e.currentTarget.value))}>
                {Array.from({ length: pages }, (_, i) => (
                  <option key={i} value={i}>
                    {t("restock.pageNumberOfPages", { number: i + 1, pages })}
                  </option>
                ))}
              </Select>
            )}
            <s-button
              icon="chevron-left"
              variant="secondary"
              accessibilityLabel={t("restock.previousPage")}
              disabled={!page}
              onClick={() => set(page - 1)}
            />
            <s-button
              icon="chevron-right"
              variant="secondary"
              accessibilityLabel={t("restock.nextPage")}
              disabled={page === pages - 1}
              onClick={() => set(page + 1)}
            />
          </div>
        </div>
      )}
    </>
  )
}
export function Head({ labels, sorted }: { labels: string[]; sorted?: number }) {
  return (
    <thead>
      <tr>
        {labels.map((label, i) => (
          <th key={i} aria-sort={i === sorted ? "descending" : undefined}>
            {i === sorted && <Icon name="down" />} {label}
          </th>
        ))}
      </tr>
    </thead>
  )
}
export function Row({ children, open }: Children & { open: () => void }) {
  return (
    <tr
      className="interactive"
      onClick={(e) => {
        if (!(e.target instanceof Element && e.target.closest("s-button,s-link,s-clickable"))) {
          open()
        }
      }}
    >
      {children}
    </tr>
  )
}
export const adminProduct = (item: Item) =>
  "shopify://admin/products/" + numericId(item.productId) + "/variants/" + numericId(item.id)
export function download(name: string, file: Blob) {
  const url = URL.createObjectURL(file),
    a = document.createElement("a")
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
export function csv(rows: (string | number)[][]) {
  const text = rows
    .map((row) =>
      row
        .map(
          (value) =>
            '"' +
            String(value)
              .replace(/^[=+@\-\t\r]/, "'$&")
              .replaceAll('"', '""') +
            '"'
        )
        .join(",")
    )
    .join("\r\n")
  download("back-in-stock.csv", new Blob([text], { type: "text/csv;charset=utf-8" }))
}
export function exportQueue(rows: Entry[]) {
  csv([
    ["email", "variant_id", "country_code", "requested_at"],
    ...rows.map((r) => [r.email, numericId(r.variantId), r.country, r.requestedAt])
  ])
}
export function RuleSummary({ list }: { list: List }) {
  const { t, desk, go } = useDesk()
  const s = desk.settings
  return (
    <Card
      title={t("restock.sendingRules")}
      action={<s-link onClick={() => go({ view: "Settings" })}>{t("restock.edit")}</s-link>}
    >
      <div className="pairs">
        <div>
          {t("restock.approval")}
          <strong>
            {(() => {
              if (!s.enabled) {
                return t("restock.paused")
              }
              if (s.review) {
                return t("restock.everyRound")
              }
              return t("restock.automatic")
            })()}
          </strong>
        </div>
        <div>
          {t("restock.minimumStock")}
          <strong>{list.minimum}</strong>
        </div>
        <div>
          {t("restock.customersPerUnit")}
          <strong>{s.alertsPerUnit ?? t("restock.everyone")}</strong>
        </div>
        {s.alertsPerUnit !== null && (
          <div>
            {t("restock.timeBetweenRounds")}
            <strong>{t("restock.HoursHours", { count: s.hoursBetweenRounds })}</strong>
          </div>
        )}
      </div>
      <hr />
      <p>{t("restock.oldestRequestsGoFirstWithinEachEligibleMarket")}</p>
    </Card>
  )
}
