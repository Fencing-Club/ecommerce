import { request, type AdminQuery } from "../../../shared/adminApi"
import { dayAt } from "../../../shared/orderMerge"
import type { EmailKindData } from "../emails"
import { requireShopAdmin } from "../shopify"
export async function details(admin: AdminQuery) {
  const { shop } = await request<{
    shop: {
      name: string
      email: string
      contactEmail?: string
      currencyCode: string
      primaryDomain: { url: string }
      ianaTimezone: string
    }
  }>(admin, "query MergeIdentity {shop{name email contactEmail currencyCode primaryDomain{url} ianaTimezone}}")
  return {
    context: {
      currency: shop.currencyCode,
      shopName: shop.name,
      ownerEmail: shop.email,
      replyTo: shop.contactEmail?.trim() || undefined
    },
    brand: { name: shop.name, url: shop.primaryDomain.url },
    zone: shop.ianaTimezone
  }
}
export const mergeEmail: EmailKindData = {
  async samples(env, shop) {
    const { context, brand, zone } = await details(await requireShopAdmin(env, shop))
    const sample = (orders: string[]) => ({
      to: "customer@example.com",
      values: {
        shop: brand,
        order_numbers: orders.join(", "),
        order_count: orders.length,
        merge_date: dayAt(Date.now(), zone),
        order_url: brand.url + "/account" + orders[0],
        orders: orders.map((name) => ({ name, url: brand.url + "/account" + name }))
      }
    })
    return { context, samples: { sample: sample(["#1041", "#1048"]), three: sample(["#1041", "#1048", "#1054"]) } }
  },
  recent: async () => [],
  source: async () => null
}
