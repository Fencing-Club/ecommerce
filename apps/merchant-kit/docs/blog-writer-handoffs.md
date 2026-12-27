# Blog Writer prompt handoffs

Each Langfuse chat template reads named, JSON-encoded inputs. The Worker checks their names
before charging the call budget. Missing keys, extra populated keys and unsupported placeholders
stop the request. A field inside `brief` is a separate contract. A template can mention a nested
field in prose without ever receiving it. Test these fields at their producer and consumer together.

## What the model needs

| Stage | Context and handoff |
| --- | --- |
| Import | `cleanup/blocks` receives numbered blocks. Keep original text from accepted ranges. Archive and embed the clean article for the installation. |
| Discover | `planning/discover` sees archive titles, prior coverage and enabled search and catalog signals. `planning/candidates` receives the priorities, brief, evidence, coverage and count. A supplied topic goes through `topic-ideas`. A merchant’s explicit audience takes precedence. |
| Choose | Screen for duplicates before `planning/assess`. Give it the locale, remaining choices, destinations and sources. The Worker validates the scorecards and applies the frozen weights. Carry the question, matching term, sources, link purposes and writing preferences into the editable brief. A refresh uses one published article and query. |
| Develop | `planning/library` selects comparable passages. `planning/angles` and `planning/pitch` keep the original question, reader, form and supplied outline separate from the proposed angle. A pitch may decline. |
| Research | `research/questions` needs the topic, question, audience, purpose, format, keywords, date, angle and promise. Only public queries go to search. `research/select` maps candidates to verified passages. `planning/synthesis` connects evidence to claims, gaps, possible store examples and one optional follow-up. |
| Plan | `outline` receives evidence, gaps, the supplied outline and any prior feedback. `planning/review` checks the plan against the original task and available support. Both use the same supported body tags as the writer. |
| Write | `draft` uses the approved plan. `review/claims` checks support and `review/writing` applies the pinned writing skill. With imported evidence, `review/comparison` checks what the draft adds beyond the strongest passage. Its concrete recommendation goes to `planning/reader` and `polish` alongside available feedback. Review the revision independently. |
| Evaluate | `review/answer` sees the original intent, visible body and eligible evidence only. The [selected graders](blog-writer-pipeline.md#coverage-and-replay) also need the public title, excerpt, style and reference material. Exclude private planning decisions, earlier drafts, critiques and previous scores from their inputs. Keep the complete authoring run in private storage. |
| Link | `recommendations/commercial-crosslinks` and `recommendations/further-reading` see different candidate sets. Each returns an ID, short clickable phrase, exact surrounding context and benefit. Grade each independently. For automatic insertion, `review/links` sees only placements that passed individual grading and the full set of alternative destinations. |
| Edit | `editing/rewrite-title` receives the title, brief and instruction. `editing/rewrite-passage` also needs the selection, surrounding text and sources. Apply the narrower writing checks to these edits. |

## Boundaries to preserve

- `brief.asOf` is the job’s UTC date. It says when the job started. Source dates still determine whether a
  time-sensitive claim has support. `brief.reader` is null if unspecified. Do not invent a persona.
- `coverage` is the merchant’s existing work. An external article on the same question is useful
  research. Keep unselected candidates, background, and inferred synthesis out of factual support.
- Candidate IDs have meaning only within their own input. Resolve them against saved records and
  verify the quoted text. Never accept a model-supplied link destination.
- Keep claims, unanswered questions and internal critiques in the authoring record. Only the title,
  body and excerpt go to article graders as output. The comparison uses the same visible fields.
- Keep the first valid grade for each check. Request only the missing checks once all outstanding
  evaluators returned unusable replies or timed out. Keep both raw observations for replay.
- A second research question can use a different page from the same authority. Each question gets
  at most one page per host. Skip duplicate URLs and previously considered passages before applying this limit.
  A signed web excerpt can include matching table rows with their column labels and adjacent captions.
  When matches span up to four rows, keep the intervening rows so the writer can see the order of
  categories. Mark gaps with `[rows omitted]` when the span is longer or space runs out. Reserve space
  for other matching tables before filling gaps. The signed excerpt stays within 1,800 characters.
- `benchmark/fixtures` and `benchmark/paired` are for experiments. `cleanup/quality`,
  `cleanup/editorial-fit` and `cleanup/verify` are for import assessment. The archived `clean-content`
  prompt is outside the Worker path. None of these six should receive a merchant’s editorial notes.

For prompt versions, scoring and replay, see [the writing pipeline](blog-writer-pipeline.md).
