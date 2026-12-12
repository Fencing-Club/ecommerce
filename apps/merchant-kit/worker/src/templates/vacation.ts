// The default vacation email, sent for each order placed while the store is away when the shop hasn't written its own.
// It follows the vacation delay design in fc-templates, without any one store's wording. It's plain Liquid and HTML,
// so staff can copy it as a starting point. The values it reads are listed in docs/vacation-email.md.
import type { EmailTemplate } from "../templates"

const font = "-apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"

const label = `color: #5a5a60; font: 700 10px/15px ${font}; letter-spacing: 1.4px; text-transform: uppercase;`
const value = `color: #101012; font: 700 18px/24px ${font}; padding-top: 5px;`

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>Your order ships {{ vacation.ships_on | date: "%B %-d" }}</title>
<style>
  :root { color-scheme: light dark; supported-color-schemes: light dark; }
  body { margin: 0; padding: 0; background-color: #ffffff; }
  a { text-decoration: none; }
  @media only screen and (max-width: 620px) {
    .gutter { padding-left: 20px !important; padding-right: 20px !important; }
    .stack { display: block !important; width: 100% !important; border-left: 0 !important; padding: 0 !important; }
    .stack + .stack { padding-top: 16px !important; }
    .stack-left { text-align: left !important; padding-top: 14px !important; }
  }
  @media (prefers-color-scheme: dark) {
    body, .dark-page { background-color: #141416 !important; }
    .dark-card { background-color: #1c1c1f !important; }
    .dark-text, .dark-text a { color: #f7f7f5 !important; }
    .dark-muted, .dark-muted a { color: #a0a0a6 !important; }
    .dark-border { border-color: #3a3a40 !important; }
    .dark-button { background-color: #f7f7f5 !important; color: #101012 !important; }
  }
</style>
</head>
<body class="dark-page" style="margin: 0; padding: 0;">
<div style="display: none; max-height: 0; overflow: hidden; opacity: 0;">Your order is confirmed. It ships {{ vacation.ships_on | date: "%B %-d" }}, when we’re back.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
  <tr>
    <td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width: 600px;">
        <tr>
          <td class="gutter" style="padding: 36px 32px 0; text-align: center;">
            <a class="dark-text" href="{{ shop.url }}" style="color: #101012; font: 700 18px/24px ${font};">{{ shop.name }}</a>
          </td>
        </tr>
        <tr>
          <td class="gutter" style="padding: 36px 32px 0; text-align: center;">
            <p class="dark-muted" style="margin: 0 0 12px; ${label}">Shipping update</p>
            <h1 class="dark-text" style="margin: 0; color: #101012; font: 700 34px/40px ${font}; letter-spacing: -0.5px;">Your order is confirmed. We’re away right now.</h1>
            <p class="dark-muted" style="margin: 12px 0 0; color: #5a5a60; font: 400 16px/24px ${font};">{% if customer.first_name != blank %}Thanks for your order, {{ customer.first_name }}. {% else %}Thanks for your order. {% endif %}Shipping is paused while we’re away, so your order ships when we’re back, on {{ vacation.ships_on | date: "%B %-d" }}.</p>
          </td>
        </tr>
        <tr>
          <td class="gutter" style="padding: 28px 32px 0;">
            <table class="dark-card" role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: #f4f4f2; border-radius: 14px;">
              <tr>
                <td style="padding: 18px 20px;">
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                    <tr>
                      <td class="stack" style="vertical-align: middle;">
                        <div class="dark-text" style="color: #101012; font: 700 15px/20px ${font};">Order {{ order.name }}</div>
                        <div class="dark-muted" style="color: #5a5a60; font: 400 13px/19px ${font}; padding-top: 2px;">{{ order.item_count }} {% if order.item_count == 1 %}item{% else %}items{% endif %} / {{ order.total_price | money }}</div>
                      </td>
                      {%- if order.order_status_url != blank %}
                      <td class="stack stack-left" style="text-align: right; vertical-align: middle; width: 130px;">
                        <a class="dark-button" href="{{ order.order_status_url }}" style="display: inline-block; padding: 11px 18px; border-radius: 10px; background-color: #101012; color: #ffffff; font: 700 13px/17px ${font};">View order</a>
                      </td>
                      {%- endif %}
                    </tr>
                  </table>
                </td>
              </tr>
              <tr>
                <td class="dark-border" style="border-top: 1px solid #d6d6d2; padding: 18px 20px 20px;">
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                    <tr>
                      <td class="stack" style="vertical-align: top; width: 50%; padding-right: 16px;">
                        <div class="dark-muted" style="${label}">Shipping paused</div>
                        <div class="dark-text" style="${value}">{{ vacation.starts_on | date: "%b %-d" }} to {{ vacation.ends_on | date: "%b %-d" }}</div>
                      </td>
                      <td class="stack dark-border" style="vertical-align: top; width: 50%; border-left: 1px solid #d6d6d2; padding-left: 20px;">
                        <div class="dark-muted" style="${label}">Your order ships</div>
                        <div class="dark-text" style="${value}">{{ vacation.ships_on | date: "%B %-d" }}</div>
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
            <h2 class="dark-text" style="margin: 0; color: #101012; font: 700 24px/30px ${font};">Need it sooner?</h2>
            <p class="dark-muted" style="margin: 10px 0 0; color: #5a5a60; font: 400 15px/23px ${font};">If you need your order before then, contact us and we’ll help.</p>
            {%- if shop.email != blank %}
            <table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="margin: 20px auto 0;">
              <tr>
                <td class="dark-button" style="background-color: #101012; border-radius: 12px;">
                  <a class="dark-button" href="mailto:{{ shop.email }}" style="display: inline-block; padding: 13px 28px; border-radius: 12px; background-color: #101012; color: #ffffff; font: 700 15px/18px ${font};">Contact us</a>
                </td>
              </tr>
            </table>
            {%- endif %}
          </td>
        </tr>
        <tr>
          <td class="gutter" style="padding: 36px 32px 40px; text-align: center;">
            <p class="dark-muted" style="margin: 0; color: #5a5a60; font: 400 12px/18px ${font};">You’re receiving this because you placed an order with {{ shop.name }}.</p>
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>
</body>
</html>
`

export const vacationTemplate: EmailTemplate = {
  subject: 'Your order {{ order.name }} ships {{ vacation.ships_on | date: "%B %-d" }}',
  html
}
