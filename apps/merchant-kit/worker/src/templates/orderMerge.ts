import type { CustomerTheme } from "./theme"
function customerEmail(subject: string, content: (theme: CustomerTheme) => string) {
  return (theme: CustomerTheme) => ({
    subject,
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${subject}</title>
${theme.head}
<style>@media(max-width:520px){.card{margin:14px 10px!important;padding:22px 18px!important}.button{font-size:14px!important;padding:12px 10px!important;margin:4px 6px 4px 0!important}}</style>
</head>
<body class="surface" style="margin:0;background:#f6f6f7;color:#222;font:16px/1.5 Arial,sans-serif"><div class="card ink" style="max-width:540px;overflow-wrap:anywhere;margin:32px auto;background:white;padding:32px;border-radius:18px">
<a class="ink" style="font-size:20px;color:#222;font-weight:bold;text-decoration:none" href="{{ shop.url }}">${theme.logo}{{ shop.name }}</a>
${content(theme)}
${theme.links}
</div>${theme.copyright}</body></html>`
  })
}
function mergedEmail(subject: string, intro: string, guidance: string) {
  return customerEmail(
    subject,
    (theme) => `<h1 style="font-size:26px;line-height:1.2;margin-top:32px">${subject}</h1>
${intro}
<p class="surface" style="background:#f5f5f6;border-radius:12px;padding:16px"><strong>{{ order_numbers }}</strong></p>
${guidance}
<div style="margin:20px 0">{% for order in orders %}{% assign order_url = order.url %}<a class="button" style="display:inline-block;margin:4px 8px 4px 0;padding:12px 18px;border-radius:10px;${theme.button};text-decoration:none;font-weight:bold" href="{{ order_url }}">View order {{ order.name }}</a>{% endfor %}</div>
<p class="muted" style="font-size:14px;color:#565960">Thanks for shopping with {{ shop.name }}.</p>`
  )
}

export const refundReceiptTemplate = customerEmail(
  "We refunded {{ total | money }} {{ currency }} for shipping",
  () => `<h1 style="font-size:26px;line-height:1.2;margin:30px 0 12px">Your shipping refund</h1>
<p style="margin:0 0 22px">We refunded the extra shipping cost for orders {% for order in orders %}{% unless forloop.first %}{% if forloop.last %}{% if orders.size > 2 %},{% endif %} and {% else %}, {% endif %}{% endunless %}<a class="ink" style="color:inherit;text-decoration:underline;text-underline-offset:3px" href="{{ order.url }}">{{ order.name }}</a>{% endfor %}.</p>
<div class="surface" style="padding:20px;border-radius:14px;background:#f4f5f6">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;color:inherit;font:15px/1.5 Arial,sans-serif">
{% for item in refunds %}<tr><td style="vertical-align:middle;padding:{% if forloop.first %}0{% else %}8px{% endif %} 6px 0 0"><strong>Order {{ item.name }}</strong></td><td align="right" style="padding:{% if forloop.first %}0{% else %}8px{% endif %} 0 0;vertical-align:middle;white-space:nowrap;font-size:{% if refunds.size == 1 %}22{% else %}16{% endif %}px;font-weight:{% if refunds.size == 1 %}bold{% else %}normal{% endif %}">{{ item.amount | money }}{% if refunds.size == 1 %} <span class="muted" style="font-size:13px;color:#545961">{{ currency }}</span>{% endif %}</td></tr>{% endfor %}
{% if refunds.size > 1 %}<tr><td colspan="2" style="height:16px"></td></tr><tr><td class="divider" style="border-top:1px solid #d8dcdf;padding:14px 8px 0 0;font-weight:bold">Total refunded</td><td class="divider" align="right" style="border-top:1px solid #d8dcdf;padding-top:14px;font-size:22px;white-space:nowrap;font-weight:bold">{{ total | money }} <span class="muted" style="font-size:13px;color:#545961">{{ currency }}</span></td></tr>{% endif %}
</table>
</div>
<p style="margin:21px 0 0">{% if refunds.size == 1 %}We issued the refund to your original payment method. Your payment provider determines when it appears on your account.{% else %}We issued each refund to the payment method you used for that order. The refunds may appear at different times.{% endif %}</p>
<p class="muted" style="margin:24px 0 0;color:#565960;font-size:14px">If you have questions, reply to this email.</p>`
)

export const orderMergeTemplate = mergedEmail(
  "Your orders are shipping together",
  "<p>We’re packing these orders in one parcel. Your original receipts are still valid.</p>",
  "<p>For returns or questions, use the order number for the item you need help with.</p>"
)
export const shortMergeTemplate = mergedEmail(
  "One parcel for your orders",
  "<p>We’re sending these orders in one parcel.</p>",
  ""
)
export const returnsMergeTemplate = mergedEmail(
  "Your orders and original receipts",
  "<p>We’re packing the following orders together. Keep your original receipts.</p>",
  "<p>For a return, use the receipt for the order that includes the item. If we refund a shipping charge, you’ll see it on the original order.</p>"
)
