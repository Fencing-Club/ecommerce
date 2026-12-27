import { and, eq } from "drizzle-orm"
import { numericId } from "../../shared/adminApi"
import { placementFor, productTemplate, signupTheme, type SignupProof } from "../../shared/restockForm"
import { database } from "./db"
import { restockChecks, restockRequests, restockSettings } from "./db/schema"
import { deliverySecret } from "./resend"
import { validateSignup, variantGid, RequestError } from "./restock"
import { fetchVariants } from "./restockCatalog"
import { sendingDomainStatus } from "./sender"
import { type Env, shopAdmin, signHex, isSignedHex } from "./shopify"

/** This check reads the live template, a real inventory item and the current sending domain without emailing anyone. */
export async function runRestockChecks(env: Env, shop: string, id?: string | null, proof?: SignupProof) {
  const db = database(env)
  const admin = await shopAdmin(env, shop)
  if (!admin) {
    throw new Error("Shop is disconnected")
  }
  const [setup, sender, previous, secret] = await Promise.all([
    signupTheme(admin, env.app?.handle),
    sendingDomainStatus(env, shop),
    db.select().from(restockChecks).where(eq(restockChecks.shop, shop)).get(),
    deliverySecret(env)
  ])
  const variantId = id ?? setup?.sample
  const variant = variantId ? (await fetchVariants(env, shop, [variantId])).variants[0] : undefined
  const template = variant ? productTemplate(variant.product.templateSuffix) : setup?.template
  const placement = placementFor(setup, template)
  const installed = !!(variant?.product.status === "ACTIVE" && variant.product.publishedAt && placement?.installed)
  if (
    proof &&
    (!installed ||
      proof.themeId !== setup?.id ||
      proof.updatedAt !== setup.updatedAt ||
      template !== proof.template ||
      variant?.id !== proof.variantId)
  ) {
    throw new RequestError("unknown-variant")
  }
  const result = {
    proof,
    at: Date.now(),
    form: installed,
    inventory:
      !!variant?.inventoryItem.tracked && !!variant.inventoryItem.id && Number.isFinite(variant.sellableOnlineQuantity),
    sender: !!sender?.sender.verified,
    sharedSender: !sender?.sender.verified && !!env.DEFAULT_SENDER,
    tracking: !!secret
  }
  const history = [result, ...(previous?.history ?? [])].slice(0, 10)
  await db
    .insert(restockChecks)
    .values({ shop, history })
    .onConflictDoUpdate({ target: restockChecks.shop, set: { history } })
  const expires = Date.now() + 10 * 60_000
  let token: string | undefined
  if (
    !proof &&
    installed &&
    variant &&
    setup &&
    variant.inventoryPolicy === "DENY" &&
    variant.inventoryItem.tracked &&
    Number.isFinite(variant.sellableOnlineQuantity) &&
    variant.sellableOnlineQuantity <= 0
  ) {
    const payload = btoa(JSON.stringify([expires, setup.id, setup.updatedAt, template]))
    token = payload + "." + (await signHex(env.SHOPIFY_CLIENT_SECRET, probeMessage(shop, variant.id, payload)))
  }
  return { ...result, variantId, token }
}

const probeMessage = (shop: string, id: string, payload: string) => JSON.stringify(["restock-test", shop, id, payload])

/** A short-lived link from authenticated admin. Only the test result is stored, never a shopper or a sendable row. */
export async function testSignup(env: Env, shop: string, body: Record<string, unknown>, prefix: string | null) {
  const { test, stage, country, product_id: productId, variant_id: variantId } = body
  if (
    typeof test !== "string" ||
    !/^[a-zA-Z0-9+/=]{1,1024}\.[\da-f]{64}$/.test(test) ||
    !prefix ||
    !/^\/(apps|a|tools|community)\/[\w-]+$/.test(prefix) ||
    (stage !== "visible" && stage !== "submitted") ||
    typeof country !== "string" ||
    !/^[A-Z]{2}$/.test(country) ||
    !productId ||
    !variantId ||
    body.email !== "signup-test@example.invalid"
  ) {
    throw new RequestError("unknown-variant")
  }
  const [payload, signature] = test.split(".")
  const id = variantGid(variantId)
  if (!id || !(await isSignedHex(env.SHOPIFY_CLIENT_SECRET, probeMessage(shop, id, payload), signature))) {
    throw new RequestError("unknown-variant")
  }
  const [expires, themeId, updatedAt, template] = JSON.parse(atob(payload))
  if (expires < Date.now() || numericId(themeId) !== String(body.theme_id)) {
    throw new RequestError("unknown-variant")
  }
  const { variant } = await validateSignup(env, shop, { email: body.email, productId, variantId, country })
  const proof: SignupProof = {
    themeId,
    updatedAt,
    variantId: variant.id,
    template,
    country,
    path: prefix,
    stage
  }
  await runRestockChecks(env, shop, variant.id, proof)
  return { ok: true, stage }
}

/** Check stores using this feature. Unconfigured shops with waiting customers still use the automatic defaults. */
export async function checkRestockShop(env: Env, shop: string, now: number) {
  const db = database(env)
  const settings = await db
    .select({ enabled: restockSettings.enabled })
    .from(restockSettings)
    .where(eq(restockSettings.shop, shop))
    .get()
  if (settings && !settings.enabled) {
    return
  }
  if (
    !settings &&
    !(await db
      .select({ id: restockRequests.id })
      .from(restockRequests)
      .where(and(eq(restockRequests.shop, shop), eq(restockRequests.status, "waiting")))
      .limit(1)
      .get())
  ) {
    return
  }
  const last = await db.select().from(restockChecks).where(eq(restockChecks.shop, shop)).get()
  const check = last?.history[0]
  if (
    check &&
    now - check.at < (check.form && check.inventory && (check.sender || check.sharedSender) ? 86400000 : 3600000)
  ) {
    return
  }
  await runRestockChecks(env, shop)
}
