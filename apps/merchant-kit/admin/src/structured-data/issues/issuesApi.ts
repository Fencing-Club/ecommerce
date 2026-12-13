// What the Issues page asks of the app's Worker, which runs the checks, keeps their results and connects Search
// Console, and of Shopify: the store's email for alerts and the staff member's name for ignores. See
// docs/structured-data-issues-page.md.
import { type AdminQuery, request } from "../../../../shared/adminApi"
import {
  type AlertSettings,
  type ChartRange,
  type CheckState,
  type FindingCode,
  type IssuesProblem,
  type IssuesSummary,
  type IssuesView,
  isIssuesProblem
} from "../../../../shared/issuesApi"
import type { RuleId } from "../../../../shared/markupRules"
import type { AdminApi } from "../../adminApi"

type Api = Pick<AdminApi, "idToken">

/** A request the Worker refused, with the reason it gave when it gave one. */
export class IssuesRequestError extends Error {
  constructor(
    readonly status: number,
    readonly problem: IssuesProblem | undefined
  ) {
    super(`The structured data checks answered ${status}`)
  }
}

async function send(api: Api, path: string, init: { method?: string; body?: unknown } = {}) {
  const response = await fetch(`/api/structured-data/${path}`, {
    method: init.method ?? "GET",
    headers: {
      authorization: `Bearer ${await api.idToken()}`,
      ...(init.body === undefined ? {} : { "content-type": "application/json" })
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body)
  })
  if (!response.ok) {
    const answer: unknown = await response.json().catch(() => undefined)
    const error = typeof answer === "object" && answer !== null ? Reflect.get(answer, "error") : undefined
    throw new IssuesRequestError(response.status, isIssuesProblem(error) ? error : undefined)
  }
  return response
}

const call = async <T>(api: Api, path: string, init: { method?: string; body?: unknown } = {}): Promise<T> =>
  (await send(api, path, init)).json()

/** Everything the page shows, with the chart over the chosen range of days. */
export const fetchIssues = (api: Api, range: ChartRange) => call<IssuesView>(api, `issues?range=${range}`)

/** The few numbers the Structured data page shows in its Issues card. */
export const fetchIssuesSummary = (api: Api) => call<IssuesSummary>(api, "summary")

/** Starts a check of the whole store, or of the given pages. */
export const startCheck = (api: Api, pageIds?: readonly number[]) =>
  call<CheckState>(api, "checks", { method: "POST", body: { pageIds: pageIds ?? null } })

/** Ignores an issue on the given pages, or on every page when none are given. */
export const ignoreIssue = (
  api: Api,
  issue: { rule: RuleId; key: string; pageIds: readonly number[] | null; ignoredBy: string }
) => send(api, "ignores", { method: "POST", body: issue })

export const stopIgnoring = (api: Api, id: number) => send(api, `ignores/${id}`, { method: "DELETE" })

export const saveAlertSettings = (api: Api, settings: Partial<AlertSettings>) =>
  send(api, "settings", { method: "PUT", body: settings })

/** Saves the storefront password and starts the first check with it. A wrong one is refused as `wrong-password`. */
export const saveStorePassword = (api: Api, password: string) =>
  call<CheckState>(api, "password", { method: "PUT", body: { password } })

/**
 * Starts connecting Search Console: the address of Google's sign-in, through the Worker, for a new window. It works
 * once, for 10 minutes.
 */
export const connectSearchConsole = (api: Api) => call<{ url: string }>(api, "search-console", { method: "POST" })

/** Disconnects Search Console, at Google too, and forgets what Google said. */
export const disconnectSearchConsole = (api: Api) => send(api, "search-console", { method: "DELETE" })

/** The scripts behind one page's finding, as that page last sent them. */
export const fetchFindingCode = (api: Api, findingId: number) => call<FindingCode>(api, `code?finding=${findingId}`)

type StoreQuery = { shop: { email: string; currencyCode: string } }
type StaffQuery = { currentStaffMember: { name: string } | null }

/** The store's own email, which alerts go to unless staff choose another, and its currency. */
export async function fetchStore(query: AdminQuery) {
  const { shop } = await request<StoreQuery>(query, "query IssuesStore { shop { email currencyCode } }")
  return { email: shop.email, currency: shop.currencyCode }
}

/** The name of the staff member viewing the page, for the Ignored list, or an empty string when Shopify won't say. */
export async function fetchStaffName(query: AdminQuery) {
  try {
    const { currentStaffMember } = await request<StaffQuery>(query, "query IssuesStaff { currentStaffMember { name } }")
    return currentStaffMember?.name ?? ""
  } catch {
    return ""
  }
}
