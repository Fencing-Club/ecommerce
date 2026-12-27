import type { ColorPair } from "../../../shared/emailColors"
import type { TemplateProblem } from "../../../shared/emailKinds"
// The email editor's calls to the app's Worker: an email's template, saving it, previewing a draft and sending it as a
// test, and the shop's recent data to preview with. See docs/emails.md.
import { isObject } from "../../../shared/valueGuards"
import type { AdminApi } from "../adminApi"
import { sendJson, WorkerError, workerJson } from "../workerApi"

export type EmailTemplate = { subject: string; html: string }

export type LoadedTemplate = {
  template: EmailTemplate
  /** Whether the shop saved its own, rather than using the app's default. */
  custom: boolean
  /** When the shop saved it, which a save names so it can't replace a later one unseen; null for the default. */
  updatedAt: number | null
  starters?: EmailTemplate[]
  brandStatus?: { logo: string; colors: string; palette: ColorPair[] }
  default: EmailTemplate
}

export type Rendered = EmailTemplate & {
  /** The From header: the shop's verified domain, or the app's address until it has one. */
  replyTo?: string
  testRecipient?: string
  from: string
  to: string
  /** The data it rendered with, which is the first sample once what was asked for is gone. */
  source: string
  /** What each variable printed, by its expression. */
  printed: Readonly<Record<string, string>>
  /** The start of the email's text, as an inbox shows it. */
  snippet: string
}

/** Recent real data to preview with, labelled for the list. */
export type RecentSource = { id: string; label: string }

/** A template the Worker won't save, render or send, with its problems. */
export class TemplateProblemsError extends Error {
  constructor(readonly problems: readonly TemplateProblem[]) {
    super("template")
  }
}

/** Another save got there first. `updatedAt` is that save's, which the next save names to replace it. */
export class TemplateChangedError extends Error {
  constructor(readonly updatedAt: number | null) {
    super("changed")
  }
}

const isProblems = (value: unknown): value is { problems: TemplateProblem[] } =>
  isObject(value) && value.error === "template" && Array.isArray(value.problems)

const isChanged = (value: unknown): value is { updatedAt: number | null } =>
  isObject(value) && value.error === "changed" && (value.updatedAt === null || typeof value.updatedAt === "number")

/** Calls the Worker about an email, and turns its word on a template into the errors above. */
async function templateCall<Answer>(call: () => Promise<Answer>) {
  try {
    return await call()
  } catch (error) {
    if (error instanceof WorkerError && isProblems(error.answer)) {
      throw new TemplateProblemsError(error.answer.problems)
    }
    if (error instanceof WorkerError && isChanged(error.answer)) {
      throw new TemplateChangedError(error.answer.updatedAt)
    }
    throw error
  }
}

const path = (kind: string, action = "") => `/api/templates/${encodeURIComponent(kind)}${action && `/${action}`}`

export const loadTemplate = (api: AdminApi, kind: string) => workerJson<LoadedTemplate>(api, path(kind))

export const loadRecent = async (api: AdminApi, kind: string) =>
  (await workerJson<{ recent: RecentSource[] }>(api, path(kind, "recent"))).recent

/** Saves a draft over the version saved at `updatedAt`, and gives whether it's the shop's own and when it was saved. */
export const saveTemplate = (api: AdminApi, kind: string, draft: EmailTemplate, updatedAt: number | null) =>
  templateCall(() =>
    workerJson<{ custom: boolean; updatedAt: number | null }>(api, path(kind), sendJson("PUT", { ...draft, updatedAt }))
  )

/** A draft rendered with the data staff chose: a sample's id, or one of the recent data's. */
export const previewTemplate = (
  api: AdminApi,
  kind: string,
  draft: EmailTemplate,
  source: string,
  signal?: AbortSignal
) =>
  templateCall(() => workerJson<Rendered>(api, path(kind, "preview"), sendJson("POST", { ...draft, source }, signal)))

/** Sends a draft to the shop owner's address, which comes back. */
export const sendTestEmail = (
  api: AdminApi,
  kind: string,
  draft: EmailTemplate,
  source: string,
  testRecipient: string
) =>
  templateCall(() =>
    workerJson<{ to: string }>(api, path(kind, "test"), sendJson("POST", { ...draft, source, testRecipient }))
  )
