import type { FormatChoice, PostFormat } from "../../../shared/blogWriter"
import { isPostFormat } from "../../../shared/blogWriter"
import { ensure } from "./storage"

const guidance: Record<PostFormat, [string, string]> = {
  any: [
    "Choose a form that serves the subject, voice and audience. Let the brief guide the reader experience.",
    "Judge the piece by its own purpose and chosen form. Avoid imposing a default template."
  ],
  "how-to": [
    "Lead the reader from a clear starting point to a result. Mention prerequisites where needed.",
    "Can this reader follow the sequence, including any conditions, and tell when it worked?"
  ],
  "buying-guide": [
    "Start with the buyer's decision. Give a practical check that changes the recommendation. Explain when keeping what they own or spending less makes sense. Where a store item genuinely helps, name it beside the reason to choose it. Ground price, availability and experience claims in supplied evidence.",
    "Can the reader choose, defer or rule out an option for a concrete reason? Flag unsupported testing or current offers, and recommendations disconnected from the reader's needs."
  ],
  comparison: [
    "Compare equivalent configurations on the same criteria. Show which constraint changes the choice, including when the options tie. Distinguish sourced specifications, observed results and unknowns. Use a compact table only when it aids the decision.",
    "Can a reader explain when each option wins? Check comparable quantities, price differences and assumptions. Flag invented hands-on experience and claims that specifications prove performance."
  ],
  "best-list": [
    "Define the audience and selection basis. Give a defensible reason for each inclusion.",
    "Does each pick earn its place without invented testing, ranking or endorsements?"
  ],
  "problem-solution": [
    "Explain a recognizable problem and match possible causes to proportionate remedies.",
    "Are diagnosis, uncertainty, remedies and their limits clear?"
  ],
  explainer: [
    "Build a clear mental model of the subject in language the intended reader understands.",
    "Does the explanation connect the ideas accurately without oversimplifying them?"
  ],
  "care-guide": [
    "Use the relevant care instructions. Preserve material, model and use restrictions.",
    "Does each care recommendation apply to this item and respect its actual instructions?"
  ],
  "sizing-guide": [
    "Use the relevant model, measurement method, units and size scale. Explain how to check the fit and what to do between sizes where evidence permits. Leave unsupported conversions open.",
    "Can readers identify the right scale, take a measurement and check the result? Flag unsupported conversions or guarantees."
  ],
  checklist: [
    "Group concrete checks by when or why they matter. Separate essentials from optional items.",
    "Can readers scan and mark each item with little ambiguity?"
  ],
  "beginner-guide": [
    "Meet newcomers at their starting point. Explain unfamiliar terms and include a manageable first step.",
    "Is the entry point clear without assumed expertise or unnecessary complexity?"
  ],
  "advanced-guide": [
    "Respect prior knowledge. Explore the mechanisms, exceptions or decisions that merit deeper treatment.",
    "Does the work give experienced readers precise, supported insight beyond the basics?"
  ],
  faq: [
    "Address distinct reader questions with clear, self-contained answers.",
    "Does each answer address its question directly without repetition or invented policies?"
  ],
  "trend-update": [
    "Anchor the change in time and context. Separate reporting from interpretation.",
    "Are dates and sources clear, and is the scale of the change justified?"
  ],
  "seasonal-guide": [
    "Make timing and context useful for this occasion and audience.",
    "Does the advice depend meaningfully on the occasion without assuming a location or season?"
  ],
  "gift-guide": [
    "Curate around recipients, interests and real constraints. Explain the fit of each suggestion.",
    "Is the selection helpful for this recipient without stereotypes or unsupported availability claims?"
  ],
  "research-post": [
    "Present the question, evidence, method, limitations and interpretation in proportion to the findings.",
    "Do comparisons, denominators, dates and conclusions hold up? Is uncertainty visible?"
  ],
  announcement: [
    "Convey the news, who it affects and relevant details without manufacturing urgency.",
    "Will the intended audience understand the change, timing and any necessary action?"
  ],
  profile: [
    "Reveal the subject through sourced details, context and attributed voices. Let the reader discover what matters.",
    "Are scenes and characterizations supported? Does the portrait show what distinguishes this subject?"
  ],
  interview: [
    "Respect the supplied conversation and the requested presentation. Keep speakers clear and quotes exact.",
    "Do the voices and attributions match the source, with no fabricated exchanges or changes in meaning?"
  ],
  essay: [
    "Develop a point of view in a distinctive voice. Distinguish judgments from the facts they rest on.",
    "Does the argument or reflection develop convincingly and treat evidence and opposing views fairly?"
  ],
  story: [
    "Build a narrative through particular moments and an intentional perspective. Preserve the boundary between documented events and fiction.",
    "Does the progression feel earned and remain honest about whose experiences these are?"
  ],
  custom: [
    "Follow the form, constraints and intended effect in the supplied format description.",
    "Check the requested form and effect directly. Do not add conventional requirements from another genre."
  ]
}
export function formatChoice(value: Record<string, unknown>): FormatChoice {
  const format = value.format === undefined ? "any" : value.format
  ensure(isPostFormat(format))
  if (format !== "custom") {
    return { format }
  }
  const description = value.customFormat
  ensure(typeof description === "string" && description.trim() && description.length <= 500, "customFormat")
  return { format, customFormat: description.trim() }
}
export function editorialFormat(choice?: FormatChoice) {
  const type = choice?.format ?? "any"
  const [writing, review] = guidance[type]
  return type === "custom" ? { type, description: choice?.customFormat, writing, review } : { type, writing, review }
}
