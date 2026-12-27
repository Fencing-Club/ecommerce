import { and, countDistinct, eq, inArray, isNull, lte, min, or, sql } from "drizzle-orm"
import { request } from "../../shared/adminApi"
import { localDate } from "../../shared/issueReport"
import { type ReportFrequency } from "../../shared/issuesApi"
import { isRuleId, markupRules } from "../../shared/markupRules"
import { database } from "./db"
import {
  type structuredDataChecks,
  structuredDataFindings as findings,
  structuredDataIgnores as ignores,
  structuredDataPages as pages,
  structuredDataSettings as settings
} from "./db/schema"
import { isRefused, ResendError, sendBatch } from "./resend"
import { fromHeader, shopSender } from "./sender"
import { currentShopEvent, type Env, shopAdmin, signHex } from "./shopify"
import { issueDigest } from "./structuredDataDigest"

type AlertMessage = Parameters<Env["CHECKS"]["send"]>[0]
type Check = Pick<
  typeof structuredDataChecks.$inferSelect,
  "id" | "shop" | "status" | "trigger" | "startedAt" | "finishedAt"
>
const retryWindow = 2 * 60 * 60 * 1000
const includedRules = Object.keys(markupRules)
  .filter(isRuleId)
  .filter((rule) => markupRules[rule].severity !== "info")

/** A timeout, gateway failure or key conflict can occur after the provider accepted a batch. */
class UncertainDelivery extends Error {
  constructor(readonly status: number | null) {
    super("Missing delivery confirmation")
  }
}

/** Retry delivery independently of the crawl. Neither the queue nor logs carry provider text or addresses. */
export async function deliverCheckAlert(
  env: Env,
  check: Check,
  now: number,
  queued?: AlertMessage,
  redelivered = false
) {
  if (
    check.trigger !== "scheduled" ||
    check.status !== "finished" ||
    !check.finishedAt ||
    now - check.finishedAt.getTime() >= retryWindow
  ) {
    return
  }
  const scope = { ...queued?.alertScope }
  const attempt = queued?.alertRetry ?? 0
  const prepared = Boolean(scope.preferences && scope.recipient)
  const resume = queued?.resumeAlert === true
  const recover = prepared && (redelivered || queued?.resumeAlert === "if-claimed")
  if (resume && !prepared) {
    return
  }
  try {
    await sendIssueSummary(env, check.shop, check.finishedAt, {
      startedAt: check.startedAt.getTime(),
      scope,
      resume,
      recover,
      prepare: prepared ? undefined : { shop: check.shop, checkId: check.id, alertRetry: attempt }
    })
  } catch (error) {
    const status = error instanceof ResendError || error instanceof UncertainDelivery ? error.status : null
    const transient =
      !isRefused(error) && (error instanceof UncertainDelivery || status === null || status === 403 || status === 429)
    const retry = transient && attempt < 2
    console.warn("Structured data alert failed", { checkId: check.id, attempt, status, retry })
    if (retry) {
      const message: AlertMessage = {
        shop: check.shop,
        checkId: check.id,
        alertRetry: attempt === 0 ? 1 : 2,
        alertScope: scope
      }
      if (resume || error instanceof UncertainDelivery) {
        message.resumeAlert = true
      } else if (recover) {
        message.resumeAlert = "if-claimed"
      }
      try {
        await env.CHECKS.send(message, { delaySeconds: attempt === 0 ? 60 : 300 })
      } catch {
        console.error("Structured data alert retry unavailable", { checkId: check.id })
        if (prepared) {
          // Native queue retries preserve this delivery's original scope even when the producer is unavailable.
          throw new Error("Report retry could not be queued")
        }
      }
    }
  }
}

/** One snapshot, one row per rule. Keep page lists, source details and check history out of the Worker. */
async function openCounts(env: Env, shop: string, finishedAt: Date) {
  const db = database(env)
  const eligible = db.$with("open_findings").as(
    db
      .select({ rule: findings.rule, pageId: findings.pageId, findingId: findings.id })
      .from(pages)
      .innerJoin(findings, eq(findings.pageId, pages.id))
      .leftJoin(
        ignores,
        and(
          eq(ignores.shop, pages.shop),
          eq(ignores.rule, findings.rule),
          eq(ignores.sourceKey, findings.sourceKey),
          or(isNull(ignores.pageId), eq(ignores.pageId, pages.id))
        )
      )
      .where(
        and(
          eq(pages.shop, shop),
          isNull(pages.removedAt),
          isNull(findings.closedAt),
          lte(findings.openedAt, finishedAt),
          isNull(ignores.id),
          inArray(findings.rule, includedRules)
        )
      )
  )
  return db
    .with(eligible)
    .select({
      rule: eligible.rule,
      pages: countDistinct(eligible.pageId),
      findingId: min(eligible.findingId),
      total: sql<number>`(select count(distinct ${eligible.pageId}) from ${eligible})`
    })
    .from(eligible)
    .groupBy(eligible.rule)
    .all()
}

/** Add calendar days in the store's zone. A month that lacks the previous day ends the interval on its last day. */
export function nextReportDate(previous: Date, timeZone: string, frequency: ReportFrequency) {
  const [year = 0, month = 1, day = 1] = localDate(previous.getTime(), timeZone).split("-").map(Number)
  const next =
    frequency === "monthly"
      ? Date.UTC(year, month, Math.min(day, new Date(Date.UTC(year, month + 1, 0)).getUTCDate()))
      : Date.UTC(year, month - 1, day + (frequency === "weekly" ? 7 : 1))
  return new Date(next).toISOString().slice(0, 10)
}

async function sendIssueSummary(
  env: Env,
  shop: string,
  finishedAt: Date,
  {
    startedAt,
    scope,
    resume,
    recover,
    prepare
  }: {
    startedAt: number
    scope: NonNullable<AlertMessage["alertScope"]>
    resume: boolean
    recover: boolean
    prepare?: AlertMessage
  }
) {
  const db = database(env)
  const stamp = finishedAt.getTime()
  const deliverySettings = async () => {
    const row = await db
      .select({
        alerts: settings.alerts,
        frequency: settings.alertFrequency,
        alertEmail: settings.alertEmail,
        lastAlertAt: settings.lastAlertAt,
        timeZone: settings.timeZone
      })
      .from(settings)
      .where(eq(settings.shop, shop))
      .get()
    if (!row?.alerts) {
      return null
    }
    if (resume || (recover && row.lastAlertAt?.getTime() === stamp)) {
      return row.lastAlertAt?.getTime() === stamp ? row : null
    }
    return row.lastAlertAt &&
      localDate(stamp, row.timeZone) < nextReportDate(row.lastAlertAt, row.timeZone, row.frequency)
      ? null
      : row
  }
  const initial = await deliverySettings()
  if (!initial) {
    return
  }
  // Pin retries to this shop and schedule without putting addresses or reversible identifiers on the queue.
  const fingerprint = (values: (string | null)[]) =>
    signHex(env.SHOPIFY_CLIENT_SECRET, JSON.stringify(["structured-data-report", shop, stamp, ...values]))
  const preferences = await fingerprint([initial.frequency, initial.timeZone, initial.alertEmail])
  if (scope.preferences && scope.preferences !== preferences) {
    return
  }
  scope.preferences = preferences
  const counts = await openCounts(env, shop, finishedAt)
  if (!counts.length) {
    return
  }
  const admin = await shopAdmin(env, shop)
  const sender = await shopSender(env, shop)
  if (!admin || (!sender?.verified && !env.DEFAULT_SENDER)) {
    return
  }
  const { shop: details } = await request<{ shop: { name: string; email: string } }>(
    admin,
    "query CheckAlert { shop { name email } }"
  )
  // A staff member may have changed the destination or opted out during the Shopify requests.
  const stored = await deliverySettings()
  if (
    !stored ||
    stored.frequency !== initial.frequency ||
    stored.timeZone !== initial.timeZone ||
    stored.alertEmail !== initial.alertEmail ||
    !(await currentShopEvent(env, shop, startedAt))
  ) {
    return
  }
  const to = stored.alertEmail ?? details.email
  const recipient = await fingerprint([to])
  if (scope.recipient && scope.recipient !== recipient) {
    return
  }
  scope.recipient = recipient
  if (prepare) {
    // The delivery stays unacknowledged through reservation and submission. A killed consumer
    // can resume with the same destination and provider key, without restarting the crawl.
    await env.CHECKS.send({ ...prepare, alertScope: scope })
    return
  }
  const digest = issueDigest(
    counts,
    details.name,
    `https://${shop}/admin/apps/${env.SHOPIFY_CLIENT_ID}/structured-data/issues`,
    finishedAt.toLocaleDateString("en-US", {
      timeZone: stored.timeZone,
      month: "short",
      day: "numeric",
      year: "numeric"
    }),
    stored.frequency
  )
  if (!digest) {
    return
  }
  const previous = stored.lastAlertAt
  const email = {
    from: fromHeader(env, sender, details.name),

    to,
    ...digest
  }
  // Claim this interval before calling the provider. Two completed checks cannot both win.
  const claim = await db
    .update(settings)
    .set({ lastAlertAt: finishedAt })
    .where(
      and(
        eq(settings.shop, shop),
        eq(settings.alerts, true),
        eq(settings.alertFrequency, stored.frequency),
        eq(settings.timeZone, stored.timeZone),
        previous ? eq(settings.lastAlertAt, previous) : isNull(settings.lastAlertAt),
        stored.alertEmail === null ? isNull(settings.alertEmail) : eq(settings.alertEmail, stored.alertEmail)
      )
    )
    .returning({ shop: settings.shop })
    .get()
  if (!claim) {
    return
  }
  try {
    await sendBatch(env, shop, "issues", [email], `structured-data-summary:${shop}:${stamp}`)
  } catch (error) {
    // Only a definite refusal may release a new claim. Preserve earlier attempts on every resumption.
    if (!(error instanceof ResendError) || error.status === 408 || error.status === 409 || error.status >= 500) {
      throw new UncertainDelivery(error instanceof ResendError ? error.status : null)
    }
    if (previous?.getTime() !== stamp) {
      await db
        .update(settings)
        .set({ lastAlertAt: previous })
        .where(and(eq(settings.shop, shop), eq(settings.lastAlertAt, finishedAt)))
    }
    throw error
  }
}
