import type { CustomerTheme } from "./theme"
// Both templates are editable Liquid. The store's saved version always takes precedence.
const subject = "Back in stock — {{ product.title }}"

export function backInStockTemplate(theme: CustomerTheme) {
  if (theme.identity.style === "monochrome") {
    return monochromeTemplate(theme)
  }
  return {
    subject,
    html: `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${theme.head}
<meta name="x-apple-disable-message-reformatting">
<title>Back in stock — {{ product.title }}</title>
<style>
  body, table, td { -webkit-text-size-adjust:100%; -ms-text-size-adjust:100%; }
  table { border-collapse:collapse; mso-table-lspace:0; mso-table-rspace:0; }
  td { overflow-wrap:anywhere; word-break:break-word; }
  img { -ms-interpolation-mode:bicubic; }
  a:focus-visible { outline:2px solid currentColor; outline-offset:2px; }
  .links a:focus-visible span { outline:2px solid currentColor; outline-offset:2px; border-radius:2px; }
  .links a:focus-visible { outline:none; }
  a.button:focus-visible { outline:2px solid #777777; outline-offset:3px; }
  @media only screen and (max-width:540px) {
    .gutter { padding-left:24px !important; padding-right:24px !important; }
    .details { padding-top:26px !important; }
    .title { font-size:31px !important; line-height:1.12 !important; letter-spacing:-0.85px !important; }
    .brand { padding:11px 20px !important; }
    .brand a { font-size:19px !important; }
    .selection { padding-top:24px !important; }
    .thumbnail { width:32% !important; }
    .thumbnail img { max-height:128px !important; }
    .meta { padding-left:16px !important; }
    .item { font-size:20px !important; line-height:24px !important; }
    .action { padding-top:24px !important; padding-bottom:18px !important; }
    .foot { padding-top:22px !important; padding-bottom:14px !important; }
    .links a { margin:0 7px !important; }
  }
  @media only screen and (max-width:375px) {
    .gutter { padding-left:16px !important; padding-right:16px !important; }
    .links a { margin:0 5px !important; }
  }
</style>
</head>
<body class="surface" style="overflow-wrap:anywhere;margin:0;padding:0;background-color:#ffffff">
{% assign has_option = false %}
{% if variant.title and variant.title != "Default Title" and variant.title != "" %}{% assign has_option = true %}{% endif %}
<div aria-hidden="true" style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all">{% if has_option %}{{ variant.title }}, {% endif %}{% assign amount = variant.price | money %}{% if amount != blank %}{{ amount }}. {% endif %}Check availability at {{ shop.name }}.</div>
<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" class="surface" bgcolor="#ffffff">
<tr><td align="center">
<!--[if mso]><table role="presentation" align="center" width="600" border="0" cellspacing="0" cellpadding="0"><tr><td><![endif]-->
<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" class="surface" style="width:100%;max-width:600px;table-layout:fixed;text-align:left" bgcolor="#ffffff">

<tr><td align="center" class="brand divider" style="padding:15px 24px;border-bottom:1px solid #e4e6e8">
  <a href="{{ shop.url }}" class="ink" style="display:inline-block;padding:10px 0;font:700 21px/25px Inter, -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif;color:#16191c;letter-spacing:-0.5px;text-decoration:none">${theme.logo}{{ shop.name }}</a>
</td></tr>

<tr><td align="center" class="gutter details" style="padding:34px 40px 0">
  <h1 class="ink title" style="margin:0;font:700 38px/43px Inter, -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif;letter-spacing:-1.15px;color:#16191c">Back in stock</h1>
</td></tr>
<tr><td class="gutter selection" style="padding:30px 40px 0">
  <table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" style="table-layout:fixed">
    <tr>
      {% if variant.image %}
      <td valign="middle" class="thumbnail" width="160" style="width:160px">
        <img src="{{ variant.image }}" width="160" alt="{{ product.title }}" style="display:block;width:100%;max-width:160px;height:auto;max-height:160px;object-fit:contain;border:0;border-radius:10px;background:#ffffff;color:#16191c;font:14px/20px Inter, -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif">
      </td>
      {% endif %}
      <td valign="middle" {% if variant.image %}class="meta" style="padding-left:24px"{% else %}align="center"{% endif %}>
        <h2 class="ink item" style="margin:0;color:#16191c;font:700 26px/31px Inter, -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif;letter-spacing:-0.45px;text-wrap:balance"><bdi>{{ product.title }}</bdi></h2>
        {% if has_option %}
        <p class="muted" style="margin:7px 0 0;color:#52565c;font:400 16px/22px Inter, -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif">{{ variant.title }}</p>
        {% endif %}
{% assign amount = variant.price | money %}{% if amount != blank %}        <p class="ink" style="margin:7px 0 0;color:#16191c;font:600 17px/24px Inter, -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif">{{ amount }}</p>{% endif %}
      </td>
    </tr>
  </table>
</td></tr>
<tr><td class="gutter action" align="center" style="padding:30px 40px 24px">
  <table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" style="border-collapse:separate">
    <tr><td align="center" bgcolor="{{ email_button }}" class="button" style="${theme.button};border-radius:9px">
      <a class="button" href="{{ variant.url }}" style="display:block;${theme.button};text-decoration:none;text-align:center;font:600 16px/52px Inter, -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif;mso-line-height-rule:exactly;border-radius:9px">View product</a>
    </td></tr>
  </table>
  <p class="muted" style="margin:12px 0 0;color:#52565c;font:400 14px/21px Inter, -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif">This alert doesn’t reserve the item.</p>
</td></tr>
<tr><td align="center" class="gutter foot" bgcolor="#f6f7f7" style="background-color:#f6f7f7;padding:26px 40px 18px">
  <p class="muted" style="margin:0;font:400 14px/21px Inter, -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif;color:#52565c">You asked {{ shop.name }} to let you know when this item was back in stock.</p>
  <p class="links" style="font-size:0;margin:6px 0 0"><a class="ink" href="{{ unsubscribe_url }}" style="display:inline-block;margin:0 9px;color:#16191c;text-decoration:none;font:500 14px/44px Inter, -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif;white-space:nowrap"><span style="display:inline-block;vertical-align:middle;line-height:20px;text-decoration:underline;text-underline-offset:3px">Unsubscribe from restock alerts</span></a>${theme.links}</p>
</td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr>
</table>
${theme.copyright}
</body>
</html>`
  }
}
function monochromeTemplate(theme: CustomerTheme) {
  const background = "{{ email_header_background }}",
    foreground = "{{ email_header_text }}"
  return {
    subject,
    html: `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${theme.head}
<meta name="x-apple-disable-message-reformatting">
<title>Back in stock — {{ product.title }}</title>
<style>
  body, table, td { -webkit-text-size-adjust:100%; -ms-text-size-adjust:100%; }
  table { border-collapse:collapse; mso-table-lspace:0; mso-table-rspace:0; }
  td { overflow-wrap:anywhere; word-break:break-word; }
  img { -ms-interpolation-mode:bicubic; }
  a:focus-visible { outline:2px solid currentColor; outline-offset:2px; }
  .links a:focus-visible span { outline:2px solid currentColor; outline-offset:2px; border-radius:2px; }
  .links a:focus-visible { outline:none; }
  a.button:focus-visible { outline:2px solid #777777; outline-offset:3px; }
  @media only screen and (max-width:540px) {
    .gutter { padding-left:20px !important; padding-right:20px !important; }
    .details { padding-top:22px !important; }
    .title { font-size:30px !important; line-height:34px !important; letter-spacing:-0.6px !important; }
    .masthead { padding:20px 8px !important; }
    .wordmark { font-size:19px !important; line-height:23px !important; letter-spacing:3.1px !important; }
    .photo { padding:10px 0 !important; }
    .product { width:198px !important; max-height:198px !important; }
    .value { font-size:17px !important; }
    .action { padding-top:20px !important; padding-bottom:20px !important; }
    .foot { padding-top:22px !important; padding-bottom:14px !important; }
    .links a { margin:0 7px !important; }
  }
  @media only screen and (max-width:375px) {
    .gutter { padding-left:16px !important; padding-right:16px !important; }
    .links a { margin:0 5px !important; }
  }
</style>
</head>
<body class="surface" style="overflow-wrap:anywhere;margin:0;padding:0;background-color:#ffffff">
{% assign has_option = false %}
{% if variant.title and variant.title != "Default Title" and variant.title != "" %}{% assign has_option = true %}{% endif %}
<div aria-hidden="true" style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all">{% if has_option %}{{ variant.title }}, {% endif %}{% assign amount = variant.price | money %}{% if amount != blank %}{{ amount }}. {% endif %}Check availability at {{ shop.name }}.</div>
<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" class="surface" bgcolor="#ffffff">
<tr><td align="center">
<!--[if mso]><table role="presentation" align="center" width="600" border="0" cellspacing="0" cellpadding="0"><tr><td><![endif]-->
<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" class="surface" style="width:100%;max-width:600px;table-layout:fixed;text-align:left" bgcolor="#ffffff">

<tr><td align="center" bgcolor="${background}" class="masthead" style="padding:24px 12px;background-color:${background}">
  <a class="brand-link" href="{{ shop.url }}" style="display:inline-block;vertical-align:middle;color:${foreground};text-decoration:none;line-height:1;font-size:0">
${theme.logo}
    <span style="display:inline-block;text-align:left;vertical-align:middle">
      <span class="wordmark" style="display:block;color:${foreground};font:700 24px/29px Archivo, 'Helvetica Neue', Helvetica, Arial, sans-serif;letter-spacing:4px">{{ shop.name | upcase }}</span>
      <span style="display:block;margin-top:3px;color:${foreground};font:600 11px/16px Inter, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;letter-spacing:2px">BACK IN STOCK</span>
    </span>
  </a>
</td></tr>

{% if variant.image %}
<tr><td class="photo" align="center" bgcolor="#ffffff" style="background-color:#ffffff;padding:12px 0">
  <img class="product" src="{{ variant.image }}" width="242" alt="{{ product.title }}" style="display:block;width:242px;max-width:100%;height:auto;max-height:242px;object-fit:contain;border:0;color:#000000;font:14px/20px Inter, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif">
</td></tr>
{% endif %}
<tr><td class="gutter details" style="padding:28px 32px 0">
  <h1 class="ink title" style="margin:0;font:700 38px/40px Archivo, 'Helvetica Neue', Helvetica, Arial, sans-serif;letter-spacing:-1px;color:#000000;text-wrap:balance"><bdi>{{ product.title }}</bdi></h1>
  <table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0">
    <tr>
      {% if has_option %}
      <td valign="top" style="padding:16px 14px 0 0">
        <p class="muted" style="margin:0;color:#545454;font:400 13px/18px Inter, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif">Your selection</p>
        <p class="ink value" style="margin:2px 0 0;color:#000000;font:600 18px/23px Inter, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif">{{ variant.title }}</p>
      </td>
      {% endif %}
{% assign amount = variant.price | money %}{% if amount != blank %}      <td valign="top" align="{% if has_option %}right{% else %}left{% endif %}" style="padding:16px 0 0;white-space:nowrap">
        <p class="muted" style="margin:0;color:#545454;font:400 13px/18px Inter, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif">Price</p>
        <p class="ink value" style="margin:2px 0 0;color:#000000;font:600 18px/23px Inter, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif">{{ amount }}</p>
      </td>{% endif %}
    </tr>
  </table>
</td></tr>
<tr><td class="gutter action" align="center" style="padding:24px 32px 28px">
  <table role="presentation" align="center" border="0" cellpadding="0" cellspacing="0" style="border-collapse:separate;width:auto;margin:0 auto">
    <tr><td align="center">
      <a class="button" href="{{ variant.url }}" style="display:inline-block;padding:0 28px;border:1px solid #ffffff;${theme.button};text-decoration:none;text-align:center;font:700 15px/44px Inter, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;mso-line-height-rule:exactly;border-radius:14px">View product</a>
    </td></tr>
  </table>
  <p class="muted" style="margin:12px 0 0;color:#545454;font:400 14px/21px Inter, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif">This alert doesn’t reserve the item.</p>
</td></tr>
<tr><td align="center" class="gutter foot" bgcolor="#f5f5f5" style="background-color:#f5f5f5;padding:28px 32px 18px">
  <p class="muted" style="margin:0;color:#545454;font:700 12px/17px Inter, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;letter-spacing:2px">{{ shop.name | upcase }}</p>
{% if email_address %}<p class="muted" style="margin:6px 0 0;font:400 13px/20px Arial,sans-serif;color:#545454">{{ email_address }}</p>{% endif %}
  <p class="muted" style="margin:6px 0 0;font:400 13px/20px Inter, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;color:#545454">You asked {{ shop.name }} to let you know when this item was back in stock.</p>
  <p class="links" style="font-size:0;margin:6px 0 0">
    <a class="ink" href="{{ unsubscribe_url }}" style="display:inline-block;margin:0 9px;color:#000000;text-decoration:none;font:500 14px/44px Inter, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;white-space:nowrap"><span style="display:inline-block;vertical-align:middle;line-height:20px;text-decoration:underline;text-underline-offset:3px">Unsubscribe</span></a>
${theme.links}
  </p>
</td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr>
</table>
${theme.copyright}
</body>
</html>`
  }
}
