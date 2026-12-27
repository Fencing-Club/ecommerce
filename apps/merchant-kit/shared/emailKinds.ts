// The emails the app sends, as both the Worker and the admin's email editor know them: each one's variables, which of
// them every template must use, and the made-up data its preview offers. The Worker renders and checks templates with
// them; the editor lists them. Their descriptions are in admin/locales under `emails.kinds.<kind>`. See docs/emails.md.

export type EmailVariable = {
  /** What a template prints between `{{` and `}}`, filters included, such as `variant.price | money`. */
  expression: string
  /**
   * A variable every template must use. A link must be some link's address in every sample, so one in a comment or in
   * a branch a sample skips doesn't count. A shown one must appear in every sample's email.
   */
  required?: "link" | "shown"
}

export type EmailKindDefinition = {
  /** The variables in the order the editor lists them. A template can't use any other. */
  variables: readonly EmailVariable[]
  /** The ids of the made-up data the preview offers, first the one it starts with. */
  samples: readonly string[]
}

export const emailKinds = {
  "order-merge": {
    variables: [
      { expression: "shop.name" },
      { expression: "shop.url" },
      { expression: "order_numbers", required: "shown" },
      { expression: "order_count" },
      { expression: "merge_date" },
      { expression: "order_url", required: "link" }
    ],
    samples: ["sample", "three"]
  },
  "back-in-stock": {
    variables: [
      { expression: "product.title" },
      { expression: "variant.title" },
      { expression: "variant.price | money" },
      { expression: "variant.url" },
      { expression: "variant.image" },
      { expression: "variant.inventory_quantity" },
      { expression: "unsubscribe_url", required: "link" },
      { expression: "shop.name" },
      { expression: "shop.url" }
    ],
    samples: ["sample", "sample-no-options"]
  },
  vacation: {
    variables: [
      { expression: "customer.first_name" },
      { expression: "order.name" },
      { expression: "order.item_count" },
      { expression: "order.total_price | money" },
      { expression: "order.order_status_url", required: "link" },
      { expression: 'vacation.starts_on | date: "%B %-d"' },
      { expression: 'vacation.ends_on | date: "%B %-d"' },
      { expression: 'vacation.ships_on | date: "%B %-d"' },
      { expression: "shop.name" },
      { expression: "shop.url" },
      { expression: "shop.email" }
    ],
    samples: ["sample", "sample-no-name"]
  }
} as const satisfies Record<string, EmailKindDefinition>

export type EmailKind = keyof typeof emailKinds

export const isEmailKind = (value: string): value is EmailKind => Object.hasOwn(emailKinds, value)

/** A variable's name without its filters, such as `variant.price` for `variant.price | money`. */
export const variableName = (expression: string) => expression.split("|", 1)[0]?.trim() ?? expression

/** The most a template's subject and body may hold together, in characters. */
export const maxTemplateLength = 100_000

/** The part of a template a problem is in. */
export type TemplatePart = "subject" | "html"

/**
 * What's wrong with a template, in terms the editor turns into words:
 * - `empty`: the part has nothing in it.
 * - `too-long`: the subject and body together pass `maxTemplateLength`.
 * - `required`: the body doesn't use the required variable `name` as it must.
 * - `unknown-variable`, `unknown-filter`, `unknown-tag`: Liquid doesn't know `name` in this email.
 * - `unclosed-block`: the `{% name %}` block has no `{% endname %}`.
 * - `stray-end`: `{% name %}` closes a block that never opened.
 * - `unclosed-output`, `unclosed-tag`: a `{{` or `{%` has no `}}` or `%}`.
 * - `liquid`: anything else Liquid refuses, in Liquid's own `message`.
 */
export type TemplateProblemCode =
  | "empty"
  | "too-long"
  | "contrast"
  | "required"
  | "unknown-variable"
  | "unknown-filter"
  | "unknown-tag"
  | "unclosed-block"
  | "stray-end"
  | "unclosed-output"
  | "unclosed-tag"
  | "liquid"

/** One problem with a template: at most one per part. Line and column count from 1, when Liquid knows them. */
export type TemplateProblem = {
  part: TemplatePart
  code: TemplateProblemCode
  line?: number
  column?: number
  name?: string
  message?: string
}
