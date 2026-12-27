import { and, eq, gt, sql } from "drizzle-orm"
import { sameMarket, type Service, type Selection } from "../../shared/googleComparisons"
import { searchConsoleScope, storeProperty } from "../../shared/searchConsole"
import { isRecord } from "../../shared/valueGuards"
import { database } from "./db"
import { googleSelections as selections, merchantAccounts as accounts } from "./db/schema"
import { accessFor, authorizeUrl, exchangeCode, listSites, randomToken } from "./google"
import { finishSelection, openSelection, redeemState, redeemTicket, releaseGrant, selectionGuard } from "./googleGrants"
import { merchantClient, merchantScope, checkAccount, listAccounts, readMarket } from "./merchantApi"
import { merchantAccount, merchantRefresh } from "./merchantSync"
import { callbackPath, connectPath, connectProperty, storefrontOrigin } from "./searchConsole"
import type { Env } from "./shopify"

const prefix = "setup-"
const clientFor = (env: Env, service: Service) => (service === "merchant" ? merchantClient(env) : env)
const scopeFor = (service: Service) => (service === "merchant" ? merchantScope : searchConsoleScope)
const callback = (env: Env) => env.GOOGLE_SIGN_IN_ORIGIN + callbackPath
const key = (shop: string, service: Service) => and(eq(selections.shop, shop), eq(selections.service, service))
export async function beginSetup(env: Env, shop: string, service: Service, reuse: boolean) {
  if (!clientFor(env, service)) {
    return null
  }
  const prior = service === "merchant" && reuse ? await merchantAccount(env, shop) : undefined
  if (reuse && !prior?.refreshToken) {
    return null
  }
  const { session, ticket } = await openSelection(env, shop, service, prefix, prior)
  return { session, url: reuse ? null : env.GOOGLE_SIGN_IN_ORIGIN + connectPath + "?ticket=" + ticket }
}
function page(done: boolean) {
  const title = done ? "Return to Structured Data" : "Google sign-in didn’t finish"
  const message = done
    ? "Confirm your selection in Shopify to finish connecting."
    : "Close this window and start again in Shopify."
  return new Response(
    `<!doctype html><html lang="en"><meta charset="utf-8"><title>${title}</title><main style="font:16px system-ui;margin:10% auto;max-width:32rem"><h1>${title}</h1><p>${message}</p></main>${done ? "<script>window.close()</script>" : ""}</html>`,
    {
      status: done ? 200 : 400,
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
        "referrer-policy": "no-referrer"
      }
    }
  )
}
export async function setupRedirect(env: Env, url: URL) {
  const ticket = url.searchParams.get("ticket") ?? ""
  const pending = await redeemTicket(env, ticket, prefix)
  const client = pending && clientFor(env, pending.service)
  if (!client || !pending?.state || !pending.verifier) {
    return page(false)
  }
  return Response.redirect(
    await authorizeUrl(client, callback(env), pending.state, pending.verifier, scopeFor(pending.service)),
    302
  )
}
export async function setupCallback(env: Env, url: URL) {
  const db = database(env)
  const state = url.searchParams.get("state") ?? ""
  const pending = await redeemState(env, state)
  if (!pending?.verifier) {
    return page(false)
  }
  const client = clientFor(env, pending.service)
  const code = url.searchParams.get("code")
  const tokens =
    client && code
      ? await exchangeCode(client, code, callback(env), pending.verifier, pending.service).catch(() => null)
      : null
  const refreshToken =
    tokens?.subjectHash && tokens.scopes.includes(scopeFor(pending.service)) ? tokens.refreshToken : null
  const failure = !code || tokens ? "denied" : "failed"
  const changed = await db
    .update(selections)
    .set({
      refreshToken,
      subjectHash: refreshToken ? tokens?.subjectHash : null,
      verifier: null,
      status: refreshToken ? "ready" : failure
    })
    .where(and(eq(selections.session, pending.session), gt(selections.expires, Date.now())))
    .returning({ session: selections.session })
  if (tokens && (!refreshToken || !changed.length)) {
    await releaseGrant(env, pending.service, tokens)
  }
  return page(!!refreshToken && !!changed.length)
}
export function isSetup(url: URL, field: "ticket" | "state") {
  return url.searchParams.get(field)?.startsWith(prefix) === true
}

export async function chooseGoogle(
  env: Env,
  shop: string,
  service: Service,
  body: Record<string, unknown>,
  save: boolean
): Promise<Selection | "connected" | null> {
  const client = clientFor(env, service)
  if (!client || typeof body.session !== "string") {
    return null
  }
  const db = database(env)
  const available = and(key(shop, service), eq(selections.session, body.session), gt(selections.expires, Date.now()))
  const pending = await db.select().from(selections).where(available).get()
  if (!pending) {
    return null
  }
  if (pending.status !== "ready") {
    return { status: pending.status }
  }
  if (!pending.refreshToken) {
    return null
  }
  const scope = await storefrontOrigin(env, shop)
  if (!scope) {
    return null
  }
  const token = await accessFor(client, pending.refreshToken)
  const { refreshToken, subjectHash, session } = pending
  if (service === "search") {
    const property = storeProperty(scope, await listSites(token))
    if (!save) {
      return { status: "ready", service, scope, property }
    }
    if (!property || body.property !== property || body.scope !== scope) {
      return null
    }
    const connected = await connectProperty(
      env,
      shop,
      { scope, siteUrl: property, refreshToken, subjectHash },
      token,
      session
    )
    return connected ? "connected" : null
  }
  // A saved grant can change this store's market. Discovering other accounts requires fresh consent.
  const current = await merchantAccount(env, shop)
  const marketOnly = pending.session.startsWith("market-")
  if (marketOnly && (current?.refreshToken !== pending.refreshToken || current.scope !== scope)) {
    return null
  }
  if (!save) {
    if (marketOnly && current) {
      return { status: "ready", service, accounts: [await checkAccount(token, scope, current.account)] }
    }
    const cursor = typeof body.cursor === "string" && body.cursor.length <= 4096 ? body.cursor : undefined
    return { status: "ready", service, ...(await listAccounts(token, scope, cursor)) }
  }
  const selection = body.selection
  if (!isRecord(selection) || typeof selection.account !== "string" || !/^\d{1,24}$/.test(selection.account)) {
    return null
  }
  const market = readMarket(selection.market)
  if (!market || (marketOnly && selection.account !== current?.account)) {
    return null
  }
  const account = await checkAccount(token, scope, selection.account)
  if (!account.matches) {
    return null
  }
  const now = Date.now()
  const valid = selectionGuard(session, now)
  if (current?.scope === scope && current.account === account.id && sameMarket(current.market, market)) {
    // Reauthorizing the same feed replaces the grant and in-flight work, never the last complete snapshot.
    const sameConnection = and(eq(accounts.shop, shop), eq(accounts.generation, current.generation), valid)
    const [updated, consumed] = await db.batch([
      db
        .update(accounts)
        .set(
          marketOnly
            ? { name: account.name }
            : { name: account.name, refreshToken, subjectHash, ...merchantRefresh(now) }
        )
        .where(and(sameConnection, marketOnly ? eq(accounts.refreshToken, refreshToken) : undefined))
        .returning({ shop: accounts.shop }),
      finishSelection(env, session, now)
    ])
    if (!updated.length || !consumed.length) {
      if (consumed.length) {
        await releaseGrant(env, service, pending)
      }
      return null
    }
    if (!marketOnly) {
      await releaseGrant(env, service, current)
    }
    return "connected"
  }
  const unchanged = sql`exists (select 1 from ${accounts} where ${accounts.shop}=${shop}
    and ${accounts.generation}=${current?.generation ?? null} and ${accounts.refreshToken}=${refreshToken})`
  const [, removed, , consumed] = await db.batch([
    // A market edit can never put back an account that lost access during the homepage check.
    db.delete(selections).where(and(eq(selections.session, session), marketOnly ? sql`not ${unchanged}` : sql`0`)),
    db
      .delete(accounts)
      .where(and(eq(accounts.shop, shop), valid))
      .returning(),
    db.insert(accounts).select(sql`select ${shop}, ${randomToken()}, ${refreshToken}, ${subjectHash}, ${scope},
      ${account.id}, ${account.name}, ${JSON.stringify(market)}, null, null, ${randomToken()}, null, null, ${now}, 0, null
      where ${valid}`),
    finishSelection(env, session, now)
  ])
  if (!consumed.length) {
    return null
  }
  await releaseGrant(env, service, removed[0])
  return "connected"
}
