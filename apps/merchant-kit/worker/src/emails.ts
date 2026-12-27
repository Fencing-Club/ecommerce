// What the email editor needs from each email beyond its template: the data its preview renders with, from made-up
// samples and the shop's own recent data, and the checks a template passes before it's saved or sent. Each kind in
// shared/emailKinds.ts has an entry, so a new email can't be missed. See docs/emails.md.
import { type EmailKind, emailKinds, type TemplateProblem } from "../../shared/emailKinds"
import { mergeEmail } from "./orderMerge/samples"
import { backInStockEmail } from "./restock"
import type { Env } from "./shopify"
import {
  type EmailTemplate,
  missingRequired,
  printedValues,
  renderPart,
  TemplateError,
  templateProblems
} from "./templates"
import { vacationEmail } from "./vacation"

/** The shop's currency for `money`, and its name and owner's address, which test emails go to. */
export type EmailContext = { currency: string; shopName: string; ownerEmail: string; replyTo?: string }

/** The values one email renders with, and who it would go to. */
export type EmailSource = { values: Record<string, unknown>; to: string }

export type EmailKindData = {
  /** Each of the kind's samples by id, with the shop's own details. */
  samples(env: Env, shop: string): Promise<{ context: EmailContext; samples: Record<string, EmailSource> }>
  /** The shop's latest real data to preview with, newest first, each labelled for the preview's list. */
  recent(env: Env, shop: string): Promise<{ id: string; label: string }[]>
  /** One of `recent`'s, or another source the editor can pick, as it is now; null once it's gone. */
  source(env: Env, shop: string, id: string): Promise<{ context: EmailContext; source: EmailSource } | null>
}

export const emailData = {
  "order-merge": mergeEmail,
  "back-in-stock": backInStockEmail,
  vacation: vacationEmail
} satisfies Record<EmailKind, EmailKindData>

/** The data a preview renders with, and its id: the source asked for while it exists, the first sample otherwise. */
export async function previewSource(env: Env, shop: string, kind: EmailKind, id: unknown) {
  const sampleIds: readonly string[] = emailKinds[kind].samples
  if (typeof id === "string" && !sampleIds.includes(id)) {
    const found = await emailData[kind].source(env, shop, id)
    if (found) {
      return { id, ...found }
    }
  }
  const { context, samples } = await emailData[kind].samples(env, shop)
  const chosen = typeof id === "string" && sampleIds.includes(id) ? id : (sampleIds[0] ?? "")
  const source = samples[chosen]
  if (!source) {
    throw new Error(`${kind} has no sample ${chosen}`)
  }
  return { id: chosen, context, source }
}

/**
 * Checks a template is fit to save or send: neither part is empty, it parses, it renders with every sample, and it
 * uses each required variable as it must in each. Throws a TemplateError with one problem per part at most.
 */
export async function checkEmail(env: Env, shop: string, kind: EmailKind, template: EmailTemplate) {
  const problems: TemplateProblem[] = templateProblems(template)
  const broken = new Set(problems.map(({ part }) => part))
  if (broken.size < 2) {
    const { context, samples } = await emailData[kind].samples(env, shop)
    for (const { values } of Object.values(samples)) {
      for (const part of ["subject", "html"] as const) {
        if (broken.has(part)) {
          continue
        }
        try {
          const rendered = await renderPart(template, part, values, context.currency)
          const missing =
            part === "html" && missingRequired(kind, rendered, await printedValues(kind, values, context.currency))
          if (missing) {
            problems.push({ part, code: "required", name: missing })
            broken.add(part)
          }
        } catch (error) {
          if (!(error instanceof TemplateError)) {
            throw error
          }
          problems.push(...error.problems)
          broken.add(part)
        }
      }
    }
  }
  if (problems.length > 0) {
    throw new TemplateError(problems)
  }
}
