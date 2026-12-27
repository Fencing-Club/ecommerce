import { marketStock, roundLimit, type RestockSettings } from "../../shared/restockSettings"
import type { rounds } from "./db/schema"
import type { VariantInfo } from "./restockCatalog"

export type Round = typeof rounds.$inferSelect
export type Approval = { market: string; stock: number | null; recipients: number[]; override: boolean }
export const roundCapacity = 1000
export const staleClaimMs = 15 * 60_000
const groupSize = 50

export function roundMarkets(settings: RestockSettings, approval?: Approval) {
  if (approval) {
    return [approval.market]
  }
  const markets = Object.keys(settings.markets ?? {})
  return markets.length ? markets : [""]
}

/** A password-protected store can sell a published product even without an online store URL. */
export function roundConditions(variant: VariantInfo, settings: RestockSettings, market: string) {
  const location = settings.markets?.[market]
  const mapped = Object.keys(settings.markets ?? {}).length > 0
  const stock = marketStock(
    variant.inventoryItem.tracked ? variant.sellableOnlineQuantity : null,
    variant.inventoryItem.inventoryLevels?.nodes ?? [],
    location
  )
  const minimum = settings.minimums?.[variant.id] ?? settings.minimumStock
  const eligible =
    settings.enabled &&
    variant.product.status === "ACTIVE" &&
    !!variant.product.publishedAt &&
    (market ? !!location && stock !== null : !mapped && (!variant.inventoryItem.tracked || stock !== null))
  const rule = JSON.stringify([
    minimum,
    settings.alertsPerUnit,
    settings.hoursBetweenRounds,
    market ? location : mapped,
    !!settings.review
  ])
  return { stock, minimum, eligible, rule, settings }
}

type Conditions = ReturnType<typeof roundConditions>

export function canStart({ stock, minimum, eligible, settings }: Conditions, approval?: Approval) {
  return (
    eligible &&
    (approval ? approval.stock === stock : !settings.review) &&
    (stock === null ? !!approval?.override : stock >= minimum)
  )
}

/** Approval covers an exact prefix of the oldest waiting requests. Never substitute another shopper. */
export function approvedRecipients(
  rows: readonly { id: number }[],
  { stock, minimum, settings }: Conditions,
  approval?: Approval
) {
  const count = approval?.override
    ? approval.recipients.length
    : roundLimit(stock, minimum, settings.alertsPerUnit, rows.length)
  const ids = rows.slice(0, count).map((row) => row.id)
  if (approval && (ids.length !== approval.recipients.length || ids.some((id, i) => id !== approval.recipients[i]))) {
    return []
  }
  return ids
}

/** The adapter applies these conditions atomically against the previous round during acquisition. */
export function restartPolicy(settings: RestockSettings, now: number) {
  return {
    cutoff: now - settings.hoursBetweenRounds * 3600000,
    immediateAfterCompletionOrSellout: settings.alertsPerUnit === null && !settings.review
  }
}

export function pendingGroup(round: Round) {
  return round.approved.slice(round.submitted, round.submitted + groupSize)
}

export function canContinue(round: Round, { eligible, stock, minimum, rule, settings }: Conditions) {
  if (!eligible || rule !== round.rule) {
    return false
  }
  if (stock === round.stock) {
    return true
  }
  if (stock === null || round.stock === null) {
    return false
  }
  // The new limit includes every recipient already submitted in this round.
  return (
    stock > round.stock ||
    roundLimit(stock, minimum, settings.alertsPerUnit, round.approved.length) >= round.approved.length
  )
}

/** Only a definitive refusal permits splitting the original batch into individual attempts. */
export function failedSubmission(reason: "refused" | "retryable" | "unknown", size: number) {
  if (reason === "refused") {
    return size > 1 ? "split" : "failed"
  }
  return reason === "retryable" ? "waiting" : "uncertain"
}

type GroupOutcome =
  | { kind: "settled"; sent: number; failed: number; stock: number | null }
  | { kind: "reconciled"; sent: number }

/** A recovery may close a round, but cannot authorize another group. */
export function groupProgress(round: Round, outcome: GroupOutcome, now: number) {
  const submitted = round.submitted + outcome.sent
  const groups =
    outcome.kind === "settled" || outcome.sent ? [...round.groups, { at: now, count: outcome.sent }] : round.groups
  let status: Round["status"] = "paused"
  if (submitted === round.approved.length) {
    status = "done"
  } else if (outcome.kind === "settled" && !outcome.failed) {
    status = "ready"
  }
  return {
    submitted,
    groups,
    updated: new Date(now),
    status,
    stock: outcome.kind === "settled" ? outcome.stock : round.stock
  }
}
