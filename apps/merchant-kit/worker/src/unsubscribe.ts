import { Check, Link2Off, MailMinus, WifiOff } from "lucide-static"
import type { EmailIdentity } from "../../shared/sender"

const states = {
  confirm: {
    title: "Stop restock alerts?",
    body: "You’ll stop all current restock alerts from {{ shop.name | escape }} for the address that received this email. Order emails and newsletters won’t change.",
    action: "Unsubscribe",
    icon: MailMinus
  },
  done: {
    title: "You’re unsubscribed",
    body: "We’ve stopped all your current restock alerts at {{ shop.name | escape }}. To get a new alert, sign up again on a product page.",
    action: "Return to store",
    icon: Check
  },
  broken: {
    title: "This link doesn’t work",
    body: "This link can’t change your alerts. Select Unsubscribe in your latest restock email from {{ shop.name | escape }}.",
    action: "Contact us",
    icon: Link2Off
  },
  retry: {
    title: "We couldn’t confirm the change",
    body: "Try again to stop all your current restock alerts at {{ shop.name | escape }}. If the problem continues, contact us.",
    action: "Try again",
    icon: WifiOff
  }
}

// Shopify supplies the shop's name and URLs. Keep the signed query on POST and out of all outbound links.
export function unsubscribePage(state: keyof typeof states, identity: EmailIdentity = {}) {
  const club = identity.style === "monochrome"
  const { background, foreground, logo } = identity
  const { title, body, action, icon } = states[state]
  const home = "{{ routes.root_url }}"
  const localized = "{% unless routes.root_url == '/' %}{{ routes.root_url | escape }}{% endunless %}"
  const contact = identity.contact ? localized + identity.contact : home
  const contactLabel = identity.contact ? "Contact us" : "Store home"
  const privacy = identity.privacy ? localized + identity.privacy : "{{ shop.privacy_policy.url | escape }}"
  const submit = state === "confirm" || state === "retry"
  return new Response(
    `{% layout none %}
<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><meta name="referrer" content="no-referrer"><title>${title} | {{ shop.name | escape }}</title>
<style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;min-height:100svh;display:grid;grid-template-rows:auto 1fr auto;background:white;color:${club ? "black" : "#1a2024"};font:16px/1.5 Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif;text-align:center;overflow-wrap:anywhere}
a{color:inherit;text-decoration:none}a:hover{text-decoration:underline}a:focus-visible,button:focus-visible{outline:2px solid currentColor;outline-offset:3px}
header,footer{display:flex;align-items:center;justify-content:center;gap:12px;padding:12px 4.45%}
header{min-height:${club ? 88 : 76}px;border-bottom:1px solid #e5e5e5;font-size:21px;font-weight:750;${club ? `color:${foreground ?? "white"};background:${background ?? "black"};text-transform:uppercase;letter-spacing:4px;border:none` : ""}}
main{align-self:center;padding:48px 24px}svg{border-radius:50%;background:#f3f3f3;width:68px;height:68px;padding:18px;${state === "done" ? "background:#111;color:white" : ""}}
h1{margin:18px auto 12px;font-size:40px;line-height:1.12;letter-spacing:-.045em;max-width:530px}p{max-width:510px;margin:0 auto 30px;font-size:17px;color:#37383a}
form{margin:0}.action{display:block;width:100%;max-width:336px;margin:auto;padding:14px 10px;line-height:24px;font-family:inherit;font-size:16px;font-weight:600;border:none;border-radius:7px;background:${background ?? (club ? "black" : "#1a2024")};color:${foreground ?? "white"};cursor:pointer}.action:hover{background:#333;color:white;text-decoration:none}.action:focus-visible{outline-color:black}
.secondary,footer a{display:inline-flex;align-items:center;min-height:44px;font-size:15px;font-weight:500}.secondary{margin-top:6px}
footer{border-top:1px solid #ddd;min-height:80px;gap:30px;font-size:14px}footer span{margin-right:auto}
@media(max-width:600px){header{min-height:76px;font-size:17px;letter-spacing:${club ? 3 : 0}px}header img{width:33px;height:auto}footer span{display:none}footer{gap:24px;min-height:74px}svg{width:60px;height:60px;padding:16px}h1{font-size:30px;margin:14px auto}p{font-size:16px;line-height:25px;margin-bottom:26px}.action{max-width:none}main{padding-block:32px}}
</style></head><body>
<header>${logo ? `<img src="${logo}" alt="" width="38" height="46">` : ""}{{ shop.name | escape }}</header>
<main>${icon.replace("<svg", '<svg aria-hidden="true"')}
<h1>${title}</h1><p>${body}</p>
${submit ? `<form method="post"><button type="submit" class="action">${action}</button></form><a class="secondary" href="${state === "retry" ? contact : home}">${state === "retry" ? contactLabel : "Keep my alerts"}</a>` : `<a class="action" href="${state === "broken" ? contact : home}">${state === "broken" && !identity.contact ? "Store home" : action}</a>`}
</main><footer><span>{{ shop.name | escape }}</span><a href="${state === "broken" ? home : contact}">${state === "broken" || !identity.contact ? "Store home" : "Contact us"}</a>
${identity.privacy ? "" : "{% if shop.privacy_policy.url != blank %}"}<a href="${privacy}">Privacy policy</a>${identity.privacy ? "" : "{% endif %}"}</footer></body></html>`,
    {
      status: (() => {
        if (state === "retry") {
          return 503
        }
        if (state === "broken") {
          return 404
        }
        return 200
      })(),
      headers: { "content-type": "application/liquid", "cache-control": "no-store", "referrer-policy": "no-referrer" }
    }
  )
}
