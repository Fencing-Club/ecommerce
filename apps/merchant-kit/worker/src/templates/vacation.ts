// The default vacation email, sent for each order placed while the store is away when the shop hasn't written its own.
// It follows the vacation delay design in fc-templates, without any one store's wording. It's plain Liquid and HTML,
// so staff can copy it as a starting point. The values it reads are listed in docs/vacation-email.md.
import type { EmailTemplate } from "../templates"
import type { CustomerTheme } from "./theme"

const font = "-apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"

const label = `color: #5a5a60; font: 700 10px/15px ${font}; letter-spacing: 1.4px; text-transform: uppercase;`
const value = `color: #101012; font: 700 18px/24px ${font}; padding-top: 5px;`

export function vacationTemplate(theme: CustomerTheme): EmailTemplate {
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${theme.head}
<title>Your order ships {{ vacation.ships_on | date: "%B %-d" }}</title>
<style>
  body { margin: 0; padding: 0; background-color: #ffffff; }
  a { text-decoration: none; }
  @media only screen and (max-width: 620px) {
    .gutter { padding-left: 20px !important; padding-right: 20px !important; }
    .stack { display: block !important; width: 100% !important; border-left: 0 !important; padding: 0 !important; }
    .stack + .stack { padding-top: 16px !important; }
    .stack-left { text-align: left !important; padding-top: 14px !important; }
  }
</style>
</head>
<body class="surface" style="margin: 0; padding: 0;">
<div style="display: none; max-height: 0; overflow: hidden; opacity: 0;">Your order is confirmed. It ships {{ vacation.ships_on | date: "%B %-d" }}.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
  <tr>
    <td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width: 600px;">
        <tr>
          <td class="gutter" style="padding: 36px 32px 0; text-align: center;">
            <a class="ink" href="{{ shop.url }}" style="color: #101012; font: 700 18px/24px ${font};">${theme.logo}{{ shop.name }}</a>
          </td>
        </tr>
        <tr>
          <td class="gutter" style="padding: 36px 32px 0; text-align: center;">
            <p class="muted" style="margin: 0 0 12px; ${label}">Shipping update</p>
            <h1 class="ink" style="margin: 0; color: #101012; font: 700 34px/40px ${font}; letter-spacing: -0.5px;">Your order is confirmed. We’re away right now.</h1>
            <p class="muted" style="overflow-wrap:anywhere;unicode-bidi:plaintext;margin: 12px 0 0; color: #5a5a60; font: 400 16px/24px ${font};">{% if customer.first_name != blank %}Thanks for your order, {{ customer.first_name }}. {% else %}Thanks for your order. {% endif %}Your order ships on {{ vacation.ships_on | date: "%B %-d" }}.</p>
          </td>
        </tr>
        <tr>
          <td class="gutter" style="padding: 28px 32px 0;">
            <table class="card" role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: #f4f4f2; border-radius: 14px;">
              <tr>
                <td style="padding: 18px 20px;">
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                    <tr>
                      <td class="stack" style="vertical-align: middle;">
                        <div class="ink" style="color: #101012; font: 700 15px/20px ${font};">Order {{ order.name }}</div>
                        <div class="muted" style="color: #5a5a60; font: 400 13px/19px ${font}; padding-top: 2px;">{{ order.item_count }} {% if order.item_count == 1 %}item{% else %}items{% endif %}{% assign amount = order.total_price | money %}{% if amount != blank %} / {{ amount }}{% endif %}</div>
                      </td>
                      {%- if order.order_status_url != blank %}
                      <td class="stack stack-left" style="text-align: right; vertical-align: middle; width: 130px;">
                        <a class="button" href="{{ order.order_status_url }}" style="display: inline-block; padding: 11px 18px; border-radius: 10px; ${theme.button}; font: 700 13px/17px ${font};">View order</a>
                      </td>
                      {%- endif %}
                    </tr>
                  </table>
                </td>
              </tr>
              <tr>
                <td class="divider" style="border-top: 1px solid #d6d6d2; padding: 18px 20px 20px;">
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                    <tr>
                      <td class="stack" style="vertical-align: top; width: 50%; padding-right: 16px;">
                        <div class="muted" style="${label}">Shipping paused</div>
                        <div class="ink" style="${value}">{{ vacation.starts_on | date: "%b %-d" }} to {{ vacation.ends_on | date: "%b %-d" }}</div>
                      </td>
                      <td class="stack divider" style="vertical-align: top; width: 50%; border-left: 1px solid #d6d6d2; padding-left: 20px;">
                        <div class="muted" style="${label}">Your order ships</div>
                        <div class="ink" style="${value}">{{ vacation.ships_on | date: "%B %-d" }}</div>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>
            </table>
          </td>
        </tr>
        <tr>
          <td class="gutter" style="padding: 36px 32px 0; text-align: center;">
            <h2 class="ink" style="margin: 0; color: #101012; font: 700 24px/30px ${font};">Need it sooner?</h2>
            <p class="muted" style="margin: 10px 0 0; color: #5a5a60; font: 400 15px/23px ${font};">If you need your order before then, contact us and we’ll help.</p>
            {%- if shop.email != blank %}
            <table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="margin: 20px auto 0;">
              <tr>
                <td class="button" style="${theme.button}; border-radius: 12px;">
                  <a class="button" href="mailto:{{ shop.email }}" style="display: inline-block; padding: 13px 28px; border-radius: 12px; ${theme.button}; font: 700 15px/18px ${font};">Contact us</a>
                </td>
              </tr>
            </table>
            {%- endif %}
          </td>
        </tr>
        <tr>
          <td class="gutter" style="padding: 36px 32px 40px; text-align: center;">
            <p class="muted" style="margin: 0; color: #5a5a60; font: 400 12px/18px ${font};">You’re receiving this because you placed an order with {{ shop.name }}.</p>
            ${theme.links}
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>
${theme.copyright}
</body>
</html>
`

  return {
    subject: 'Your order {{ order.name }} ships {{ vacation.ships_on | date: "%B %-d" }}',
    html
  }
}
