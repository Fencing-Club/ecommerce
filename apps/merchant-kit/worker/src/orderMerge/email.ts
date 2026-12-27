import type { AdminQuery } from "../../../shared/adminApi"
import { dayAt, type Shipment } from "../../../shared/orderMerge"
import { replyAddress } from "../emailIdentity"
import { checkEmail } from "../emails"
import { shopSender, fromHeader } from "../sender"
import type { Env } from "../shopify"
import { refundReceipt, shopTemplate, renderTemplate } from "../templates"
import { sendTracked, recordAttempt } from "./delivery"
import { details } from "./samples"
import type { Source } from "./shopifyOrders"
export function sendMerge(env: Env, shop: string, admin: AdminQuery, job: Shipment, orders: Source[]) {
  return customerEmail(env, shop, admin, job, orders, "merge")
}

export function sendRefundReceipt(env: Env, shop: string, admin: AdminQuery, job: Shipment, orders: Source[]) {
  return customerEmail(env, shop, admin, job, orders, "refund")
}

async function customerEmail(
  env: Env,
  shop: string,
  admin: AdminQuery,
  job: Shipment,
  orders: Source[],
  kind: "merge" | "refund"
) {
  const first = orders[0]
  if (
    !first?.email ||
    orders.some(
      (o) =>
        o.test || o.email !== first.email || !o.statusPageUrl?.startsWith("https://") || !URL.canParse(o.statusPageUrl)
    )
  ) {
    await recordAttempt(env, shop, "Customer", "Check recipient", job.id)
    throw new Error("recipient")
  }
  const sender = await shopSender(env, shop)
  if (!sender?.verified) {
    await recordAttempt(env, shop, "Customer", "Check sender", job.id)
    throw new Error("sender")
  }
  const { context, brand, zone } = await details(admin)
  const template =
    kind === "refund" ? await refundReceipt(env, shop) : (await shopTemplate(env, shop, "order-merge")).template
  if (kind === "merge") {
    await checkEmail(env, shop, "order-merge", template)
  }
  const refunds = job.orders
    .filter((o) => o.refundId && !o.refundManaged && o.refund > 0)
    .map((o) => ({ name: o.name, amount: o.refund }))
  if (kind === "refund" && (!refunds.length || orders.some((o) => o.presentmentCurrencyCode !== context.currency))) {
    throw new Error("refund")
  }
  const values = {
    shop: brand,
    ...(kind === "refund"
      ? { refunds, total: refunds.reduce((sum, r) => sum + r.amount, 0), currency: context.currency }
      : {}),
    order_numbers: orders.map((o) => o.name).join(", "),
    order_count: orders.length,
    merge_date: dayAt(job.created, zone),
    order_url: first.statusPageUrl,
    orders: orders.map(({ name, statusPageUrl }) => ({ name, url: statusPageUrl }))
  }
  const rendered = await renderTemplate(template, values, context.currency)
  await sendTracked(
    env,
    shop,
    "Customer",
    {
      from: fromHeader(env, sender, brand.name),
      to: first.email,
      replyTo: await replyAddress(env, shop, context.replyTo),
      subject: rendered.subject,
      html: rendered.html
    },
    kind + "-" + job.id,
    job.id
  )
}
