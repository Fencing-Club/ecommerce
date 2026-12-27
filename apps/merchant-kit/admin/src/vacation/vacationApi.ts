import { type AdminQuery, assertNoUserErrors, request } from "../../../shared/adminApi"
import { addDays, type Vacation, type VacationEmailPage, vacationPhase } from "../../../shared/vacation"
import { nativeKeys, type VacationState } from "../../../shared/vacationState"
import type { AdminApi } from "../adminApi"
import { liveThemeFiles } from "../themeFiles"
import { workerJson } from "../workerApi"
import { type ThemePart, type ThemeSetup, themeSetup } from "./vacationSetup"

export type VacationSettings = VacationState & { theme: ThemeSetup | null; ordersWhileAway: number | null }

/** A failed, inaccessible or mixed-revision read is unknown, never a missing block. */
export async function fetchTheme(query: AdminQuery) {
  try {
    return themeSetup(
      await liveThemeFiles(query, [
        "config/settings_data.json",
        "layout/theme.liquid",
        "sections/*.json",
        "templates/*.json"
      ])
    )
  } catch {
    return null
  }
}

const ordersCountQuery = `#graphql
  query OrdersWhileAway($query: String!) {
    ordersCount(query: $query, limit: null) {
      count
    }
  }
`

/** Orders placed from the first day away through the last, in the store's time zone. */
export async function fetchOrdersWhileAway(query: AdminQuery, vacation: Vacation, timeZone: string) {
  const search = orderSearch(vacation, timeZone)
  try {
    const data = await request<{ ordersCount: { count: number } }>(query, ordersCountQuery, { query: search })
    return data.ordersCount.count
  } catch {
    return null
  }
}

/** Locate the first instant of a shop day, including short, long or skipped days. */
function boundary(day: string, timeZone: string) {
  const formatter = new Intl.DateTimeFormat("sv-SE", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" })
  const utc = Date.parse(day + "T00:00:00Z")
  let lo = utc - 86400000,
    hi = utc + 86400000
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2)
    if (formatter.format(mid) < day) {
      lo = mid
    } else {
      hi = mid
    }
  }
  return new Date(hi).toISOString()
}

export function orderSearch(vacation: Vacation, timeZone: string) {
  return `created_at:>='${boundary(vacation.startsOn, timeZone)}' created_at:<'${boundary(addDays(vacation.endsOn, 1), timeZone)}'`
}

type UserErrors = { userErrors: { message: string }[] }

const setMetafieldsMutation = `#graphql
  mutation SetVacation($metafields: [MetafieldsSetInput!]!) {
    metafieldsSet(metafields: $metafields) {
      userErrors {
        message
      }
    }
  }
`

async function setMetafields(query: AdminQuery, metafields: object[]) {
  const saved = await request<{ metafieldsSet: UserErrors }>(query, setMetafieldsMutation, { metafields })
  assertNoUserErrors(saved.metafieldsSet.userErrors)
}

/** Only mark the reviewed live theme and placement. Do not overwrite a concurrent declaration. */
export async function saveThemeDraws(query: AdminQuery, settings: VacationSettings, part: ThemePart, draws: boolean) {
  const theme = settings.theme
  if (!theme) {
    throw new Error("Live theme unknown")
  }
  await liveThemeFiles(query, ["config/settings_data.json"], theme)
  await setMetafields(query, [
    {
      ownerId: settings.shopId,
      namespace: "$app",
      key: nativeKeys[part],
      type: "single_line_text_field",
      value: draws ? theme.id : "app",
      compareDigest: settings.native[part]?.compareDigest ?? null
    }
  ])
}

/**
 * The first day of the vacation whose emails the page lists: one under way or over that kept taking orders, as only
 * those send the email. Null when there's none to list.
 */
export function emailedVacation(vacation: Vacation | null, today: string) {
  if (!vacation || vacation.orders !== "keep") {
    return null
  }
  const phase = vacationPhase(vacation, today)
  return phase === "away" || phase === "over" ? vacation.startsOn : null
}

/**
 * How many emails a vacation sent, for the page's count: null when the server couldn't say, or when the vacation never
 * had the email on and sent none.
 */
export const emailsSent = (vacation: Vacation, emails: VacationEmailPage | "failed" | undefined) =>
  emails && emails !== "failed" && (vacation.email || emails.total > 0) ? emails.total : null

/** A page of the emails a vacation sent, newest first, or "failed" when the app's server couldn't say. */
export async function fetchVacationEmails(
  api: Pick<AdminApi, "idToken">,
  startsOn: string,
  page: number
): Promise<VacationEmailPage | "failed"> {
  const search = new URLSearchParams({ startsOn, page: String(page) })
  try {
    return await workerJson<VacationEmailPage>(api, `/api/vacation/emails?${search}`)
  } catch {
    return "failed"
  }
}
