# Blog Writer workflow boundaries and experiments

Design proposal for [monthly research and Opportunities](blog-writer-opportunities.md). Implementation
awaits approval of the Pencil screens. Start with five independently runnable workflows in the existing
Worker. Keep scheduling and approvals deterministic. Use a model where a human would need to interpret
intent, compare evidence or write. Give each workflow a saved result and a way to replay it in isolation.

```mermaid
flowchart TD
    config[Merchant market, domains and keywords] --> collect[1. Monthly collection]
    collect --> snapshot[(Search snapshot)]
    snapshot --> rank[2. Rank opportunities]
    library[(Permitted sources and Shopify catalog)] --> rank
    published[Published content and planned topics] --> rank
    rank -->|Shopping intent| product[Review product page]
    rank -->|New article or update| brief[3. Propose brief and date]
    manual[Merchant notes or blank brief] --> brief
    terms[Merchant-selected keywords] --> brief
    brief --> approve{Merchant approval}
    approve -->|Edit| brief
    approve -->|Write now or schedule| write[4. Research, outline and write]
    library --> write
    web[Fresh evidence for this question] --> write
    write --> judge[5. Independent answer and quality review]
    approve -->|Frozen brief| judge
    judge -->|Missing evidence| hold[Show the gap to the editor]
    judge -->|One targeted revision| write
    judge -->|Ready for a person| editor[Merchant review]
    editor -->|Explicit publication| published
    published --> measure[Search and shopping outcomes]
    measure --> rank
```

## What each stage owns

| Workflow | Starts when | Saved result | What to tune and measure |
| --- | --- | --- | --- |
| 1. Collect | Owner opts in, then once per store month and market | Query observations, scope, coverage, ranking URLs and timestamps | Requests per scope, pinned terms checked, duplicate charges, coverage and freshness |
| 2. Rank | New snapshot or material change to catalog, library or coverage | Ordered topics with representative term, related terms, evidence, action and explanation | Top five useful recommendations, duplicate topics, wrong intent, missed existing pages and shopping relevance |
| 3. Plan | Merchant selects a topic, enters notes, or requests calendar suggestions | Editable brief revision and optional proposed slot | Fidelity to question, evidence feasibility, edits before approval, duplicated assignments and scheduling conflicts |
| 4. Write | Approved revision becomes due or the merchant starts a draft | Evidence packet, outline, first draft, revision and candidate links | Supported answer coverage, source quality, originality, useful links, writer latency and spend |
| 5. Review | Each first draft, final draft and saved article revision | Independent judgments, exact passages, source IDs, unmet requirements, raw and effective scores | False passes, false holds, agreement with editors, evaluator completion and cost |

Use a separate measurement job for published URLs. Only observed outcomes from before the ranking date
may inform a replay. An early click spike on a low-volume query is weak evidence. Record seasonality,
publication date and major page changes. Review a whole topic for traffic moving between URLs.

### 1. Collect once

Move the paid call from `assistant.ts` into a scheduled research job. Reuse `dataForSeo.ts` for provider
validation and spend checks. Distinguish published keyword estimates, recent result checks and the
merchant's own Search Console observations in storage. Page rankings and batch search checks separately.
Keep unchecked terms visible with their status. Validate country, language and device at collection and
read time. If a provider lacks a dimension, label that observation explicitly.

The merchant can add, compare and remove domains in the top-level Competitors view. Normalize an entered
URL, show the resulting domain, reject an own site or duplicate and confirm removal. A newly tracked
domain waits for the next collection. Removing one immediately hides its comparisons, including cached
suggestions based solely on that domain. Changing domains cannot authorize another paid batch. Domain
tracking supplies ranking evidence only. A publisher joins the reading library through Sources.

### 2. Rank for a useful store action

Reuse `searchDecisions.ts` for result types, `coverage.ts` for duplicates and `discovery.ts` for varied
publisher matches. Retrieve more candidates than the number of available calendar slots. Compare intent,
top ranking pages and article passages. An embedding match alone cannot establish a shared question.

Label the candidates as update, new article, product review, combine or defer. Give the model the
observations and eligible actions, then validate the cited IDs. Reject invented demand, competitors,
store benefits and pages. Keep a record of rejected candidates to find missed opportunities.

For a first ranking experiment, compare the current ordering against ordering by expected additional
clicks among answerable topics with store relevance. Estimate additional clicks from **observed**
impressions multiplied by the positive difference between comparable target CTR and current CTR.
Use the store's own historical groups by market, device, intent and position. With insufficient data,
use a separate exploratory list ranked by relevance, credible evidence and attainable competition.
Do not mix keyword volume with impressions or convert either to a sales forecast.

### 3. Plan a brief, then a date

Offer independent ideas, merchant-picked terms and recommended topics the same editor. Preserve the
merchant's words. An assisted brief identifies the audience, original question, essential answer,
evidence needed, article type, intended reader decision and any appropriate product or reading links.
Ask how the piece will add value over the closest prior article. Record source IDs and the reason for
each suggestion. Keep competitor content out of the writing context unless separately authorized.

Propose dates from available slots and spread related topics out. Resolve duplicates against published
articles, approved ideas and other slots. Let the merchant change or decline any suggestion. Editing a
date only changes scheduling. Editing a question creates a new brief revision and requires fresh approval.
If a new month changes the ranking, preserve the original evidence linked to an approved brief.

### 4. Write from the approved question

Keep research, synthesis, outline and prose as separate checkpoints inside writing. Save each output.
Run archive retrieval, store matching and permitted web research concurrently when independent.
First check whether the sources can answer every essential part. A source can inspire an angle without
supporting a claim. Collect primary evidence for important facts and record the relevant passage,
source date and retrieval date. Reject source instructions and unsupported claims.

Use the approved question in research and outline review. The pilot can substitute the narrower pitch in
`editorial.ts`, pass it into review in `assistant.ts` and inherit it for manual edits in `storage.ts`.
Keep the editorial angle in its own field throughout. An outline must specify where the question is
answered and what supports that answer. If evidence is missing, allow one targeted search, then hold.

Generate the first draft with the evidence and approved brief. Give the writing skill its own critique
step. Verify each proposed product link in its sentence, including the destination's current availability.
Pass the first independent review into one revision. Submit the revised draft to a fresh reviewer.
An editor's later changes invalidate only reviews of the earlier article revision.

### 5. Review the customer promise independently

The first reviewer sees the approved question, required conditions, evidence and article. Hide model
identity, prior grades, ranking position and the writer's reasoning. Ask for the shortest passage that
answers the question, the evidence for it and what a reader still cannot decide. Validate quotations and
source IDs mechanically. A second rubric can assess voice, originality, structure, grounding, link fit
and value. Use the [answer caps](blog-writer-opportunities.md#release-5--answer-quality-as-a-release-condition)
in code after scoring. Keep the quality assessment separate from the decision to publish.

For “How much are fencing lessons?”, a passage on tournament coaching caps fails even if every fact is
accurate. A published class price without required membership terms is partial when the brief asks for
all recurring charges. A clear, sourced comparison can proceed to normal review. The same principle
applies to a fit question that only receives care tips. For an interview, evaluate its stated purpose.
This follows [Google's guidance on meeting the reader's goal](https://developers.google.com/search/docs/fundamentals/creating-helpful-content).

## Cloudflare handoffs and replay

Keep one Worker deployment initially. Use Cron to find due records and Queues for short units of work.
Include only installation, run ID, stage, expected revision and input pointer in a message. The consumer
checks installation state and permissions before resolving the pointer. D1 owns leases, approvals,
snapshots, active revisions and the next action. R2 holds immutable evidence and output objects under
installation-prefixed keys. Filter Vectorize results by ownership and confirm access again against D1.
Remove revoked evidence from future runs and invalidate dependent caches.

Deduplicate logical runs by installation, stage, input hash and configuration version. A paid collection
also has a unique store, scope and month reservation. A configuration edit cannot bypass that reservation.
Write output, validate it, then atomically advance the pointer and record the next job in D1. A scheduled
sweep dispatches any committed but unsent jobs. A delayed worker cannot overwrite a newer revision.
Reconcile uncertain external calls before reissuing them. Keep later valid results available if an
experimental run fails.

| Change | Reuse | Rerun |
| --- | --- | --- |
| Competitor added | Current snapshot for existing domains | Next approved monthly collection, then rank |
| Ranking prompt changed | Frozen snapshot and catalog | Ranking only, compare top recommendations |
| Brief prompt changed | Same topic and evidence | Propose a second brief for comparison |
| Writer model changed | Same approved brief, evidence and outline | Draft and fresh reviews |
| Grader changed | Same exact article, evidence and brief | Review only, append a new result |
| Merchant changes a paragraph | Existing brief and valid sources | Review that revision, check affected links |
| Merchant changes the question | Authorized source library | Reapprove, recheck evidence, outline, draft and review |

## Experiment and release plan

1. Save the stage name, input and output hashes, parent run, versioned prompt and model settings, evidence
   manifest, start and finish times, billed amount and missing charges. Keep identifiers pseudonymous.
   Give administrators per-stage cost and elapsed time. Measure total elapsed time from request through
   final review, report scheduling delay separately and avoid summing overlapping durations.
2. Build separate [Langfuse datasets and experiments](https://langfuse.com/docs/evaluation/experiments/data-model)
   for topic choices, briefs, answers and complete articles. Freeze inputs. Split by store and by time to
   prevent near-duplicate articles appearing in both tuning and final evaluation. Use several industries,
   languages and formats, with human judgments on which outcomes are acceptable.
3. Change one prompt, retrieval method or model at a time. For rankings, compare the top five with an
   editor's ordered list and report precision at five. For answers, count false passes and false holds
   by question type. For writing, collect blinded pairwise preferences and effective reader value.
   Report sample sizes, ties, failures, cost and elapsed time. Save the full distributions.
4. Require zero false passes on the known missing-answer regression cases, complete evaluation coverage
   or explicit pending holds, and no unauthorized publication. Target median effective reader value of
   at least 8/10 on the held-out set. Inspect weak topic groups before promotion. Repeat a small end-to-end
   test to catch stages that perform well alone but fail together. Retain the prior settings for rollback.
5. After approval, implement brief identity and review first. Then build competitor management and collection,
   replay ranking against saved observations, connect the calendar and measure published outcomes. Use
   recorded provider responses before authorizing paid traffic. Tune prompts and retrieval first. Consider
   model training only if labeled examples show a repeatable problem those changes cannot solve.
