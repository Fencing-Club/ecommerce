// Each shop's email templates: a subject and an HTML body, both Liquid, which staff edit in the email editor. A shop
// that never edited one gets the app's default. See docs/emails.md.
import { and, eq } from "drizzle-orm"
import { Liquid, LiquidError } from "liquidjs"
import { readEmailColors, readableColors, storeTemplateColors, resolveTemplateColors } from "../../shared/emailColors"
import {
  type EmailKind,
  emailKinds,
  type EmailVariable,
  isEmailKind,
  maxTemplateLength,
  type TemplatePart,
  type TemplateProblem,
  type TemplateProblemCode,
  variableName
} from "../../shared/emailKinds"
import { database } from "./db"
import { emailTemplates, emailIdentities } from "./db/schema"
import { emailIdentity, brandKey } from "./emailIdentity"
import type { Env } from "./shopify"
import { backInStockTemplate } from "./templates/backInStock"
import {
  refundReceiptTemplate,
  orderMergeTemplate,
  shortMergeTemplate,
  returnsMergeTemplate
} from "./templates/orderMerge"
import { customerTheme, type CustomerTheme } from "./templates/theme"
import { vacationTemplate } from "./templates/vacation"

/** Only subject and HTML are editable. The Worker supplies the current shop's logo for each render. */
export type EmailTemplate = {
  subject: string
  html: string
  logo?: string
  address?: string
  background?: string
  foreground?: string
}

function withBrand(
  template: EmailTemplate,
  profile: Pick<EmailTemplate, "logo" | "address" | "background" | "foreground">
): EmailTemplate {
  const { subject, html } = template
  return {
    subject,
    html,
    ...(profile.logo && html.includes("email_logo") ? { logo: profile.logo.replaceAll("&amp;", "&") } : {}),
    ...(profile.background && profile.foreground && html.includes("email_header_")
      ? { background: profile.background, foreground: profile.foreground }
      : {}),
    ...(profile.address && html.includes("email_address") ? { address: profile.address } : {})
  }
}

export async function editorTemplate(env: Env, shop: string, template: EmailTemplate) {
  if (!/email_(?:logo|address|header_)/.test(template.html)) {
    return template
  }
  return withBrand(template, await emailIdentity(env, shop))
}

/** Each email's default template, which a shop gets until it saves its own. */
const defaultTemplates = {
  "order-merge": orderMergeTemplate,
  "back-in-stock": backInStockTemplate,
  vacation: vacationTemplate
} satisfies Record<EmailKind, (theme: CustomerTheme) => EmailTemplate>

export async function shopDefault(env: Env, shop: string, kind: EmailKind) {
  const identity = await emailIdentity(env, shop)
  return withBrand(defaultTemplates[kind](customerTheme(identity)), identity)
}

export async function refundReceipt(env: Env, shop: string) {
  const identity = await emailIdentity(env, shop)
  return withBrand(refundReceiptTemplate(customerTheme(identity)), identity)
}

export async function emailDefaults(env: Env, shop: string, kind: EmailKind) {
  const identity = await emailIdentity(env, shop)
  const theme = customerTheme(identity)
  const initial = withBrand(defaultTemplates[kind](theme), identity)
  const starters =
    kind === "order-merge"
      ? [initial, withBrand(shortMergeTemplate(theme), identity), withBrand(returnsMergeTemplate(theme), identity)]
      : undefined
  return { default: initial, starters, brandStatus: identity.brandStatus }
}

export type TemplateKind = EmailKind

export const isTemplateKind = isEmailKind

const parts = ["subject", "html"] as const satisfies readonly TemplatePart[]

/** A template the app won't keep, render or send, with what's wrong in each part that has a problem. */
export class TemplateError extends Error {
  constructor(readonly problems: readonly TemplateProblem[]) {
    super(problems.map(({ part, code }) => `${part}: ${code}`).join(", "))
  }

  /** What the editor needs to show the problems. */
  toJSON() {
    return { error: "template", problems: this.problems }
  }
}

/** Another save got there first: the shop's template changed since the editor loaded the version it started from. */
export class TemplateChangedError extends Error {
  constructor(readonly updatedAt: number | null) {
    super("template-changed")
  }
}

/** Liquid's words for its mistakes, and the problem each one is. The first that matches wins. */
const liquidMistakes: readonly [RegExp, TemplateProblemCode][] = [
  [/^undefined variable: (\S+)/, "unknown-variable"],
  [/^undefined filter: (\S+)/, "unknown-filter"],
  [/^tag "(end\w+)" not found/, "stray-end"],
  [/^tag "(\w+)" not found/, "unknown-tag"],
  [/^tag \{%-?\s*(\w+)/, "unclosed-block"],
  [/^(raw) "/, "unclosed-block"],
  [/^output "\{\{/, "unclosed-output"],
  [/^tag "\{%/, "unclosed-tag"]
]

/** A Liquid error as a problem in one part, with its position when Liquid knows it. */
function liquidProblem(part: TemplatePart, error: unknown): TemplateProblem {
  if (!LiquidError.is(error)) {
    return { part, code: "liquid", message: error instanceof Error ? error.message : String(error) }
  }
  const [line, column] = error.token.getPosition()
  const position = line !== undefined && column !== undefined ? { line, column } : {}
  const message = error.message.replace(/, line:\d+, col:\d+$/, "")
  for (const [pattern, code] of liquidMistakes) {
    const match = pattern.exec(message)
    if (match) {
      return { part, code, ...position, ...(match[1] ? { name: match[1] } : {}) }
    }
  }
  return { part, code: "liquid", ...position, message }
}

/**
 * The Liquid engine for one shop's email. Templates are staff-written, so rendering is capped in time and memory, and
 * a variable or filter the email doesn't have is an error rather than nothing. The body's output is HTML-escaped unless
 * a template asks for `| raw`, so a product title can't break the markup. `money` formats an amount in cents in the
 * shop's currency, as Shopify's own templates expect.
 */
function engine(currency: string, outputEscape?: "escape", locale: unknown = "en") {
  const liquid = new Liquid({
    ownPropertyOnly: true,
    strictFilters: true,
    strictVariables: true,
    renderLimit: 1000,
    memoryLimit: 10_000_000,
    parseLimit: 1e6,
    // Dates print as they're written, such as 2026-12-24 as December 24, wherever the template renders.
    timezoneOffset: 0,
    outputEscape
  })
  let format: Intl.NumberFormat | undefined
  if (/^[A-Z]{3}$/.test(currency) && Intl.supportedValuesOf("currency").includes(currency)) {
    try {
      format = new Intl.NumberFormat(typeof locale === "string" ? locale : "en", { style: "currency", currency })
    } catch {
      format = new Intl.NumberFormat("en", { style: "currency", currency })
    }
  }
  liquid.registerFilter("money", (cents: unknown) =>
    typeof cents === "number" && Number.isFinite(cents) && format ? format.format(cents / 100) : ""
  )
  return liquid
}

/** What's wrong with a template before it renders: an empty part, a template too long to keep, or Liquid that won't parse. */
export function templateProblems(template: EmailTemplate): TemplateProblem[] {
  const tooLong = template.subject.length + template.html.length > maxTemplateLength
  const liquid = engine("USD")
  return parts.flatMap((part): TemplateProblem[] => {
    if (!template[part].trim()) {
      return [{ part, code: "empty" }]
    }
    if (tooLong) {
      return part === "html" ? [{ part, code: "too-long" }] : []
    }
    if (part === "html") {
      const colors = readEmailColors(template.html)
      if (colors && (!readableColors(colors.light) || !readableColors(colors.dark))) {
        return [{ part, code: "contrast" }]
      }
    }
    try {
      liquid.parse(template[part])
      return []
    } catch (error) {
      return [liquidProblem(part, error)]
    }
  })
}

/** Throws a TemplateError for a template with problems before it renders. */
export function checkTemplate(template: EmailTemplate) {
  const problems = templateProblems(template)
  if (problems.length > 0) {
    throw new TemplateError(problems)
  }
}

/** Renders one part of a template, or throws its problem. The subject comes out on one line. */
export async function renderPart(
  template: EmailTemplate,
  part: TemplatePart,
  values: Record<string, unknown>,
  currency: string
) {
  try {
    const rendered = await engine(currency, part === "html" ? "escape" : undefined, values.locale).parseAndRender(
      template[part],
      {
        ...values,
        email_logo: template.logo ?? null,
        email_address: template.address ?? null,
        email_header_background: template.background ?? "#000000",
        email_header_text: template.foreground ?? "#ffffff",
        email_year: new Date().getUTCFullYear()
      }
    )
    return part === "subject" ? rendered.replace(/\s+/g, " ").trim() : rendered
  } catch (error) {
    throw new TemplateError([liquidProblem(part, error)])
  }
}

/**
 * Renders a template with an email's values, or throws every part's problem. An empty part renders empty: only saving
 * and sending need both.
 */
export async function renderTemplate(template: EmailTemplate, values: Record<string, unknown>, currency: string) {
  const problems = templateProblems(template).filter(({ code }) => code !== "empty")
  const broken = new Set(problems.map(({ part }) => part))
  const [subject, html] = await Promise.allSettled(
    parts.map(async (part) => (broken.has(part) ? "" : renderPart(template, part, values, currency)))
  )
  for (const result of [subject, html]) {
    if (result?.status === "rejected") {
      if (!(result.reason instanceof TemplateError)) {
        throw result.reason
      }
      problems.push(...result.reason.problems)
    }
  }
  if (problems.length > 0 || subject?.status !== "fulfilled" || html?.status !== "fulfilled") {
    throw new TemplateError(problems.toSorted((one, other) => parts.indexOf(one.part) - parts.indexOf(other.part)))
  }
  return { subject: subject.value, html: html.value }
}

/** What each of an email's variables prints with its values, as the editor lists them. One that won't print is empty. */
export async function printedValues(kind: EmailKind, values: Record<string, unknown>, currency: string) {
  const liquid = engine(currency)
  const printed = await Promise.all(
    emailKinds[kind].variables.map(async ({ expression }) => {
      const text: unknown = await liquid.parseAndRender(`{{ ${expression} }}`, values).catch(() => "")
      return [expression, String(text)] as const
    })
  )
  return Object.fromEntries(printed)
}

/** Text as Liquid's `escape` filter writes it into the body. */
const escapeHtml = (text: string) =>
  text.replace(
    /[&<>"']/g,
    (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&#34;", "'": "&#39;" })[character] ?? character
  )

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

/**
 * The first required variable a rendered body leaves out, given what each variable printed: a link that isn't some
 * link's address, or a shown variable that isn't in the email. An HTML comment doesn't count.
 */
export function missingRequired(kind: EmailKind, html: string, printed: Readonly<Record<string, string>>) {
  const shown = html.replace(/<!--[\s\S]*?-->/g, "")
  const variables: readonly EmailVariable[] = emailKinds[kind].variables
  const missing = variables.find(({ expression, required }) => {
    const value = printed[expression]
    if (!required || !value) {
      return false
    }
    const escaped = escapeHtml(value)
    return required === "link"
      ? !new RegExp(`href\\s*=\\s*(["'])${escapeRegExp(escaped)}\\1`, "i").test(shown)
      : !shown.includes(escaped)
  })
  return missing && variableName(missing.expression)
}

const entities: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  zwnj: ""
}

/** A character entity such as `&amp;` or `&#8217;` as its character. One the app doesn't know stays as it is. */
function decodeEntity(entity: string, name: string) {
  if (!name.startsWith("#")) {
    return entities[name.toLowerCase()] ?? entity
  }
  const hex = name[1] === "x" || name[1] === "X"
  const code = hex ? Number.parseInt(name.slice(2), 16) : Number(name.slice(1))
  return Number.isSafeInteger(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : entity
}

/** The start of an email's text, as an inbox shows it under the subject. */
export function inboxSnippet(html: string, length = 140) {
  const text = html
    .replace(/<head[\s\S]*?<\/head>/gi, " ")
    .replace(/<(style|script|title)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, decodeEntity)
    .replace(/[\s​-‍⁠﻿]+/g, " ")
    .trim()
  return text.length > length ? `${text.slice(0, length).replace(/\s+\S*$/, "")}…` : text
}

export const sameTemplate = (one: EmailTemplate, other: EmailTemplate) =>
  one.subject === other.subject && one.html === other.html

const isShopTemplate = (shop: string, kind: TemplateKind) =>
  and(eq(emailTemplates.shop, shop), eq(emailTemplates.kind, kind))

/** The shop's template for an email, whether it's the shop's own, and when the shop saved it; null for the default. */
export async function shopTemplate(env: Env, shop: string, kind: TemplateKind, initial?: EmailTemplate) {
  const stored = await database(env)
    .select({ subject: emailTemplates.subject, html: emailTemplates.html, updatedAt: emailTemplates.updatedAt })
    .from(emailTemplates)
    .where(isShopTemplate(shop, kind))
    .get()

  if (!stored) {
    return { template: initial ?? (await shopDefault(env, shop, kind)), custom: false, updatedAt: null }
  }
  // A blank stored body means the merchant changed only the subject.
  // Rebuild that body from the current profile and default, including links and colors.
  let template: EmailTemplate
  if (!stored.html) {
    template = { ...(initial ?? (await shopDefault(env, shop, kind))), subject: stored.subject }
  } else {
    const defaults = initial ?? (await shopDefault(env, shop, kind))
    const custom = { subject: stored.subject, html: resolveTemplateColors(stored.html, defaults.html) }
    template = withBrand(custom, defaults)
  }
  return { template, custom: true, updatedAt: stored.updatedAt.getTime() }
}

/**
 * Keeps the shop's version of an email, or goes back to the default when it matches it, so the shop gets the app's
 * later changes to the default. `base` is when the shop saved the version the editor started from, null for the
 * default. When another save got there since, it throws TemplateChangedError with that save's time, which the editor
 * can save over.
 */
export async function saveTemplate(
  env: Env,
  shop: string,
  kind: TemplateKind,
  template: EmailTemplate,
  base: number | null,
  now = Date.now()
) {
  checkTemplate(template)
  const initial = await shopDefault(env, shop, kind)
  const current = await shopTemplate(env, shop, kind, initial)
  if (current.updatedAt !== base) {
    throw new TemplateChangedError(current.updatedAt)
  }
  const db = database(env)
  if (sameTemplate(template, initial)) {
    await db.delete(emailTemplates).where(isShopTemplate(shop, kind))
    return { custom: false, updatedAt: null }
  }
  const values = {
    subject: template.subject,
    html: template.html === initial.html ? "" : storeTemplateColors(template.html, initial.html),
    updatedAt: new Date(now)
  }
  await db
    .insert(emailTemplates)
    .values({ shop, kind, ...values })
    .onConflictDoUpdate({ target: [emailTemplates.shop, emailTemplates.kind], set: values })
  return { custom: true, updatedAt: now }
}

/** Drops a shop's own templates, for Shopify's shop redaction. */
export async function forgetShopTemplates(env: Env, shop: string) {
  const kind = env.app?.feature
  if (kind && !isEmailKind(kind)) {
    return
  }
  await database(env)
    .delete(emailTemplates)
    .where(kind ? isShopTemplate(shop, kind) : eq(emailTemplates.shop, shop))
}

export async function forgetBranding(env: Env, shop: string) {
  await env.TOKENS.delete(brandKey(shop))
  await database(env).delete(emailIdentities).where(eq(emailIdentities.shop, shop))
}
