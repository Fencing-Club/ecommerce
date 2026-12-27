// The emails the editor edits: shared/emailKinds.ts, plus what only the admin needs, which is the page each email
// belongs to, where the editor's back arrow goes, and whether staff can pick a product to preview it with. Each kind's
// words are in locales/en.default.json under `emails.kinds.<kind>`. See docs/emails.md.
import { type EmailKind, emailKinds, type EmailVariable, isEmailKind, variableName } from "../../../shared/emailKinds"

export type EditorKind = {
  kind: EmailKind
  variables: readonly EmailVariable[]
  samples: readonly string[]
  /** The path of the page the email belongs to. */
  back: string
  /** What else staff can preview the email with, beyond its samples and recent data. */
  pick: "variant" | null
}

const adminKinds = {
  "order-merge": { back: "/order-merge", pick: null },
  "back-in-stock": { back: "/back-in-stock", pick: "variant" },
  vacation: { back: "/vacation", pick: null }
} satisfies Record<EmailKind, Pick<EditorKind, "back" | "pick">>

export function findEmailKind(kind: string | undefined): EditorKind | undefined {
  return kind !== undefined && isEmailKind(kind) ? { kind, ...emailKinds[kind], ...adminKinds[kind] } : undefined
}

/** What Insert puts in a template for a variable. */
export const variableInsert = ({ expression }: EmailVariable) => `{{ ${expression} }}`

/** The translation key under an email's own words for one of its variables, such as `variables.product.title`. */
export const variableKey = (kind: EmailKind, group: "variables" | "required", { expression }: EmailVariable) =>
  `emails.kinds.${kind}.${group}.${variableName(expression)}`
