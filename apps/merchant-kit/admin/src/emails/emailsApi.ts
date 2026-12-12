// The Emails pages' calls to the app's Worker: an email's template, saving and resetting it, previewing a draft and
// sending it as a test. See docs/emails.md.
import type { AdminApi } from "../adminApi"
import { callWorker, sendJson, WorkerError, workerJson } from "../workerApi"

export type EmailTemplate = { subject: string; html: string }

export type LoadedTemplate = {
  template: EmailTemplate
  /** Whether the shop saved its own, rather than using the app's default. */
  custom: boolean
  default: EmailTemplate
  /** Whether the shop has a verified sending domain, which emails and tests need. */
  canSend: boolean
}

export type Rendered = EmailTemplate & { from: string | null }

/** A template the Worker won't keep or can't render, with where the problem is when Liquid knows. */
export type TemplateProblem = {
  error: "liquid" | "too-long"
  part?: "subject" | "html"
  line?: number
  column?: number
  message: string
}

export class TemplateProblemError extends Error {
  constructor(readonly problem: TemplateProblem) {
    super(problem.message)
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null

const isTemplateProblem = (value: unknown): value is TemplateProblem =>
  isRecord(value) && (value.error === "liquid" || value.error === "too-long") && typeof value.message === "string"

/** Calls the Worker about an email, and turns its word on a broken template into a TemplateProblemError. */
async function templateCall<Answer>(call: () => Promise<Answer>) {
  try {
    return await call()
  } catch (error) {
    if (error instanceof WorkerError && isTemplateProblem(error.answer)) {
      throw new TemplateProblemError(error.answer)
    }
    throw error
  }
}

const path = (kind: string, action = "") => `/api/templates/${encodeURIComponent(kind)}${action && `/${action}`}`

export const loadTemplate = (api: AdminApi, kind: string) => workerJson<LoadedTemplate>(api, path(kind))

export async function saveTemplate(api: AdminApi, kind: string, template: EmailTemplate) {
  await templateCall(() => callWorker(api, path(kind), sendJson("PUT", template)))
}

export async function resetTemplate(api: AdminApi, kind: string) {
  await callWorker(api, path(kind), { method: "DELETE" })
}

/** A draft rendered with the variant staff picked, or with sample values. */
export const previewTemplate = (
  api: AdminApi,
  kind: string,
  draft: EmailTemplate,
  variantId: string | undefined,
  signal: AbortSignal
) =>
  templateCall(() =>
    workerJson<Rendered>(api, path(kind, "preview"), sendJson("POST", { ...draft, variantId }, signal))
  )

/** Sends a draft to the shop owner's address, which comes back. */
export const sendTestEmail = (api: AdminApi, kind: string, draft: EmailTemplate, variantId: string | undefined) =>
  templateCall(() => workerJson<{ to: string }>(api, path(kind, "test"), sendJson("POST", { ...draft, variantId })))
