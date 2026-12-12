// The embedded admin's calls to the Worker, under /api. Each carries the admin's ID token, which names the shop, so a
// shop only ever reaches its own data. See docs/embedded-admin.md.
import { parseRestockSettings } from "../../shared/restockSettings"
import { previews } from "./emails"
import { ResendError, sendBatch } from "./resend"
import {
  deleteRestockRequest,
  NotConnectedError,
  restockCsv,
  restockRequestPage,
  restockSummary,
  saveRestockSettings,
  sendRestockAlerts,
  shopRestockSettings,
  variantGid
} from "./restock"
import {
  addSendingDomain,
  fromHeader,
  removeSendingDomain,
  saveSenderIdentity,
  SenderError,
  sendingDomainStatus,
  shopSender,
  verifySendingDomain
} from "./sender"
import { type Env, requestShop } from "./shopify"
import {
  defaultTemplates,
  type EmailTemplate,
  isTemplateKind,
  renderTemplate,
  resetTemplate,
  saveTemplate,
  shopTemplate,
  TemplateError,
  type TemplateKind
} from "./templates"

const json = (body: unknown, status = 200) => Response.json(body, { status })

const problem = (error: string, status: number) => json({ error }, status)

async function body(request: Request): Promise<Record<string, unknown>> {
  const parsed: unknown = await request.json().catch(() => null)
  return typeof parsed === "object" && parsed !== null ? Object.fromEntries(Object.entries(parsed)) : {}
}

/** A template from a request's body, or null when it lacks a subject or body. */
function templateInput(input: Record<string, unknown>): EmailTemplate | null {
  return typeof input.subject === "string" && typeof input.html === "string"
    ? { subject: input.subject, html: input.html }
    : null
}

/** An email rendered with its preview values, and the shop's name and owner's address for a test send. */
async function renderPreview(
  env: Env,
  shop: string,
  kind: TemplateKind,
  template: EmailTemplate,
  input: Record<string, unknown>
) {
  const context = await previews[kind](env, shop, input)
  return { context, rendered: await renderTemplate(template, context.values, context.currency) }
}

async function templateRoute(request: Request, env: Env, shop: string, kind: string, action: string | undefined) {
  if (!isTemplateKind(kind)) {
    return problem("unknown-template", 404)
  }
  if (!action && request.method === "GET") {
    const sender = await shopSender(env, shop)
    return json({
      ...(await shopTemplate(env, shop, kind)),
      default: defaultTemplates[kind],
      canSend: sender?.verified ?? false
    })
  }
  if (!action && request.method === "DELETE") {
    await resetTemplate(env, shop, kind)
    return new Response(null, { status: 204 })
  }
  const input = await body(request)
  const template = templateInput(input)
  if (!template) {
    return problem("invalid-template", 400)
  }
  if (!action && request.method === "PUT") {
    await saveTemplate(env, shop, kind, template)
    return new Response(null, { status: 204 })
  }
  if (action === "preview" && request.method === "POST") {
    const [{ context, rendered }, sender] = await Promise.all([
      renderPreview(env, shop, kind, template, input),
      shopSender(env, shop)
    ])
    return json({ ...rendered, from: sender ? fromHeader(sender, context.shopName) : null })
  }
  if (action === "test" && request.method === "POST") {
    const sender = await shopSender(env, shop)
    if (!sender?.verified) {
      return problem(sender ? "unverified" : "no-domain", 409)
    }
    if (!(await env.SIGNUP_LIMIT.limit({ key: `test:${shop}` })).success) {
      return problem("too-many", 429)
    }
    const { context, rendered } = await renderPreview(env, shop, kind, template, input)
    const email = { from: fromHeader(sender, context.shopName), to: context.ownerEmail, ...rendered }
    await sendBatch(env, [email], crypto.randomUUID())
    return json({ to: context.ownerEmail })
  }
  return new Response(null, { status: 404 })
}

async function senderRoute(request: Request, env: Env, shop: string, action: string | undefined) {
  if (!action && request.method === "GET") {
    return json(await sendingDomainStatus(env, shop))
  }
  if (!action && request.method === "POST") {
    return json(await addSendingDomain(env, shop, (await body(request)).domain))
  }
  if (!action && request.method === "PUT") {
    return json(await saveSenderIdentity(env, shop, await body(request)))
  }
  if (!action && request.method === "DELETE") {
    await removeSendingDomain(env, shop)
    return new Response(null, { status: 204 })
  }
  if (action === "verify" && request.method === "POST") {
    return json(await verifySendingDomain(env, shop))
  }
  return new Response(null, { status: 404 })
}

async function restockRoute(request: Request, env: Env, shop: string, url: URL, rest: string[]) {
  const [section, id] = rest
  if (!section && request.method === "GET") {
    const sender = await shopSender(env, shop)
    return json({
      settings: await shopRestockSettings(env, shop),
      sender: sender && { domain: sender.domain, verified: sender.verified },
      ...(await restockSummary(env, shop))
    })
  }
  if (section === "settings" && request.method === "PUT") {
    const settings = parseRestockSettings(await body(request))
    if (!settings) {
      return problem("invalid-settings", 400)
    }
    await saveRestockSettings(env, shop, settings)
    return json(settings)
  }
  if (section === "send" && request.method === "POST") {
    const variantId = variantGid((await body(request)).variantId)
    if (!variantId) {
      return problem("unknown-variant", 400)
    }
    return json(await sendRestockAlerts(env, shop, { variantIds: [variantId], manual: true }))
  }
  if (section === "requests.csv" && request.method === "GET") {
    return new Response(await restockCsv(env, shop), {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="back-in-stock-${shop.replace(".myshopify.com", "")}.csv"`
      }
    })
  }
  if (section === "requests" && !id && request.method === "GET") {
    const before = Number(url.searchParams.get("before"))
    return json(
      await restockRequestPage(env, shop, {
        status: url.searchParams.get("status") ?? undefined,
        email: url.searchParams.get("email") ?? undefined,
        before: Number.isSafeInteger(before) && before > 0 ? before : undefined
      })
    )
  }
  if (section === "requests" && id && request.method === "DELETE") {
    const requestId = Number(id)
    if (!Number.isSafeInteger(requestId)) {
      return new Response(null, { status: 404 })
    }
    await deleteRestockRequest(env, shop, requestId)
    return new Response(null, { status: 204 })
  }
  return new Response(null, { status: 404 })
}

/** Answers the embedded admin. `path` is the part after /api, such as `/restock/settings`. */
export async function handleApi(request: Request, env: Env, path: string) {
  const shop = await requestShop(request, env)
  if (!shop) {
    return new Response(null, { status: 401 })
  }
  const url = new URL(request.url)
  const [area, ...rest] = path.split("/").filter(Boolean)
  try {
    if (area === "restock") {
      return await restockRoute(request, env, shop, url, rest)
    }
    if (area === "templates" && rest[0]) {
      return await templateRoute(request, env, shop, rest[0], rest[1])
    }
    if (area === "sender") {
      return await senderRoute(request, env, shop, rest[0])
    }
  } catch (error) {
    if (error instanceof SenderError) {
      return problem(
        error.problem,
        error.problem === "invalid-domain" || error.problem === "invalid-address" ? 400 : 409
      )
    }
    if (error instanceof TemplateError) {
      return json(error, 400)
    }
    if (error instanceof NotConnectedError) {
      return problem("not-connected", 409)
    }
    if (error instanceof ResendError) {
      console.error(`Resend refused a request for ${shop}`, error)
      return json({ error: "resend", message: error.message }, 502)
    }
    throw error
  }
  return new Response(null, { status: 404 })
}
