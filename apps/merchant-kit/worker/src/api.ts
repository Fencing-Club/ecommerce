// The embedded admin's calls to the Worker, under /api. Each carries the admin's ID token, which names the shop, so a
// shop only ever reaches its own data. See docs/embedded-admin.md.
import { parseRestockSettings } from "../../shared/restockSettings"
import { allowsApi, appKey } from "./apps"
import { blogRoute } from "./blogWriter/route"
import { getBranding, updateIdentity, replyAddress } from "./emailIdentity"
import { checkEmail, emailData, previewSource } from "./emails"
import { notificationAccess } from "./notificationAccess"
import { sendTracked } from "./orderMerge/delivery"
import { orderMergeRoute } from "./orderMerge/route"
import { delayedFeatures, ResendError, sendBatch } from "./resend"
import { saveRestockSettings, shopRestockSettings } from "./restock"
import { restockActivity, restockAction } from "./restockAdmin"
import { deleteRestockRequest, restockCsv, restockRequestPage, restockSummary } from "./restockRequests"
import { rewardsRoute } from "./rewardsRoute"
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
import { connectShop, type Env, NotConnectedError, requestShop } from "./shopify"
import { structuredDataRoute } from "./structuredDataIssues"
import {
  emailDefaults,
  type EmailTemplate,
  inboxSnippet,
  isTemplateKind,
  printedValues,
  renderTemplate,
  saveTemplate,
  shopTemplate,
  editorTemplate,
  TemplateChangedError,
  TemplateError
} from "./templates"
import { trustSignalsRoute } from "./trustSignals"
import { vacationRoute } from "./vacationAdmin"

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

/** When the shop saved the version an editor started from: a time, or null for the default. Undefined when it's neither. */
function savedAt(value: unknown) {
  if (value === null) {
    return null
  }
  return typeof value === "number" && Number.isSafeInteger(value) ? value : undefined
}

async function templateRoute(
  request: Request,
  env: Env,
  shop: string,
  kind: string,
  action: string | undefined,
  canSend: boolean
) {
  if (!isTemplateKind(kind)) {
    return problem("unknown-template", 404)
  }
  if (!action && request.method === "GET") {
    const defaults = await emailDefaults(env, shop, kind)
    const saved = await shopTemplate(env, shop, kind, defaults.default)
    const content = ({ subject, html }: EmailTemplate) => ({ subject, html })
    return json({
      ...saved,
      template: content(saved.template),
      default: content(defaults.default),
      starters: defaults.starters?.map(content),
      brandStatus: defaults.brandStatus
    })
  }
  if (action === "recent" && request.method === "GET") {
    return json({ recent: await emailData[kind].recent(env, shop) })
  }
  const input = await body(request)
  const draft = templateInput(input)
  if (!draft) {
    return problem("invalid-template", 400)
  }
  const template = await editorTemplate(env, shop, draft)
  if (!action && request.method === "PUT") {
    const base = savedAt(input.updatedAt)
    if (base === undefined) {
      return problem("invalid-template", 400)
    }
    await checkEmail(env, shop, kind, template)
    return json(await saveTemplate(env, shop, kind, template, base))
  }
  if (action === "preview" && request.method === "POST") {
    const [{ id, context, source }, sender] = await Promise.all([
      previewSource(env, shop, kind, input.source),
      shopSender(env, shop)
    ])
    const rendered = await renderTemplate(template, source.values, context.currency)
    return json({
      ...rendered,
      from: fromHeader(env, sender, context.shopName),
      to: source.to,
      testRecipient: canSend ? context.ownerEmail : undefined,
      replyTo: await replyAddress(env, shop, context.replyTo),
      source: id,
      printed: await printedValues(kind, source.values, context.currency),
      snippet: inboxSnippet(rendered.html)
    })
  }
  if (action === "test" && request.method === "POST") {
    if (!(await env.SIGNUP_LIMIT.limit({ key: appKey(env, `test:${shop}`) })).success) {
      return problem("too-many", 429)
    }
    await checkEmail(env, shop, kind, template)
    const [{ context, source }, sender] = await Promise.all([
      previewSource(env, shop, kind, input.source),
      shopSender(env, shop)
    ])
    const rendered = await renderTemplate(template, source.values, context.currency)
    if (!context.ownerEmail || input.testRecipient !== context.ownerEmail) {
      return problem("recipient-changed", 409)
    }
    const email = {
      from: fromHeader(env, sender, context.shopName),
      to: context.ownerEmail,
      replyTo: await replyAddress(env, shop, context.replyTo),
      subject: `[Test] ${rendered.subject}`,
      html: rendered.html
    }
    if (kind === "order-merge") {
      await sendTracked(env, shop, "Test", email, crypto.randomUUID())
    } else {
      await sendBatch(env, shop, "test", [email], crypto.randomUUID())
    }
    return json({ to: context.ownerEmail })
  }
  return new Response(null, { status: 404 })
}

async function senderRoute(request: Request, env: Env, shop: string, action: string | undefined) {
  const expected = request.headers.get("x-sender-id") ?? undefined
  if (action === "readiness" && request.method === "GET") {
    return json({ defaultSender: env.DEFAULT_SENDER, delayed: await delayedFeatures(env, shop) })
  }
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
    await removeSendingDomain(env, shop, expected)
    return new Response(null, { status: 204 })
  }
  if (action === "verify" && request.method === "POST") {
    return json(await verifySendingDomain(env, shop, expected))
  }
  return new Response(null, { status: 404 })
}

async function restockRoute(request: Request, env: Env, shop: string, url: URL, rest: string[], locations: boolean) {
  const [section, id] = rest
  if (!section && request.method === "GET") {
    return json({
      settings: await shopRestockSettings(env, shop),
      ...(await restockSummary(env, shop, url.searchParams))
    })
  }
  if (section === "settings" && request.method === "PUT") {
    const settings = parseRestockSettings(await body(request))
    if (!settings) {
      return problem("invalid-settings", 400)
    }
    if (Object.keys(settings.markets ?? {}).length && !locations) {
      return problem("denied", 403)
    }
    await saveRestockSettings(env, shop, settings)
    return json(settings)
  }
  if (section === "activity" && request.method === "GET") {
    return json(await restockActivity(env, shop))
  }
  if (section && request.method === "POST") {
    return restockAction(env, shop, section, await body(request))
  }
  if (section === "requests.csv" && request.method === "GET") {
    return new Response(restockCsv(env, shop), {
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
        view: url.searchParams.get("view") ?? undefined,
        variants: url.searchParams.getAll("variant"),
        status: url.searchParams.get("status") ?? undefined,
        email: url.searchParams.get("email") ?? undefined,
        variantId: url.searchParams.get("variantId") ?? undefined,
        country: url.searchParams.get("country") ?? undefined,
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
  const caller = await requestShop(request, env)
  if (!caller) {
    return new Response(null, { status: 401 })
  }
  if (!allowsApi(env, path)) {
    return new Response(null, { status: 403 })
  }
  if (path === "/trust-signals") {
    return trustSignalsRoute(request, env, caller)
  }
  const { shop } = caller
  // Any page keeps the shop connected, so back-in-stock alerts and events have a token to act with.
  try {
    await connectShop(env, shop, caller.idToken, Date.now(), false)
  } catch {
    return new Response(null, { status: 503 })
  }
  const url = new URL(request.url)
  const [area, ...rest] = path.split("/").filter(Boolean)
  try {
    if (area === "order-merge" && !rest.length) {
      return await orderMergeRoute(request, env, caller)
    }
    if (area === "restock") {
      const access = await notificationAccess(env, caller)
      const sensitive = request.method !== "GET" || rest[0] === "requests.csv"
      if (!access?.products || !access.inventory || !access.orders || (sensitive && !access.manage)) {
        return problem("denied", 403)
      }
      return await restockRoute(request, env, shop, url, rest, access.locations)
    }
    if (area === "blog-writer" && !rest.length) {
      return await blogRoute(request, env, caller)
    }
    if (area === "templates" && rest[0]) {
      const access = await notificationAccess(env, caller)
      const manage = request.method === "PUT" || rest[1] === "test"
      if (
        !access?.orders ||
        (rest[0] === "back-in-stock" && (!access.products || !access.inventory)) ||
        (manage && !access.manage)
      ) {
        return problem("denied", 403)
      }
      return await templateRoute(request, env, shop, rest[0], rest[1], access.manage)
    }
    if (area === "sender") {
      const access = await notificationAccess(env, caller)
      if (!access?.owner) {
        return problem("denied", 403)
      }
      if (rest[0] === "branding") {
        if (request.method === "GET") {
          return json(await getBranding(env, shop))
        }
        if (request.method === "POST" && rest.length === 1) {
          return json(await getBranding(env, shop, true))
        }
        if (request.method === "PUT") {
          return await updateIdentity(env, shop, await body(request))
        }
      }
      return await senderRoute(request, env, shop, rest[0])
    }
    if (area === "storefront-check" && request.method === "POST") {
      return await structuredDataRoute(request, env, caller, url, ["storefront-check"])
    }
    if (area === "structured-data") {
      return await structuredDataRoute(request, env, caller, url, rest)
    }
    if (area === "rewards" && rest.length === 1) {
      return await rewardsRoute(request, env, caller, rest[0])
    }
    if (area === "vacation" && rest.length === 1) {
      return await vacationRoute(request, env, caller, rest[0])
    }
  } catch (error) {
    if (error instanceof SenderError) {
      return problem(
        error.problem,
        error.problem === "invalid-domain" || error.problem === "invalid-address" ? 400 : 409
      )
    }
    if (error instanceof TemplateError) {
      return json(error, 422)
    }
    if (error instanceof TemplateChangedError) {
      return json({ error: "changed", updatedAt: error.updatedAt }, 409)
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
