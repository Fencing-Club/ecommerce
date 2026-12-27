import { isEmail } from "./issuesApi"
import { isObject } from "./valueGuards"

export const fields = ["tag", "customerTag", "country", "location", "service", "sku", "product", "date", "age"] as const
export const operators = ["is", "is not", "contains", "excludes", "before", "after", "at most", "less than"] as const
export type Clause = {
  field: (typeof fields)[number]
  operator: (typeof operators)[number]
  value: string
  scope: "any" | "every"
}
export type Rule = { match: "all" | "any"; conditions: Clause[] }
export const timingOptions = ["immediate", "delay", "daily", "weekly", "monthly"] as const
const policies = ["keep", "highest", "label"] as const
export const metadataOptions = ["all", "oldest", "newest", "none"] as const
export type StaffAlerts = {
  email: string
  failures: boolean
  successes: boolean
  weekly: boolean
  since?: number
  zone?: string
}
export const alertsEnabled = (alerts: StaffAlerts) => alerts.failures || alerts.successes || alerts.weekly
export const validAlertEmail = (alerts: StaffAlerts) =>
  (!alertsEnabled(alerts) && alerts.email === "") || (isEmail(alerts.email) && !/[,;<>]/.test(alerts.email))
function validAlerts(v: unknown): v is StaffAlerts {
  return (
    isObject(v) &&
    typeof v.email === "string" &&
    typeof v.failures === "boolean" &&
    typeof v.successes === "boolean" &&
    typeof v.weekly === "boolean" &&
    validAlertEmail({ email: v.email, failures: v.failures, successes: v.successes, weekly: v.weekly })
  )
}
export type Settings = {
  staff: StaffAlerts
  timing: (typeof timingOptions)[number]
  minutes: number
  hour: number
  day: number
  age: number
  refund: (typeof policies)[number]
  autoCap: number
  handlingFee: number
  sendRefund: boolean
  labelCost: number | null
  tags: string
  mergedTags: string
  note: string
  exclude: string
  rules: Rule[]
  send: boolean
  notify: boolean
  warehouse: boolean
  shipping: boolean
  integrations: boolean
  otherApps: boolean
  copyTags: (typeof metadataOptions)[number]
  copyNotes: (typeof metadataOptions)[number]
  matchPeople: boolean
  matchTags: boolean
  addressComparison: "standard" | "exact"
  ageUnit: "hours" | "days"
  hiddenTags: string
  verificationLocation: string
  verificationReference: string
  prefix: string
}
export const defaults: Settings = {
  staff: { email: "", failures: false, successes: false, weekly: false },
  timing: "immediate",
  minutes: 15,
  hour: 14,
  day: 1,
  age: 0,
  refund: "keep",
  autoCap: 0,
  handlingFee: 0,
  sendRefund: false,
  labelCost: null,
  tags: "",
  mergedTags: "",
  note: "Combined {{ order_numbers }} on {{ merge_date }}",
  exclude: "",
  rules: [],
  send: false,
  notify: false,
  warehouse: false,
  shipping: false,
  integrations: false,
  otherApps: false,
  copyNotes: "none",
  copyTags: "none",
  matchPeople: false,
  matchTags: false,
  addressComparison: "exact",
  ageUnit: "hours",
  hiddenTags: "",
  verificationLocation: "",
  verificationReference: "",
  prefix: ""
}
const listed = <T extends string>(all: readonly T[], v: unknown): v is T => all.some((x) => x === v)
export const isRefundPolicy = (value: unknown) => listed(policies, value)
const num = (v: unknown, max: number, min = 0) =>
  typeof v === "number" && Number.isSafeInteger(v) && v >= min && v <= max
const short = (v: unknown): v is string => typeof v === "string" && v.length <= 500
function validComparison(field: string, operator: string, value: string) {
  if (field === "age") {
    return listed(["at most", "less than"], operator) && num(Number(value), 259200, 1)
  }
  if (field === "date") {
    return listed(["is", "before", "after"], operator) && /^\d{4}-\d\d-\d\d$/.test(value)
  }
  return listed(["is", "is not", "contains", "excludes"], operator)
}
export function validSettings(v: unknown): v is Settings {
  if (
    !isObject(v) ||
    !validAlerts(v.staff) ||
    !listed(timingOptions, v.timing) ||
    !isRefundPolicy(v.refund) ||
    !listed(metadataOptions, v.copyTags) ||
    !listed(metadataOptions, v.copyNotes) ||
    !listed(["standard", "exact"], v.addressComparison) ||
    !listed(["hours", "days"], v.ageUnit)
  ) {
    return false
  }
  return (
    num(v.age, 4320) &&
    num(v.minutes, 720, 1) &&
    num(v.hour, 23) &&
    num(v.day, v.timing === "weekly" ? 7 : 31, 1) &&
    typeof v.sendRefund === "boolean" &&
    [v.autoCap, v.handlingFee].every((n) => num(n, 100000000)) &&
    (v.labelCost === null || num(v.labelCost, 100000)) &&
    [v.tags, v.mergedTags, v.hiddenTags].every((value) => short(value) && !tagProblem(value)) &&
    [v.note, v.prefix, v.exclude].every(short) &&
    [v.verificationLocation, v.verificationReference].every(short) &&
    short(v.prefix) &&
    (!v.matchTags || v.prefix.trim().length > 0) &&
    [v.matchPeople, v.matchTags, v.warehouse, v.shipping, v.integrations, v.otherApps, v.send, v.notify].every(
      (b) => typeof b === "boolean"
    ) &&
    Array.isArray(v.rules) &&
    v.rules.length <= 15 &&
    v.rules.every(
      (r) =>
        isObject(r) &&
        listed(["any", "all"], r.match) &&
        Array.isArray(r.conditions) &&
        r.conditions.length > 0 &&
        r.conditions.length <= 15 &&
        r.conditions.every(
          (c) =>
            isObject(c) &&
            listed(fields, c.field) &&
            listed(operators, c.operator) &&
            listed(["every", "any"], c.scope) &&
            short(c.value) &&
            c.value.trim() &&
            validComparison(c.field, c.operator, c.value)
        )
    )
  )
}
export type Item = {
  variant?: string
  id: string
  title: string
  quantity: number
  sku: string
  product: string
  details: string
  returnable?: number
  grams: number
}
export type Purchase = {
  taxesIncluded?: boolean
  shippingTaxed?: boolean
  pricingKey?: string
  id: string
  name: string
  created: number
  updated: string
  account: string
  recipient: string
  address: string
  destination?: string
  country: string
  location: string
  locationName: string
  service: string
  serviceCode: string
  currency: string
  tags: string[]
  customerTags: string[]
  items: Item[]
  paid: number
  refunded: number
  shipping: number
  subtotal: number
  risks: string[]
  shippedAt: number
  emailKey: string
  note: string
}
export type Shipment = {
  id: string
  created: number
  updated: number
  version: number
  busyUntil?: number
  trackingCheckedAt?: number
  fieldHashes?: Record<string, Record<string, string>>
  alert?: string
  refundReview?: string
  refundDelivery?: "sent" | "failed"
  label?: {
    currency: string
    charges: number[]
    waitingSince?: number
    retryAt?: number
    quote?: { cost: number; source: "timeline" | "report"; labels: string[]; tracking: string[]; unlinked?: boolean }
    status: "waiting" | "approval" | "approved" | "review" | "manual"
  }
  orders: {
    id: string
    name: string
    refund: number
    hold?: string
    pendingTracking?: string
    fulfillmentId?: string
    parcelId?: string
    sent?: string
    refundId?: string
    refundBlocked?: boolean
    refundManaged?: boolean
    decorated?: boolean
    addedTags?: string[]
  }[]
  stage: "reserving" | "packing" | "dispatching" | "shipped" | "undoing" | "undone" | "repair"
  settings: Settings
  mergedTags?: string[]
  fingerprint: string
  events: { at: number; action: string }[]
  shippingOrder?: { id: string; name: string }
  creatingOrder?: boolean
  cancelRequested?: boolean
  delivery: "off" | "pending" | "sent" | "failed"
  automatic: boolean
}
export type ShippingSample = { count: number; average: number }
export const originalTag = "merged"
export const shippingTag = "merged-order"
// Keep retries inside the mail provider's 24-hour deduplication window.
export const retryMergeEmail = (job: Shipment, now: number) =>
  job.delivery === "failed" && job.stage === "packing" && !job.alert && now < job.created + 23 * 60 * 60 * 1000
export const shippingRefund = (row: Shipment["orders"][number]) => (row.refundManaged ? 0 : row.refund)
export type MergeDelivery = {
  at: number
  kind: "Customer" | "Staff" | "Test"
  shipment?: string
  status: "Submitted" | "Delivered" | "Failed" | "Unconfirmed" | "Check recipient" | "Check sender"
}
export type Workspace = {
  senderVerified?: boolean
  locations?: { id: string; name: string }[]
  shippingSample?: ShippingSample | null
  settings: Settings
  revision: number
  active: number
  dismissed: string[]
  shipments: Shipment[]
  orders: Purchase[]
  partial: boolean
  zone: string
  currency: string
  missing: string[]
  reviewed: boolean
  reviewUrl: string | null
  owner: boolean
  canReadReturns: boolean
  now: number
  queue: Record<string, number>
}
export const normalize = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ")
export const groupKey = (orders: Pick<Purchase, "id">[]) =>
  orders
    .map((o) => o.id)
    .sort()
    .join(",")
const matchFields = (o: Purchase) => ({
  customer: o.account,
  recipient: normalize(o.recipient),
  address: normalize(o.address),
  warehouse: o.location,
  "shipping service": [o.service, o.serviceCode],
  currency: o.currency
})
export const compatible = (o: Purchase) => JSON.stringify(matchFields(o))
export const reviewFields = (o: Purchase) => ({
  ...matchFields(o),
  recipient: o.recipient,
  address: o.address,
  items: o.items,
  payment: o.paid,
  "shipping charge": o.shipping,
  subtotal: o.subtotal,
  pricing: o.pricingKey,
  taxes: o.taxesIncluded,
  email: o.emailKey
})
export function differences(current: Purchase, previous: Purchase, matching = false) {
  const fields = (o: Purchase) =>
    matching
      ? matchFields(o)
      : {
          ...reviewFields(o),
          tags: o.tags,
          "customer tags": o.customerTags,
          note: o.note,
          "eligibility checks": o.risks
        }
  const prior = new Map(Object.entries(fields(previous)))
  return Object.entries(fields(current))
    .filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(prior.get(k)))
    .map(([k]) => k)
}

// Shopify compares tags without regard to case. Preserve the first spelling, including a merchant's existing tag.
export function uniqueTags(values: string[]) {
  const seen = new Set<string>()
  return values
    .map((t) => t.trim())
    .filter((tag) => {
      const key = normalize(tag)
      if (!key || seen.has(key)) {
        return false
      }
      seen.add(key)
      return true
    })
}
export const tagList = (text = "") => uniqueTags(text.split(","))
export function tagProblem(text: string) {
  for (const tag of tagList(text)) {
    const key = normalize(tag)
    if (key === originalTag) {
      return "The merged tag belongs to original orders. Remove it to save."
    }
    if (key === shippingTag) {
      return "The merged-order tag belongs to the merged order. Remove it to save."
    }
    if (["mk-combined-original", "mk-shipping"].includes(key) || /^om-[\da-f-]{36}$/.test(key)) {
      return "Order Merge reserves this tag for tracking shipments. Remove it to save."
    }
    if (Array.from(tag).length > 55) {
      return "Use 55 characters or fewer per tag."
    }
    if (/[\r\n]/.test(tag)) {
      return "Enter one tag per line."
    }
  }
  if (text.length > 500) {
    return "Use 500 characters or fewer in this field."
  }
  return ""
}
export const purchaseTags = (settings: Settings) => [
  originalTag,
  ...tagList(settings.tags).filter((t) => !tagProblem(t))
]
export function tagsForShipping(settings: Settings, orders: Pick<Purchase, "created" | "tags">[]) {
  const byDate = orders.toSorted((a, b) => a.created - b.created)
  const sources = { none: [], all: orders, oldest: byDate.slice(0, 1), newest: byDate.slice(-1) }
  const excluded = new Set(tagList(settings.hiddenTags).map(normalize))
  const copied = sources[settings.copyTags].flatMap((o) => o.tags).filter((t) => !excluded.has(normalize(t)))
  return [shippingTag, ...uniqueTags([...tagList(settings.mergedTags), ...copied]).filter((t) => !tagProblem(t))]
}

const tokens = (v: string) => v.split(",").map(normalize).filter(Boolean)
export function groups(orders: Purchase[], discovery = false) {
  const sets = new Map<string, Purchase[]>()
  for (const o of orders) {
    const key = discovery ? o.account : compatible(o)
    if (!o.account) {
      continue
    }
    const batch = sets.get(key) ?? []
    batch.push(o)
    sets.set(key, batch)
  }
  return Array.from(sets.values())
    .filter((a) => a.length > 1)
    .map((a) => a.sort((a, b) => a.created - b.created || a.id.localeCompare(b.id)))
}
// A failed earlier purchase must never hide a later compatible pair.
export function suggestions(orders: Purchase[], s: Settings, at: number, zone: string, shipments: Shipment[] = []) {
  const exact = groups(orders, true).flatMap((batch) => {
    const possible = groups(batch.filter((o) => canJoin(o, s, at, shipments)))
    if (!possible.length) {
      return [batch]
    }
    const included = new Set(possible.flat().map((o) => o.id))
    const other = batch.filter((o) => !included.has(o.id))
    return other.length ? [...possible, other] : possible
  })
  // Wider discovery can only add excluded candidates. Never split a valid batch or queue a second merge.
  const nearby = new Map<string, Purchase[]>()
  for (const order of orders) {
    const index = (kind: string, value: string) => {
      if (!value) {
        return
      }
      const key = kind + ":" + value
      const set = nearby.get(key) ?? []
      set.push(order)
      nearby.set(key, set)
    }
    if (s.matchPeople) {
      index("name", normalize(order.recipient))
      index("email", order.emailKey)
    }
    if (s.matchTags && s.prefix.trim()) {
      for (const tag of new Set(order.tags.map(normalize))) {
        if (tag.startsWith(normalize(s.prefix))) {
          index("tag", tag)
        }
      }
    }
    const address = normalize(order.address)
    index(
      "address",
      s.addressComparison === "standard"
        ? address
            .replace(/\bstreet\b/g, "st")
            .replace(/\broad\b/g, "rd")
            .replace(/\bavenue\b/g, "ave")
            .replace(/\bdrive\b/g, "dr")
            .replace(/\b(st|rd|ave|dr)\./g, "$1")
        : address
    )
  }
  const seen = new Set(exact.map(groupKey))
  for (const candidates of nearby.values()) {
    if (candidates.length < 2 || candidates.length > 20 || new Set(candidates.map((o) => o.account)).size < 2) {
      continue
    }
    const key = groupKey(candidates)
    if (!seen.has(key)) {
      exact.push(candidates.sort((a, b) => a.created - b.created))
      seen.add(key)
    }
  }
  return exact
}
export function canJoin(o: Purchase, s: Settings, at: number, shipments: Shipment[]) {
  return (
    !o.risks.length &&
    !!o.account &&
    (!s.verificationLocation || s.verificationLocation === o.location) &&
    (!s.age || at - o.created <= s.age * 3600000) &&
    !o.tags.some((t) => tokens(s.exclude).includes(normalize(t))) &&
    !shipments.some((h) => h.stage !== "undone" && h.orders.some((i) => i.id === o.id))
  )
}
/** The first day a preview can start on. Shopify gives an app without read_all_orders the last 60 days of orders. */
export function firstPreviewDay(now: number, zone: string) {
  return new Date(Date.parse(dayAt(now, zone)) - 60 * 86400000).toISOString().slice(0, 10)
}
export function dayAt(at: number, zone: string) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    at
  )
}
function passes(o: Purchase, c: Clause, at: number, zone: string) {
  const v = normalize(c.value)
  if (c.field === "age") {
    return c.operator === "at most" ? at - o.created <= Number(v) * 60000 : at - o.created < Number(v) * 60000
  }
  if (c.field === "date") {
    const day = dayAt(o.created, zone)
    if (c.operator === "before") {
      return day < v
    }
    return c.operator === "after" ? day > v : day === v
  }
  const arr = {
    tag: o.tags,
    customerTag: o.customerTags,
    sku: o.items.map((i) => i.sku),
    product: o.items.map((i) => i.product),
    country: [o.country],
    service: [o.service],
    location: [o.location, o.locationName]
  }[c.field]
  const yes = arr.some((a) =>
    tokens(v).some((t) =>
      ["contains", "excludes"].includes(c.operator) ? normalize(a).includes(t) : normalize(a) === t
    )
  )
  return ["is not", "excludes"].includes(c.operator) ? !yes : yes
}
export function ruleResults(orders: Purchase[], s: Settings, at: number, zone: string) {
  return s.rules.map((group) => {
    const conditions = group.conditions.map((clause) => {
      const matches = orders.map((order) => ({ order, passed: passes(order, clause, at, zone) }))
      const passed = clause.scope === "any" ? matches.some((m) => m.passed) : matches.every((m) => m.passed)
      return { clause, matches, passed }
    })
    return {
      conditions,
      match: group.match,
      passed: group.match === "all" ? conditions.every((c) => c.passed) : conditions.some((c) => c.passed)
    }
  })
}
export function reasons(orders: Purchase[], s: Settings, at: number, zone: string, shipments: Shipment[] = []) {
  const issues = new Set<string>()
  if (orders.length < 2 || orders.length > 20 || new Set(orders.map((o) => o.id)).size !== orders.length) {
    issues.add("Choose 2 to 20 different orders.")
  }
  if (new Set(orders.map(compatible)).size > 1) {
    issues.add("Customer, recipient, address, currency, location and service must match.")
  }
  if (orders.reduce((n, o) => n + o.items.length, 0) > 250) {
    issues.add("Choose up to 250 line items for one shipping order.")
  }
  if (tagsForShipping(s, orders).length > 250) {
    issues.add("The merged order would have more than 250 tags. Copy fewer tags in Settings.")
  }
  const additions = purchaseTags(s)
  for (const order of orders) {
    if (uniqueTags([...order.tags, ...additions]).length > 250) {
      issues.add(order.name + " would have more than 250 tags. Remove tags before merging.")
    }
  }
  if (orders.some((o) => o.taxesIncluded !== orders[0]?.taxesIncluded)) {
    issues.add("Choose orders that use the same tax settings.")
  }
  const exclude = tokens(s.exclude)
  for (const o of orders) {
    if (s.verificationLocation && s.verificationLocation !== o.location) {
      issues.add(o.name + " ships from a different warehouse. Check the verified location in Settings.")
    }
    for (const r of o.risks) {
      issues.add(o.name + " " + r)
    }
    if (s.age && at - o.created > s.age * 3600000) {
      issues.add(o.name + " exceeds the age limit.")
    }
    if (o.tags.some((t) => exclude.includes(normalize(t)))) {
      issues.add(o.name + " has an excluded tag.")
    }
    if (shipments.some((h) => h.stage !== "undone" && h.orders.some((i) => i.id === o.id))) {
      issues.add(o.name + " already belongs to a shipment.")
    }
  }
  for (const [i, r] of ruleResults(orders, s, at, zone).entries()) {
    if (!r.passed) {
      issues.add("Rule group " + (i + 1) + " failed.")
    }
  }
  return Array.from(issues)
}
// A label refund is zero until Shopify supplies a verified price. Never use the savings estimate here.
export function refundPlan(
  orders: readonly Pick<Purchase, "id" | "created" | "shipping">[],
  s: Settings,
  labelCost?: number
) {
  if (s.refund !== "highest" && (s.refund !== "label" || labelCost === undefined)) {
    return orders.map(() => 0)
  }
  const rows = [...orders].sort((a, b) => a.created - b.created || a.id.localeCompare(b.id))
  const highest = Math.max(...rows.map((o) => o.shipping))
  const chosen = rows.find((o) => o.shipping === highest)
  if (!chosen) {
    return []
  }
  // Retain the highest charge first, then use the oldest remaining charges for any additional label cost.
  let keep = s.refund === "label" && labelCost !== undefined ? labelCost + s.handlingFee : highest
  const amounts = new Map<string, number>()
  for (const o of [chosen, ...rows.filter((x) => x !== chosen)]) {
    const retained = Math.min(o.shipping, keep)
    amounts.set(o.id, o.shipping - retained)
    keep -= retained
  }
  return orders.map((o) => amounts.get(o.id) ?? 0)
}
export function scheduleTime(s: Settings, first: number, at: number, zone: string) {
  if (s.timing === "immediate") {
    return at
  }
  if (s.timing === "delay") {
    return first + s.minutes * 60000
  }
  const day = dayAt(at, zone)
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", hourCycle: "h23" }).format(at)
  )
  if (
    hour !== s.hour ||
    (s.timing === "weekly" && (new Date(day).getUTCDay() || 7) !== s.day) ||
    (s.timing === "monthly" && Number(day.slice(-2)) !== s.day)
  ) {
    return null
  }
  return at
}
export const ready = (s: Settings) =>
  Boolean(
    isRefundPolicy(s.refund) &&
    s.verificationLocation &&
    s.verificationReference.trim() &&
    s.shipping &&
    s.warehouse &&
    s.integrations &&
    s.otherApps
  )
export const needsAttention = (j: Shipment) =>
  j.stage !== "undone" &&
  (!!j.alert ||
    j.delivery === "failed" ||
    j.refundDelivery === "failed" ||
    j.stage === "repair" ||
    (["dispatching", "undoing", "reserving"].includes(j.stage) &&
      !j.label?.retryAt &&
      (j.busyUntil ?? 0) <= Date.now() &&
      (j.stage !== "dispatching" || j.orders.some((o) => o.pendingTracking) || j.orders.every((o) => o.sent))))
export const expand = (value: string, names: string[], day: string) =>
  value
    .replaceAll("{{ order_numbers }}", () => new Intl.ListFormat("en-US").format(names))
    .replaceAll(
      "{{ merge_date }}",
      new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(day))
    )
export function formatMoney(cents: number, currency: string) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(cents / 100)
}
