const icons = {
  next: "chevron-right",
  down: "arrow-down",
  search: "search",
  sort: "sort",
  select: "select",
  image: "image",
  stock: "package-fulfilled",
  wait: "clock",
  filter: "filter",
  file: "data-table",
  exception: "product",
  market: "globe",
  date: "calendar",
  empty: "circle-dashed",
  event: "circle",
  success: "check-circle",
  warning: "alert-triangle",
  info: "info",
  error: "alert-circle",
  issue: "alert-circle",
  paid: "receipt-paid",
  sent: "email",
  timer: "clock",
  held: "page-clock"
} as const

export type IconName = keyof typeof icons

const tones: Partial<Record<IconName, "success" | "warning" | "critical" | "info">> = {
  success: "success",
  paid: "success",
  warning: "warning",
  issue: "warning",
  timer: "warning",
  held: "warning",
  error: "critical",
  info: "info",
  sent: "info"
}

/** The control or adjacent text supplies the accessible name. */
export function Icon({ name }: { name: IconName }) {
  return (
    <span className="restock-icon" data-icon={name} aria-hidden="true">
      <s-icon type={icons[name]} tone={tones[name] ?? "neutral"} />
    </span>
  )
}
