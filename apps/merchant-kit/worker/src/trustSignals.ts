import {
  BindingError,
  ListTooLargeError,
  replaceSignals,
  StaleListError,
  validSubmission
} from "../../shared/trustSignalWrite"
import { adminQuery, type Env } from "./shopify"
import { exchangeStaffToken } from "./staffSession"

/** Use only the current staff member's online permissions. Never cache or log this token. */
export async function trustSignalsRoute(request: Request, env: Env, caller: { shop: string; idToken: string }) {
  const error = (status: number, code: string) => Response.json({ error: code }, { status })
  if (request.method !== "PUT") {
    return error(405, "method")
  }
  if (Number(request.headers.get("content-length")) > 2_000_000) {
    return error(413, "too-large")
  }
  const raw = await request.text()
  if (new TextEncoder().encode(raw).byteLength > 2_000_000) {
    return error(413, "too-large")
  }
  const data: unknown = await new Response(raw).json().catch(() => null)
  if (
    !data ||
    typeof data !== "object" ||
    !("digest" in data) ||
    !("list" in data) ||
    !(data.digest === null || (typeof data.digest === "string" && data.digest.length > 0 && data.digest.length <= 256))
  ) {
    return error(400, "invalid")
  }
  const signals = validSubmission(data.list)
  if (!signals) {
    return error(400, "invalid")
  }
  try {
    const session = await exchangeStaffToken(env, caller)
    if (session.status === "denied") {
      return error(403, "denied")
    }
    if (session.status !== "ok") {
      return error(502, "token")
    }
    const digest = await replaceSignals(adminQuery(caller.shop, session.token), signals, data.digest)
    return Response.json({ digest })
  } catch (cause) {
    if (cause instanceof BindingError) {
      return error(400, "binding")
    }
    if (cause instanceof ListTooLargeError) {
      return error(413, "too-large")
    }
    if (cause instanceof StaleListError) {
      return error(409, "stale")
    }
    if (cause instanceof Error && /access[_ ]denied|permission|answered 40[13]/i.test(cause.message)) {
      return error(403, "denied")
    }
    console.error("Trust signals save failed", { shop: caller.shop })
    return error(502, "save")
  }
}
