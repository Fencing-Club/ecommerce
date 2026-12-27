import type { Shipment } from "../../../shared/orderMerge"

type Alert =
  | { type: "ready" | "attention"; job: Pick<Shipment, "orders" | "shippingOrder" | "stage"> }
  | { type: "weekly"; ready: number; attention: number }

const labels = {
  ready: ["A merged order is ready", "Merge complete", "Orders combined", "successful merges"],
  attention: ["A merge needs attention", "Needs attention", "Check this shipment", "merges that need attention"],
  weekly: ["Your weekly Order Merge summary", "Weekly summary", "Last week’s merges", "weekly summaries"]
} as const

// Staff alerts link only to the authenticated admin. Keep customer details out of the inbox.
export function staffEmail(shop: string, clientId: string, origin: string, now: number, alert: Alert) {
  const [defaultSubject, badge, headline, reason] = labels[alert.type]
  const app = "https://" + shop + "/admin/apps/" + encodeURIComponent(clientId) + "/order-merge"
  const orderUrl = (id?: string) => {
    const numeric = id?.match(/^gid:\/\/shopify\/Order\/(\d+)$/)?.[1]
    return numeric ? "https://" + shop + "/admin/orders/" + numeric : undefined
  }
  const orderLink = ({ id, name }: { id: string; name: string }) => {
    const url = orderUrl(id)
    const label = /^#?\d{1,20}$/.test(name) ? name : "View order"
    return url ? `<a class="link" style="color:#4c27a7;font-weight:700" href="${url}">${label}</a>` : ""
  }
  const job = alert.type === "weekly" ? undefined : alert.job
  const shipping = job?.shippingOrder
  const shipped = job?.stage === "shipped"
  const subject = shipped && alert.type === "ready" ? "A merged order was fulfilled" : defaultSubject
  const target = alert.type === "ready" && shipping ? orderUrl(shipping.id) : undefined
  const links = job?.orders.map(orderLink).filter(Boolean).join(", ")
  const destination = shipping && orderLink(shipping)
  const originals = links || job?.orders.length + " orders"
  const detail =
    alert.type === "weekly"
      ? `Ready or shipped (${alert.ready})<br>Needs attention (${alert.attention})`
      : `<table role="presentation" width="100%" style="font:inherit;color:inherit"><tr><td style="font-size:13px;padding:0 8px 4px 0">Original orders</td>${destination ? '<td align="right" style="font-size:13px;padding-bottom:4px">Shipping order</td>' : ""}</tr><tr><td style="padding-right:8px">${originals}</td>${destination ? '<td align="right">' + destination + "</td>" : ""}</tr></table>`
  const text = {
    weekly: "Here’s how the merges with alerts enabled finished last week.",
    attention: "Check the shipment and any holds on the original orders before packing.",
    ready: shipped
      ? "Shopify marked the shipping order fulfilled. Check the original orders for tracking updates."
      : "Pack the original orders together. Use the shipping order to buy one label and fulfill the shipment."
  }[alert.type]
  const fallback = alert.type === "attention" ? "Review shipment in Order Merge" : "Open Order Merge"
  const action = target ? "Open shipping order" : fallback
  return {
    subject,
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark"><title>${subject}</title>
<style>@media(prefers-color-scheme:dark){body,.canvas{background:#15141e!important}.card{background:#242333!important;color:#f4f3fc!important}.muted{color:#c3c1d4!important}.link{color:#c3acff!important}.info{background:#34304a!important}.edge{border-color:#423f55!important}.action{background:#b49cff!important;color:#1c1247!important}}
@media(max-width:520px){.inner{padding:20px!important}.name{display:block!important;float:none!important;margin-top:8px!important}}</style></head>
<body style="margin:0;background:#f1f0f6;font:16px/1.5 Arial,sans-serif"><div class="canvas" style="padding:24px 12px">
<div class="card edge" style="max-width:560px;margin:0 auto;background:white;color:#262145;overflow-wrap:anywhere;border:1px solid #e2dfed;border-radius:16px;overflow:hidden">
<div class="inner edge" style="padding:20px 32px;border-bottom:1px solid #e2dfed">
<strong class="link" style="color:#4c27a7;font-size:18px"><img alt="" src="${origin}/order-merge.png" width="32" height="32" style="vertical-align:middle;margin-right:8px;border-radius:7px">Order Merge</strong>
<span class="name muted" style="float:right;font-size:13px;line-height:32px;color:#626078">${shop}</span></div>
<div class="inner" style="padding:32px">
<strong style="display:inline-block;font-size:13px;padding:5px 10px;border-radius:8px;${alert.type === "attention" ? "background:#fff0cf;color:#77420a" : "background:#e2f6ef;color:#056349"}">${badge}</strong>
<h1 style="margin:14px 0 10px;font-size:27px;line-height:1.2">${headline}</h1>
<p class="muted" style="color:#57536c;margin:0 0 20px">${text}</p>
<div class="info" style="background:#f3f0fd;padding:16px;border-radius:12px;margin:0 0 24px">${detail}</div>
<a class="action" style="display:block;text-align:center;background:#502acd;color:white;border-radius:10px;font-weight:700;text-decoration:none;padding:13px" href="${target || app}">${action}</a></div>
<div class="inner edge muted" style="padding:20px 32px;color:#68657a;font-size:14px;border-top:1px solid #e2dfed">You’re receiving this email because your store enabled alerts for ${reason}.<br><a class="link" style="color:#4c27a7;font-weight:bold;line-height:2" href="${app}?view=staff-alerts">Manage staff alerts</a></div></div>
<p class="muted" style="text-align:center;color:#706d7c;font:12px/18px Arial,sans-serif;margin:32px 0 16px">© ${new Date(now).getUTCFullYear()} Better Apps</p></div></body></html>`
  }
}
