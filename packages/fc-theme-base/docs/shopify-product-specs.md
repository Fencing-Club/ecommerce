# Product specs

Every fact a product can carry, where it's stored and where the theme shows it. The product page's sections and spec
rows show only when their field is set, so a product with less data gets a shorter page, never an empty row. An unset
field means unknown, not no.

Prefer Shopify's own data first: product fields, then category fields, then `custom` fields only for what Shopify has
no field for.

## Product fields

| Spec | Source | Shows |
| --- | --- | --- |
| Name | Title | Everywhere the product appears, and as the Overview heading. |
| Description | Description | Overview text. |
| Photos and videos | Media | Gallery, photo viewer, Overview photo. |
| Brand | Vendor | Brand link above the title, cards, Brand filter. |
| Category | Category | Picks which category fields the product has. |
| Size, color, hand | Variant options | Option pickers and the Size, Color and Hand filters. An option with only one value, such as Blade size on a blade sold in one size, has nothing to pick: its picker is hidden and it shows as a spec row. |
| Price and sale price | Variant price and compare-at price | `ui-price` everywhere. |
| Weight | Variant weight: the product alone, without packaging | The Weight spec row, as a range when sizes differ. |

## Category fields

Choosing a product's category in Shopify adds that category's fields under the `shopify` namespace, with values from
Shopify's taxonomy. The fencing categories sit under Sporting Goods > Athletics > Fencing. Each field's key is its
taxonomy handle with hyphens. Shopify adds fields over time, so the product's **Category metafields** in admin are the
full list.

| Spec | Field | Categories |
| --- | --- | --- |
| Material | `shopify.gear-material`, `shopify.handwear-material`, `shopify.bag-case-material` | Jackets and lamés, gloves and cuffs, bags. |
| Fabric | `shopify.fabric` | Athletic socks. |
| Lining, Bib | `shopify.lining-type`, `shopify.mask-bib-type` | Masks. |
| Grip, Hand | `shopify.grip-type`, `shopify.hand-side` | Fencing weapons. |
| Point, Wiring | `shopify.epee-point-type`, `shopify.wiring-configuration` | Épées. |
| Blade size | `shopify.blade-size-number`, `shopify.blade-size-category` | Foils, foil blades, sabres. |
| Connector | `shopify.fencing-connector-type`, `shopify.body-cord-connector-style` | Scoring equipment, body cords. |
| Upper, Outsole, Closure, Support, Features | `shopify.footwear-material`, `shopify.outsole-material`, `shopify.closure-type`, `shopify.footwear-support-type`, `shopify.shoe-features` | Athletic shoes. |
| Cushioning | `shopify.cushioning-level`, `shopify.sock-cushioning-level` | Athletic socks. |
| Style | `shopify.carry-options` | Bags. |

The Specifications table shows protection, FIE approval and weapon first, then any option with only one value, then
the product's filled category fields in this order, then the custom spec fields, weight, the product's own specs, In
the box and Pairs with. Weapon and FIE approval come from custom fields, which the filters and protection badge
already use, so the category's discipline, weapon and certification fields aren't shown. Color is left to the
swatches. Gender and age group are in the title and filters, not the table.

## Custom fields

Product fields in the `custom` namespace. Built means the theme reads it today; Designed means the
[product page design](shopify-product-page.md) uses it and the theme doesn't read it yet. Entry fields are read by
key: a Product feature has `image`, `heading` and `text`; a Question has `question` and a rich text `answer`. A
Question is written once, so any page that asks it links to the same entry.

| Field | Type | Shows | State |
| --- | --- | --- | --- |
| `custom.subtitle` | Single line text | The line under the title on the product page and in quick view. | Built |
| `custom.protection_rating` | Single line text: 350N, 800N or 1600N | Protection badge, Safety Level filter, Protection spec row. | Built |
| `custom.fie_status` | Single line text: FIE or Non-FIE | Protection badge, FIE filter, FIE approved spec row. | Built |
| `custom.weapon` | List of single line text: Foil, Epee, Saber | Weapon filter, Weapon spec row. | Built |
| `custom.gender` | Single line text: Mens, Womens, Kids, Unisex | Gender filter. | Built |
| `custom.skill_level` | Single line text: Beginner, Intermediate, Advanced | Skill Level filter. | Built |
| `custom.size_chart` | Size chart entry | Size guide panel, with how to measure and fit tips. | Built |
| `custom.features` | List of Product feature entries: photo, heading, text | Overview feature cards. | Built |
| `custom.material` | Single line text, such as Maraging steel | Material spec row, for products whose category has no material field. | Built |
| `custom.insulated` | True or false | Insulated spec row: Yes or No. | Built |
| `custom.thread` | Single line text, such as M5 | Thread spec row. | Built |
| `custom.fits` | Single line text, such as French grips | Fits spec row. | Built |
| `custom.connector` | Single line text: Bayonet, 2-prong or 3-prong | Connector spec row, for foil and sabre parts without a connector category field. | Built |
| `custom.length` | Dimension | Length spec row, such as 16 m. | Built |
| `custom.power` | Single line text, such as 12 V adapter | Power spec row. | Built |
| `custom.capacity` | Single line text, such as 3 weapons | Holds spec row. | Built |
| `custom.dimensions` | Single line text | Size spec row. | Built |
| `custom.pack_quantity` | Integer, 2 or more | Pack of spec row. | Built |
| `custom.specs` | List of Spec entries, each a label and a value | A row for each, for one-off facts such as Closure. Use the label shoppers expect, and the same label for the same fact on every product. | Built |
| `custom.includes` | List of products | In the box spec row, a link to each product, for kits. | Built |
| `custom.care_symbols` | List of single line text: wash-cold, line-dry, no-bleach, no-tumble-dry, no-iron, no-dry-clean | Care symbols, each with what it means. | Built |
| `custom.care_note` | Multi-line text | Note under the care symbols. | Built |
| `custom.questions` | List of [Question entries](shopify-questions.md) | Questions. A list set per product type for products without their own is designed, not built. | Built |
| `custom.articles` | List of blog posts | Related guides: a row for each. Without them, the part is left out. | Built |
| `custom.kit` | List of products | Complete the kit under the buy row, for uniform pieces. Takes the place of add-ons. | Built |
| `custom.add_ons` | List of products | Add to your order above Add to cart, for weapons and masks. | Built |

Filters only appear once a field is turned on in **Search & Discovery > Filters**; see
[collection filters](shopify-collection-filters.md). The old `custom.safety_level` mixes ratings with approval labels
and isn't used.

## Other sources

- **Pairs with** uses the complementary products set in the Search & Discovery app, which also feed Shopify's
  complementary recommendations.
- **Disclosures** come from `shopify.disclosure`; see [product page](shopify-product-page.md).
- **Reviews** and the star rating come from the reviews app.
- **You might also like** is Shopify's related product recommendations.

## Parked

The protection explainer, a What 350N means panel beside Specifications with a link to the product's higher-rated version, is
parked as **Component/Protection Explainer** in the Pen's product component library. Building it would need a
Protection level entry per rating and a `custom.upgrade_product` product reference.

## Adding a spec

Use a product or category field when Shopify has one. Otherwise add a `custom` definition with storefront read
access to the content pack's builder (`content/build-migration.mjs`), add its row here, and render it in the Specifications
table only when set.
