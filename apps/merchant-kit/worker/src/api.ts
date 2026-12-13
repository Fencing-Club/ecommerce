// The embedded admin's calls to the Worker, under /api. Each carries the admin's ID token, which names the shop, so a
// shop only ever reaches its own data. See docs/embedded-admin.md.
import { parseRestockSettings } from "../../shared/restockSettings"
import { isResultPeriod } from "../../shared/rewardsResults"
import { isIsoDate } from "../../shared/vacation"
import { checkEmail, emailData, previewSource } from "./emails"
import { parseStockChanges, readGiftStock, setGiftStock } from "./giftStock"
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
import { rewardResults } from "./rewardResults"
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
import { connectShop, type Env, requestShop, shopAdmin } from "./shopify"
import { checkStorefront } from "./storefront"
import { structuredDataRoute } from "./structuredDataIssues"
import {
  defaultTemplates,
  type EmailTemplate,
  inboxSnippet,
  isTemplateKind,
  printedValues,
  renderTemplate,
  saveTemplate,
  shopTemplate,
  TemplateChangedError,
  TemplateError
} from "./templates"
import { vacationEmailPage } from "./vacation"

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

async function templateRoute(request: Request, env: Env, shop: string, kind: string, action: string | undefined) {
  if (!isTemplateKind(kind)) {
    return problem("unknown-template", 404)
  }
  if (!action && request.method === "GET") {
    return json({ ...(await shopTemplate(env, shop, kind)), default: defaultTemplates[kind] })
  }
  if (action === "recent" && request.method === "GET") {
    return json({ recent: await emailData[kind].recent(env, shop) })
  }
  const input = await body(request)
  const template = templateInput(input)
  if (!template) {
    return problem("invalid-template", 400)
  }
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
      source: id,
      printed: await printedValues(kind, source.values, context.currency),
      snippet: inboxSnippet(rendered.html)
    })
  }
  if (action === "test" && request.method === "POST") {
    if (!(await env.SIGNUP_LIMIT.limit({ key: `test:${shop}` })).success) {
      return problem("too-many", 429)
    }
    await checkEmail(env, shop, kind, template)
    const [{ context, source }, sender] = await Promise.all([
      previewSource(env, shop, kind, input.source),
      shopSender(env, shop)
    ])
    const rendered = await renderTemplate(template, source.values, context.currency)
    const email = {
      from: fromHeader(env, sender, context.shopName),
      to: context.ownerEmail,
      subject: `[Test] ${rendered.subject}`,
      html: rendered.html
    }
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
    return json({ settings: await shopRestockSettings(env, shop), ...(await restockSummary(env, shop)) })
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

/** Rewards custom gifts' stock: the counts the Rewards page shows, and the counts staff set when they save. */
async function stockRoute(request: Request, env: Env, shop: string) {
  if (request.method === "GET") {
    return json({ stock: Object.fromEntries(await readGiftStock(env, shop)) })
  }
  if (request.method === "PUT") {
    const changes = parseStockChanges((await body(request)).stock)
    if (!changes) {
      return problem("invalid-stock", 400)
    }
    await setGiftStock(env, shop, changes)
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
  const { shop } = caller
  // Any page keeps the shop connected, so back-in-stock alerts and events have a token to act with.
  await connectShop(env, shop, caller.idToken).catch((error: unknown) =>
    console.error(`Connecting ${shop} failed`, error)
  )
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
    if (area === "storefront-check" && request.method === "POST") {
      return json(await checkStorefront(env, shop))
    }
    if (area === "structured-data") {
      return await structuredDataRoute(request, env, shop, url, rest)
    }
    if (area === "rewards" && rest[0] === "results" && request.method === "GET") {
      const days = Number(url.searchParams.get("days") ?? 30)
      return isResultPeriod(days)
        ? json(await rewardResults(env, shop, days, await shopAdmin(env, shop)))
        : problem("invalid-period", 400)
    }
    if (area === "rewards" && rest[0] === "stock") {
      return await stockRoute(request, env, shop)
    }
    if (area === "vacation" && rest[0] === "emails" && request.method === "GET") {
      const startsOn = url.searchParams.get("startsOn")
      const page = Number(url.searchParams.get("page") ?? 1)
      return isIsoDate(startsOn) && Number.isSafeInteger(page) && page > 0
        ? json(await vacationEmailPage(env, shop, startsOn, page))
        : problem("invalid-page", 400)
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
