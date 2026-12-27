# Back in stock on a product page

Open **Back in stock**, then **Store checks**. Choose a published sold-out variant under **Test variant**.
Merchant Kit looks for a sample among 25 active variants with nonpositive aggregate inventory. Use **Change**
if the product is missing or you need to check an alternate template.

## Add the form

1. Choose **Open theme editor**. The link targets the product’s assigned JSON template. It prefers a section
   that accepts app blocks, then a new Apps section. Place **Back in stock** below the buy buttons, outside
   the product form. A Liquid-only product template needs a compatible JSON template.
2. Save the published theme. Return to **Store checks** and select **Run checks**. Repeat for each template
   you use. A template that supports app blocks shows **Ready to add**. **Installed** means the template
   contains an enabled placement. An unavailable theme, unreadable file or changed revision needs a new check.
3. Select **Run setup test**, then **Open test page**. The test link expires after ten minutes. Check the
   product and variant. Only proceed if you see the test notice and sample address. A visible test form
   records **Form visible**. Select **Notify me**, return to the app and select **Run checks**.
   **Signup confirmed** means the signed storefront request passed validation and the test result was saved.
   This writes only check history. It never creates a waitlist entry or sends email. No custom sending
   domain is required. **Send test email** in Settings is a separate action.

If the test fails, check the app proxy URL in Shopify’s app settings. Enter the same prefix and subpath in
**App proxy path**, for example `/tools/alerts`. Omit the domain, locale and `/restock` suffix.
Save, reload the product and repeat the test. The form uses the storefront locale root automatically.
A redirect, HTML error page or invalid JSON leaves the shopper free to retry.

## Selection and native themes

The block uses Shopify’s selected variant and listens for [product selection](https://shopify.dev/docs/api/storefront-events-and-actions/events/product-select)
in its section. The event supplies the product ID and a promise for the variant. Replacing the section also
refreshes the form. With a single matching cart form, a change on its variant ID field can expose a known
sold-out option. Without a reliable picker event the shopper must choose a sold-out option explicitly. Themes
with more than 250 variants should emit the event or re-render the section for every selection. A deep-linked
selection can be outside the first page of options. Unknown combinations, untracked inventory and items that
can still be purchased do not accept requests.

A theme with its own signup can declare its setting and required block type in the section’s Liquid, for
example `data-mk-restock-native-section="show_alerts:purchase"`. Render the actual form with
`data-mk-restock-native="{{ product.id }}"` only while enabled. Dispatch `mk:restock-native` on the
document with `detail.product` when the form connects or disconnects. The app block yields only to
that product’s renderer. The Fencing Club theme keeps its existing size heading, signed-in email and
placement. Its gift card template leaves native signup off.

## Style the app block

The block uses light DOM. Merchant classes override its low-specificity defaults in either load order.
Public variables take precedence over the two editor colors. Choose foreground and background colors together.

```css
.mk-restock {
  --mk-restock-background: #f7f8fa;
  --mk-restock-text: #172033;
  --mk-restock-focus: #005bd3;
  --mk-restock-error: #921414;
  --mk-restock-error-background: #fff2f2;
  border: 1px solid #ced1d6;
}
.mk-restock__heading { font-weight: 700; }
.mk-restock__description { line-height: 1.5; }
.mk-restock__field { border-radius: 6px; }
.mk-restock__button { background: #172033; color: white; }
.mk-restock__feedback { font-size: 15px; }
.mk-restock__field:focus-visible, .mk-restock__button:focus-visible { outline-offset: 4px; }
.mk-restock[data-state="error"] .mk-restock__feedback { font-weight: 600; }
```

The storefront extension packages the Liquid block, its CSS and JavaScript under `back-in-stock`,
and the English storefront and schema translations. Use the public classes for styling. Data attributes
on the internal controls belong to the script.
