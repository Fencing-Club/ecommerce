// Calls from the admin pages to the app's own server, the Worker that serves them, which knows the shop from the
// admin's ID token. See docs/embedded-admin.md.
import type { AdminApi } from "./adminApi"

/** The Worker refused or failed. `code` is its word for why, such as `no-domain`, and `answer` the rest it said. */
export class WorkerError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | undefined,
    readonly answer: unknown
  ) {
    super(code ?? `The app's server answered ${status}`)
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null

/** Calls the Worker's API at `path`, such as `/api/sender`, and throws a WorkerError unless it answers OK. */
export async function callWorker(api: Pick<AdminApi, "idToken">, path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers)
  headers.set("authorization", `Bearer ${await api.idToken()}`)
  if (init.body !== undefined) {
    headers.set("content-type", "application/json")
  }
  const response = await fetch(path, { ...init, headers })
  if (response.ok) {
    return response
  }
  const answer: unknown = await response.json().catch(() => null)
  throw new WorkerError(
    response.status,
    isRecord(answer) && typeof answer.error === "string" ? answer.error : undefined,
    answer
  )
}

/** Calls the Worker's API and gives its JSON answer. */
export async function workerJson<Answer>(api: Pick<AdminApi, "idToken">, path: string, init?: RequestInit) {
  const answer: Answer = await (await callWorker(api, path, init)).json()
  return answer
}

/** A request that sends `body` as JSON. */
export const sendJson = (method: "POST" | "PUT", body: unknown, signal?: AbortSignal): RequestInit => ({
  method,
  body: JSON.stringify(body),
  signal
})
