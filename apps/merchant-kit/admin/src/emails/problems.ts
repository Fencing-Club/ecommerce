// A template's problems, as the Worker reports them, in the editor's words: each under the part it's in, the body's
// with its line. See docs/emails.md.
import { type EmailKind, maxTemplateLength, type TemplatePart, type TemplateProblem } from "../../../shared/emailKinds"
import type { Translate } from "../../../shared/PackPriceTable"

/** A problem in plain words, without its line. */
function problemText(t: Translate, kind: EmailKind, problem: TemplateProblem) {
  const name = problem.name ?? ""
  const key = `emails.editor.problems.${problem.code}`
  switch (problem.code) {
    case "empty":
      return t(`${key}.${problem.part}`)
    case "too-long":
      return t(key, { count: maxTemplateLength })
    case "required":
      return t(`emails.kinds.${kind}.required.${name}`, { tag: `{{ ${name} }}` })
    case "stray-end":
      return t(key, { name, opening: name.replace(/^end/, "") })
    case "unclosed-output":
      return t("emails.editor.problems.unclosed", { open: "{{", close: "}}" })
    case "unclosed-tag":
      return t("emails.editor.problems.unclosed", { open: "{%", close: "%}" })
    case "liquid":
      return t(key, { message: problem.message ?? "" })
    default:
      return t(key, { name })
  }
}

/** A problem as the editor shows it under its part: the body's starts with its line, when Liquid knows it. */
export function problemMessage(t: Translate, kind: EmailKind, problem: TemplateProblem) {
  const text = problemText(t, kind, problem)
  return problem.part === "html" && problem.line
    ? t("emails.editor.problems.atLine", { line: problem.line, text })
    : text
}

/** The problem in one part, if any. */
export const problemIn = (problems: readonly TemplateProblem[], part: TemplatePart) =>
  problems.find((problem) => problem.part === part)
