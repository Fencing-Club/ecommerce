import type { ComponentChildren } from "preact"
import type { RewardDates } from "../../../shared/rewards"
import type { Format } from "./format"

type Schedule = "scheduled" | "ended" | null

/** A reward's badge: Scheduled before its dates, Ended after them. */
export function ScheduleBadge({ schedule, format: { t } }: { schedule: Schedule; format: Format }) {
  if (!schedule) {
    return null
  }
  return <s-badge tone={schedule === "scheduled" ? "info" : "neutral"}>{t(`rewards.dates.${schedule}`)}</s-badge>
}

/** A section's heading, with its schedule badge and an action at the end of the row. */
export function SectionHeader({
  heading,
  schedule,
  action,
  format
}: {
  heading: string
  schedule: Schedule
  action?: ComponentChildren
  format: Format
}) {
  return (
    <s-grid gridTemplateColumns="1fr auto" gap="base" alignItems="center">
      <s-stack direction="inline" gap="small-200" alignItems="center">
        <s-heading>{heading}</s-heading>
        <ScheduleBadge schedule={schedule} format={format} />
      </s-stack>
      {action}
    </s-grid>
  )
}

/** When a scheduled reward starts, or when an ended one ended. */
export function ScheduleNote({ schedule, dates, format }: { schedule: Schedule; dates: RewardDates; format: Format }) {
  if (schedule === "scheduled" && dates.startsAt) {
    return (
      <s-text color="subdued">{format.t("rewards.dates.startsOn", { date: format.dateTime(dates.startsAt) })}</s-text>
    )
  }
  if (schedule === "ended" && dates.endsAt) {
    return <s-text color="subdued">{format.t("rewards.dates.endedOn", { date: format.dateTime(dates.endsAt) })}</s-text>
  }
  return null
}

/** A gift's photo, or an image placeholder when it has none. */
export function GiftThumbnail({ src }: { src: string | null }) {
  return src ? (
    <s-thumbnail src={src} alt="" size="small" />
  ) : (
    <s-box background="subdued" borderRadius="base" padding="small-200">
      <s-icon type="image" tone="neutral" />
    </s-box>
  )
}

/** A discount the page links to, named by its code or title. */
type LinkedDiscount = { id: string; name: string; href: string }

/** How many discounts a sentence names before it says how many more. */
const namedDiscounts = 3

/**
 * Discounts as one sentence of links, such as "WELCOME10, SPRING15, or 2 more", joined with "or" or "and". Past three,
 * the last part counts the rest and links to Discounts.
 */
export function DiscountList({
  discounts,
  join,
  format
}: {
  discounts: readonly LinkedDiscount[]
  join: "disjunction" | "conjunction"
  format: Format
}) {
  const more = discounts.length - namedDiscounts
  const shown = more > 0 ? discounts.slice(0, namedDiscounts) : discounts
  const links = [
    ...shown.map((discount) => ({ href: discount.href, text: discount.name })),
    ...(more > 0
      ? [{ href: "shopify://admin/discounts", text: format.t("rewards.banners.blocking.more", { count: more }) }]
      : [])
  ]
  // The list's words in the user's language, with each item's place kept so its link can go there.
  const parts = format.listParts(
    links.map((_, place) => String(place)),
    { type: join }
  )
  return (
    <>
      {parts.map((part, key) => {
        const link = part.type === "element" ? links[Number(part.value)] : undefined
        return link ? (
          <s-link key={key} href={link.href}>
            {link.text}
          </s-link>
        ) : (
          <span key={key}>{part.value}</span>
        )
      })}
    </>
  )
}

/** The key a dismissed discount banner is kept under, so it stays dismissed until its list changes. */
const dismissedKey = (banner: string) => `merchant-kit:rewards:${banner}`

/** Whether a discount banner was dismissed for exactly these discounts. */
export function isDismissed(banner: string, discounts: readonly LinkedDiscount[]) {
  try {
    return localStorage.getItem(dismissedKey(banner)) === discounts.map(({ id }) => id).join(",")
  } catch {
    return false
  }
}

/** Keeps a discount banner dismissed until its list of discounts changes. */
export function dismiss(banner: string, discounts: readonly LinkedDiscount[]) {
  try {
    localStorage.setItem(dismissedKey(banner), discounts.map(({ id }) => id).join(","))
  } catch {
    // Without storage the banner comes back on the next visit.
  }
}
