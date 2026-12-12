// The default back-in-stock email, sent when a shop hasn't written its own. It's plain Liquid and HTML, so staff can
// copy it as a starting point. The values it reads are listed in docs/emails.md.
import type { EmailTemplate } from "../templates"

const font = "-apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>{{ product.title }} is back</title>
<style>
  :root { color-scheme: light dark; supported-color-schemes: light dark; }
  body { margin: 0; padding: 0; background-color: #ffffff; }
  a { text-decoration: none; }
  img { border: 0; display: block; }
  @media only screen and (max-width: 620px) {
    .gutter { padding-left: 20px !important; padding-right: 20px !important; }
  }
  @media (prefers-color-scheme: dark) {
    body, .dark-page { background-color: #141416 !important; }
    .dark-card { background-color: #1c1c1f !important; }
    .dark-text, .dark-text a { color: #f7f7f5 !important; }
    .dark-muted, .dark-muted a { color: #a0a0a6 !important; }
    .dark-border { border-color: #3a3a40 !important; }
    .dark-alert { color: #ff8f9b !important; }
    .dark-button { background-color: #f7f7f5 !important; color: #101012 !important; }
  }
</style>
</head>
<body class="dark-page" style="margin: 0; padding: 0;">
<div style="display: none; max-height: 0; overflow: hidden; opacity: 0;">{{ product.title }} is available again.</div>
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
            <h1 class="dark-text" style="margin: 0; color: #101012; font: 700 34px/40px ${font}; letter-spacing: -0.5px;">It’s back.</h1>
            <p class="dark-muted" style="margin: 12px 0 0; color: #5a5a60; font: 400 16px/24px ${font};">The item you had your eye on is available again.</p>
          </td>
        </tr>
        <tr>
          <td class="gutter" style="padding: 28px 32px 0;">
            <table class="dark-card" role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: #f4f4f2; border-radius: 14px;">
              {%- assign image = variant.image | default: product.featured_image -%}
              {%- if image %}
              <tr>
                <td style="padding: 12px 12px 0;">
                  <a href="{{ variant.url }}"><img src="{{ image }}" alt="{{ product.title }}" width="512" style="width: 100%; height: auto; border-radius: 10px;"></a>
                </td>
              </tr>
              {%- endif %}
              <tr>
                <td style="padding: 18px 24px 24px;">
                  <a class="dark-text" href="{{ variant.url }}" style="display: block; color: #101012; font: 700 22px/28px ${font};">{{ product.title }}</a>
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                    <tr>
                      <td style="padding-top: 12px; vertical-align: middle;">
                        {%- if variant.title != "Default Title" %}
                        <span class="dark-border dark-text" style="display: inline-block; border: 1px solid #d6d6d2; border-radius: 100px; padding: 5px 12px; color: #101012; font: 600 13px/18px ${font};">{{ variant.title }}</span>
                        {%- endif %}
                      </td>
                      <td style="padding-top: 12px; text-align: right; vertical-align: middle;">
                        <span class="dark-text" style="color: #101012; font: 700 18px/24px ${font};">{{ variant.price | money }}</span>
                      </td>
                    </tr>
                  </table>
                  {%- if variant.inventory_quantity > 0 and variant.inventory_quantity <= 5 %}
                  <p class="dark-alert" style="margin: 12px 0 0; color: #a6192e; font: 600 13px/18px ${font};">Only {{ variant.inventory_quantity }} left.</p>
                  {%- endif %}
                  <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top: 18px;">
                    <tr>
                      <td class="dark-button" style="background-color: #101012; border-radius: 12px;">
                        <a class="dark-button" href="{{ variant.url }}" style="display: inline-block; padding: 13px 28px; border-radius: 12px; background-color: #101012; color: #ffffff; font: 700 15px/18px ${font};">Buy it now</a>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>
            </table>
          </td>
        </tr>
        <tr>
          <td class="gutter" style="padding: 32px 32px 40px; text-align: center;">
            <p class="dark-muted" style="margin: 0; color: #5a5a60; font: 400 12px/18px ${font};">You’re receiving this because you asked {{ shop.name }} to email you when this item came back.</p>
            <p class="dark-muted" style="margin: 10px 0 0; font: 400 12px/18px ${font};"><a href="{{ unsubscribe_url }}" style="color: #5a5a60; text-decoration: underline;">Unsubscribe</a></p>
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>
</body>
</html>
`

export const backInStockTemplate: EmailTemplate = {
  subject: "It’s back: {{ product.title }}",
  html
}
