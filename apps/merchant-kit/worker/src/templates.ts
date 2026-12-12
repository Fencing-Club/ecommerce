// Each shop's email templates: a subject and an HTML body, both Liquid, which staff edit on the Emails page. A shop that
// never edited one gets the app's default. See docs/emails.md.
import { and, eq } from "drizzle-orm"
import { Liquid, LiquidError } from "liquidjs"
import { database } from "./db"
import { emailTemplates } from "./db/schema"
import type { Env } from "./shopify"
import { backInStockTemplate } from "./templates/backInStock"
import { vacationTemplate } from "./templates/vacation"

export type EmailTemplate = { subject: string; html: string }

/** The emails the app sends. Each has a default template, and each shop may keep its own. */
export const defaultTemplates = {
  "back-in-stock": backInStockTemplate,
  vacation: vacationTemplate
} satisfies Record<string, EmailTemplate>

export type TemplateKind = keyof typeof defaultTemplates

export const isTemplateKind = (value: string): value is TemplateKind => Object.hasOwn(defaultTemplates, value)

/** The most a template's subject and body may hold together, in characters. */
export const maxTemplateLength = 100_000

/** The part of a template a problem is in. */
export type TemplatePart = "subject" | "html"

/**
 * A template the app won't keep or can't render: too long, or Liquid it can't read. A Liquid problem names the part,
 * Liquid's own words and, when Liquid knows, the line and column, so the editor can point at it.
 */
export class TemplateError extends Error {
  constructor(
    readonly problem: "too-long" | "liquid",
    readonly part?: TemplatePart,
    readonly position?: { line: number; column: number },
    message: string = problem
  ) {
    super(message)
  }

  /** What the editor needs to show the problem. */
  toJSON() {
    return { error: this.problem, part: this.part, ...this.position, message: this.message }
  }
}

/** A Liquid error as a TemplateError for one part, with its position kept apart from Liquid's words. */
function liquidProblem(part: TemplatePart, error: unknown) {
  if (!LiquidError.is(error)) {
    return new TemplateError("liquid", part, undefined, error instanceof Error ? error.message : String(error))
  }
  const [line, column] = error.token.getPosition()
  const position = line !== undefined && column !== undefined ? { line, column } : undefined
  return new TemplateError("liquid", part, position, error.message.replace(/, line:\d+, col:\d+$/, ""))
}

const isShopTemplate = (shop: string, kind: TemplateKind) =>
  and(eq(emailTemplates.shop, shop), eq(emailTemplates.kind, kind))

/** The shop's template for an email, and whether it's the shop's own or the app's default. */
export async function shopTemplate(env: Env, shop: string, kind: TemplateKind) {
  const stored = await database(env)
    .select({ subject: emailTemplates.subject, html: emailTemplates.html })
    .from(emailTemplates)
    .where(isShopTemplate(shop, kind))
    .get()
  return stored ? { template: stored, custom: true } : { template: defaultTemplates[kind], custom: false }
}

/**
 * The Liquid engine for one shop's email. Templates are staff-written, so rendering is capped in time and memory, and
 * a filter Liquid doesn't know is an error rather than nothing. The body's output is HTML-escaped unless a template
 * asks for `| raw`, so a product title can't break the markup. `money` formats an amount in cents in the shop's
 * currency, as Shopify's own templates expect.
 */
function engine(currency: string, outputEscape?: "escape") {
  const liquid = new Liquid({
    ownPropertyOnly: true,
    strictFilters: true,
    renderLimit: 1000,
    memoryLimit: 10_000_000,
    parseLimit: 1e6,
    outputEscape
  })
  const format = new Intl.NumberFormat("en", { style: "currency", currency })
  liquid.registerFilter("money", (cents: unknown) => format.format(Number(cents) / 100))
  return liquid
}

/** Checks a template parses and fits, so a broken one is refused when it's saved rather than when it sends. */
export function checkTemplate(template: EmailTemplate) {
  if (template.subject.length + template.html.length > maxTemplateLength) {
    throw new TemplateError("too-long")
  }
  const liquid = engine("USD")
  for (const part of ["subject", "html"] as const) {
    try {
      liquid.parse(template[part])
    } catch (error) {
      throw liquidProblem(part, error)
    }
  }
}

/** Keeps the shop's own version of an email, once it parses. */
export async function saveTemplate(
  env: Env,
  shop: string,
  kind: TemplateKind,
  template: EmailTemplate,
  now = Date.now()
) {
  checkTemplate(template)
  const values = { subject: template.subject, html: template.html, updatedAt: new Date(now) }
  await database(env)
    .insert(emailTemplates)
    .values({ shop, kind, ...values })
    .onConflictDoUpdate({ target: [emailTemplates.shop, emailTemplates.kind], set: values })
}

/** Goes back to the app's default template. */
export async function resetTemplate(env: Env, shop: string, kind: TemplateKind) {
  await database(env).delete(emailTemplates).where(isShopTemplate(shop, kind))
}

/** Drops a shop's own templates, for Shopify's shop redaction. */
export async function forgetShopTemplates(env: Env, shop: string) {
  await database(env).delete(emailTemplates).where(eq(emailTemplates.shop, shop))
}

/** Renders a template with an email's values. The subject comes out on one line. */
export async function renderTemplate(template: EmailTemplate, values: Record<string, unknown>, currency: string) {
  checkTemplate(template)
  const render = (part: TemplatePart, liquid: Liquid) =>
    liquid.parseAndRender(template[part], values).catch((error: unknown) => {
      throw liquidProblem(part, error)
    })
  const [subject, html] = await Promise.all([
    render("subject", engine(currency)),
    render("html", engine(currency, "escape"))
  ])
  return { subject: subject.replace(/\s+/g, " ").trim(), html }
}
