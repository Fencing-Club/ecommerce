// The emails the Emails page edits. Each matches a kind in worker/src/templates.ts and lists the values its template
// reads, which the editor offers as completions and inserts. Their names and descriptions are in
// locales/en.default.json under `emails.kinds.<kind>`. See docs/emails.md.

export type EmailValue = {
  /** The value's name in Liquid, such as `product.title`. */
  name: string
  /** What the editor inserts, when it's more than `{{ name }}`, such as the price with its `money` filter. */
  insert?: string
}

export type EmailKind = {
  kind: string
  values: readonly EmailValue[]
  /** What staff pick to preview the email with, when it's about one of the shop's resources. */
  preview: "variant" | null
}

export const emailKinds: readonly EmailKind[] = [
  {
    kind: "back-in-stock",
    values: [
      { name: "shop.name" },
      { name: "shop.url" },
      { name: "product.title" },
      { name: "product.url" },
      { name: "product.featured_image" },
      { name: "variant.title" },
      { name: "variant.url" },
      { name: "variant.price", insert: "{{ variant.price | money }}" },
      { name: "variant.inventory_quantity" },
      { name: "variant.image" },
      { name: "unsubscribe_url" }
    ],
    preview: "variant"
  },
  {
    kind: "vacation",
    values: [
      { name: "shop.name" },
      { name: "shop.url" },
      { name: "shop.email" },
      { name: "customer.first_name" },
      { name: "order.name" },
      { name: "order.item_count" },
      { name: "order.total_price", insert: "{{ order.total_price | money }}" },
      { name: "order.order_status_url" },
      { name: "vacation.starts_on", insert: '{{ vacation.starts_on | date: "%B %-d" }}' },
      { name: "vacation.ends_on", insert: '{{ vacation.ends_on | date: "%B %-d" }}' },
      { name: "vacation.ships_on", insert: '{{ vacation.ships_on | date: "%B %-d" }}' }
    ],
    preview: null
  }
]

export const findEmailKind = (kind: string | undefined) => emailKinds.find((each) => each.kind === kind)

/** What the editor inserts for a value. */
export const valueInsert = ({ name, insert }: EmailValue) => insert ?? `{{ ${name} }}`
