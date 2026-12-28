# Writing and evaluating a Blog Writer revision

Merchant Kit connects the editor to the [workspace](blog-writer-operations.md). The initial pilot ran the Worker-compatible
modules locally on synthetic data. It made real calls through OpenRouter and wrote to the existing private
[Langfuse project](https://us.cloud.langfuse.com/project/cmrvshirk0cjrad0ddhmhp2x8).
No Shopify records, schedules or Cloudflare resources were changed. See the
[delivery plan](blog-writer-plan.md) and [storage and access design](blog-writer-backend.md).

## What the original system did

The recovered app's `app/workflows/blog-workflows.server.ts` called n8n with store and idea IDs and received
persisted IDs. The plan and article routes also requested commercial links and further reading separately.
The project's 12 original prompts had 36 versions. Workflow tags and the inputs to each prompt suggest two
paths. They do not establish which nodes ran for a given article.

- The July 22 Markdown flow used retrieval, outline, a call for each section, polish and automatic link insertion.
  For three to eight sections this would be six to eleven generative calls before review, excluding retrieval.
- The July 23–27 HTML writer combined an approved idea, store context and excerpts from followed blogs.
  It requested a 900–1,400 word article and a separate excerpt. Links were suggestions during merchant review.
  This is the better starting point for a coherent article. For a narrow question, let the answer determine length.
- The recovered retrieval templates used focus or title plus a brief suffix and fixed top-K values of 15 and 18.
  Rank by question, permitted use, freshness and relevance, then give the writer a short evidence packet.
  Followed blogs provide background. Promoting external material to citable evidence requires permission and a source.
- The pre-pilot observation inventory contained 367 named cleanup generations and 40 generic generations.
  October 21, 2026 at 10:01 UTC was the latest observed cleanup. These traces do not verify a successful database
  sync, the last fencing-specific import or the former storage footprint.

## Help readers make a decision

Buying guides should offer a practical check and explain when readers could keep what they own.
Comparisons should explain what changes the recommendation and distinguish specifications from observed
results. Sizing guides should preserve the model and scale. The brief carries these criteria into writing
and review. Other formats keep their own criteria.

An approved product reference can wrap a unique phrase inside a comparison data cell. Table headers,
ambiguous matches and phrases split across cells stay untouched. The existing review and link settings apply.

## Discover ideas without a topic

In Ideas, choose **Find ideas from articles**. With automation enabled and at least one accessible
import, Blog Writer samples up to 180 different titles across publishers. The starting point rotates
with each request. [Discovery history](blog-writer-strategies.md#find-fresh-subjects) steers the scout
toward unused evidence and reserves space for earlier pitches before generation. The scout chooses
subjects and supplies search terms. In larger archives it uses
semantic search to look for complementary coverage before the writer proposes up to five ideas.

The Worker checks the selected sources again, including installation, owner, access and version.
The writer reads up to eight articles across a 32,000-character budget. A long article contributes
the saved passage plus material chosen for relevance, new vocabulary and distance from previous
passages. Drafts and reviews share up to 18,000 characters from imported articles per call. The
stored reference stays compact. The copy check covers the submitted passages.

The duplicate screen runs before a separate editor assesses each pitch. Cloudflare ranks eligible ideas
using the [saved content strategy](blog-writer-strategies.md). The merchant chooses which ideas to write.
Discovery uses three Langfuse prompts under `blog-writer/planning/` named `discover`, `candidates`
and `assess`. Source selection, coverage decisions and scorecards remain in private run data.

## Search opportunities

Set the Worker secret `DATAFORSEO_API_KEY` to the encoded API credential. Use a
`BLOG_SEARCH_MARKETS` JSON binding or JSON-encoded secret keyed by installation ID.
Set `monthly` to true, specify `domain`, up to seven default `competitors`, the workspace
`language`, numeric `locationCode` and provider `languageCode`. The public host must match
a connected listing. For a development shop the operator can explicitly set `storefront`
to that installation’s myshopify.com host while measuring its public domain.
An owner’s saved competitor list takes precedence, including an empty list.

Every five minutes the scheduler looks for an enabled shop due this UTC month.
Before any paid call it reserves the month in D1 using the workspace version.
An ambiguous timeout leaves the reservation intact. Check the provider and the private
attempt snapshot before investigating a missing month. The previous usable result remains
available if a domain fails. Article discovery, reports and tracking edits make no paid calls.
Only use a snapshot from the same market for new briefs, for up to 32 days.
Set `suggest` to true to queue a single strategy-based batch after a successful monthly refresh
when the workspace has AI enabled and a source library.
Writing and publication retain their separate approvals.

Each collection reads up to eight pages of 500 organic rankings per domain with positive
search volume. It covers the store’s first 100 positions and competitors’ first ten.
It checks up to 160 distinct desktop searches live, starting with the merchant’s tracked terms.
The snapshot includes domain totals, fetched and accepted counts, results, decisions and costs.
Treat partial coverage as incomplete. The Worker reserves at most $5 per collection, including
outstanding tasks. Use provider controls for a hard account limit.

Rank terms for verification by log demand, difficulty, catalog overlap, existing rank and competing
editorial pages. This ranking is a priority for research. It does not predict a win. Inspect the
live results before proposing a topic. Store coverage and existing ranked articles go to review.
Hold ambiguous terms, separate shopping results and group similar queries when at least three
results and half of the smaller set overlap. Request resolved destinations from DataForSEO and deduplicate result URLs. For remaining opaque Google redirects use only the displayed
host and title. Never follow the redirect. Only consider new topics with a verified competitor
article and a store match. The scout still needs evidence from the merchant’s library.
The search snapshot records decisions and the provider charge. A primary term, related queries
and a possible reader question reach planning. The [ranking method](blog-writer-strategies.md)
keeps search volumes, provider costs and Search Console measurements out of writing prompts.


For the pilot, an operator can supply an optional Worker JSON binding named `BLOG_SEARCH_OPPORTUNITIES`.
Key it by installation ID. Each value has a two-letter uppercase `market`, the workspace `language`,
an ISO timestamp `checked` and a `topics` array ordered by editorial priority. Each reviewed topic has
`term`, `gap`, `action`, `intent`, `volume` and `competitorPosition`. Use a specific unmet reader need
for the gap. Exclude private information. This input does not fetch data from a vendor or Search Console.

Check the current result pages and published coverage before including a term. Assign existing coverage
to refresh, reject unrelated intent, and send shopping-only queries to the store team. The Worker
accepts only `new` topics with `editorial` or `mixed` intent, positive search volume and a competitor
in the first ten positions. It checks the installation, language and 30-day window on submission.

Monthly suggestions retrieve evidence for up to three of the strongest opportunities before pitching.
Related questions must share the topic, with additional context checked against result titles.
When the owner enables web research, up to two queries use the same daily Firecrawl allowance
as drafting. The planner can also use the store catalog and the approved library. Editorial ideas
can enter the shortlist without a search term. Pitches that target a query must address its intent.
An empty shortlist is valid. The original search wording stays on the editable brief.

When search is the largest weight, discovery chooses a single measured query and compares up to
three ways to answer it. It keeps at most one qualifying suggestion. A held angle stays in the
duplicate history while its query becomes eligible again after one intervening batch. Saved ideas
continue to reserve their terms. Exact ranking URLs can retrieve approved passages from this store's
archive. The planner receives only the query and evidence IDs for comparison. It must explain what
its proposed answer adds. Broad searches still need a complete answer before any product example.
Store-wide title terms alone carry little evidence for a link.

During owner discovery, Blog Writer ranks potential updates to published revisions using the last
28 complete reporting days ending three days ago. It weighs impressions and clicks logarithmically,
favors positions 4 through 20 and gives up to 25% more weight to pages with orders and positive net
sales. The sales signal belongs to the page. It cannot attribute revenue to a specific query.
A confirmed query leading to a Shopify blog article is excluded from new pitches for the owner request. Visits from a measured search to another store page can raise the priority of that query by up to 45 points. No query history is stored in the job. Unavailable analytics add no weight. Only an already tracked term and the published article
go to the revision planner.

Ordinary discovery shares a snapshot of up to five distinct term and gap pairs plus up to 24
published product titles from the connected index. Matching terms get priority in the product sample.
The scout reserves at most four matching archive titles per term within its rotating 180-title sample.
The pitch editor looks for one supported search opportunity and can decline all of them. Ranking puts reader
value and independent reporting first. Product titles and terms cannot substantiate a claim. Verify a
specific product as a reference before relying on its details. Vendor metrics stay out of prompts.

## Measure time and cost

Open a completed draft in Activity. **Time to generate** measures elapsed wall time from the idea
request (or a manual draft request) through the last automatic review and grade. It includes queue
delays, retries, approval and scheduled waits. The breakdown separates waiting from writing and shows
only the time checks add after the revised draft is ready. Pending or failed checks leave the total
time open. The evaluation export includes the same measurements in milliseconds and USD.

**Total generation cost** counts the full idea batch for each article it inspires, plus the writing workflow,
final review and automatic grades. A batch shared by several articles should only count once in
store-wide spending. OpenRouter reports generation charges. The Worker matches Langfuse evaluator
observations to the exact trace and span, counting each execution once and including regrades.
A partial total means charges are pending or missing. A confirmed grader timeout or malformed answer can trigger one replay of the frozen text. The first valid grade for each check stays visible. Cloudflare, Firecrawl searches, archive ingestion
monthly keyword research and separate experiments are outside the generation total. Old drafts without an idea link start at
the draft request.

### Follow-up on reducing evaluator costs

From December 16–18, 2026 (UTC), Langfuse recorded $57.57 in OpenRouter grading costs, including
$13.70 for regrades and replays. On one completed article, grading cost $0.84 of $2.35 in model
charges. That example includes both drafts and link checks.

In 60 historical drafts and revisions with complete, priced grades, the four core checks flagged
all 20 texts with any score under 8. Sampling the remaining two checks together on a quarter of
runs would have saved an estimated 21.4% of article grading spend. This estimate uses the sample
that informed the decision. It excludes answer checks, links and writing.

Use the full panels on new runs to track how often only structure or contribution flags a weakness.
Compare cheaper graders with editor feedback on frozen examples from several stores and formats.
Track cost per completed article, missed factual errors and cases that fail to answer the question.

## How Blog Writer avoids repeating a post

At execution time the Worker reads every saved idea, published article and available Shopify article
index for the installation. Shopify scans support 1,000 records per source. An unpublished draft only
reserves its exact normalized title. Its contents and working title stay out of coverage prompts.
The approved idea being outlined or drafted is excluded. Products, pages and followed blogs can inform
the writing without counting as the store’s editorial history.

Workers AI embeds titles, idea questions and up to 600 characters of a published article’s opening in
batches of 16. A private R2 cache reuses unchanged vectors. Only the 16 closest distinct titles and
available idea questions and statuses go into the prompt. The writer must treat these as history.
Pinned evidence remains the only source of support for claims.

Each returned idea is checked against the full catalog and earlier accepted suggestions in the batch.
Normalized title matches, repeated substantive questions and close paraphrases are skipped. Initial
cosine thresholds are 0.90 for titles with 0.82 for supporting questions when both exist, or 0.94 for
questions with 0.72 for titles. Different numbers in titles protect distinct editions. Scores of 0.76
or more can surface related work for review. Excerpts influence ranking only. Without Workers AI, matching
uses normalized text and word overlap. Keep the raw model response and screening decisions in the private
run export for tuning. A scheduled outline or draft stops before a paid writing call when an article
already has that title or the unchanged approved brief has already produced a draft.

## How related reading works

Blog Writer compares the [imported library](blog-writer-ingestion.md) with the topic, question and full
brief separately. Similar external coverage is useful. Only the store’s own history goes into the
duplicate check. At execution time the Worker verifies the installation, source, owner, version,
publisher access and ready state. It skips previously pinned URLs.

Vectorize returns candidates within the installation. If needed, D1 shortlists signatures and R2 supplies
the vectors. Discard cosine scores below 0.48 and require text overlap for scores below 0.56 when the
brief has searchable terms. Prefer distinct publishers.

The library editor reads up to three passages from each of ten results. It selects up to three articles,
identifies their strengths and proposes a concrete improvement. A selected quote must occur in a
retrieved passage. Only validated passages can become evidence with R identifiers. Unselected B
identifiers cannot support claims. Revisiting an archived passage checks the owner's copy, including
text beyond the opening excerpt. Comparison notes remain suggestions. A long verbatim match in an
archived passage fails validation. This check cannot detect close paraphrases.

## Run an article

1. Derive the store and installation from authenticated context. For a pilot use a fictional brief. Select a
   subject, article type, audience, language, voice and constraints. Filter store facts and authorized references to the same
   installation. Add background separately. Keep unpublished data and private notes out of provider requests.
2. Use `loadPrompt` and `generate` in [generation.ts](../worker/src/blogWriter/generation.ts) for topic ideas.
   Compare with actual coverage. Accept a single idea explicitly. A manual brief may skip ideas. A merchant can supply an outline or let the writer plan one. Scheduling and writing are separate decisions.
3. Use [processModel](../worker/src/blogWriter/assistant.ts) and the [editorial workflow](../worker/src/blogWriter/editorial.ts). Freeze each
   prompt version and source revision before use. Have the step reserve the job, call OpenRouter, persist
   the result and its span ID, and send `observe`. A saved result is reused on delivery retry. Only retry
   a failed operation after checking uncertain paid requests. Never put model secrets in a browser.
4. Check the article fragment, source IDs, and the actual text supporting each claim. Run independent claim
   and writing reviews. Offer links only from supplied candidates. Inspect exact anchors and recheck public
   visibility when the merchant accepts a link. A recommendation never edits or publishes the article.
5. Show material issues, then style feedback. A clean score can coexist with an actionable finding. Record
   reviewer decisions against the exact revision. Changes to the text produce a new revision and fresh reviews.
   The merchant decides how to use the article. The writing job finishes with a private draft.

## Prompt inventory

The Worker reads the `merchant-kit` [label](https://langfuse.com/docs/prompt-management/features/prompt-version-control)
under `blog-writer/`. The original `production` labels were preserved. Updating a prompt also advances `latest`.
Resolve to numeric versions for a run. Never substitute `latest` when an expected version is unavailable.
Use the saved prompt versions in each run for replay. Labels can move independently of a deployment.
See [prompt handoffs](blog-writer-handoffs.md) for the data passed to each task.

| Task | Merchant Kit prompt | Purpose |
| --- | --- | --- |
| Cleanup | `cleanup/blocks` 1 | Select original paragraphs or reject an unsuitable page |
| Compare articles | `planning/library` 1 | Select exact passages and identify what to improve |
| Ideas | `topic-ideas` 20 | Find distinct topics from the strongest matching articles |
| Find ideas from articles | `planning/discover` 4, `planning/candidates` 5 and `planning/assess` 3 | Scout, propose and assess ideas for the strategy selected by the shop |
| Develop | `planning/angles` 6 | Propose different approaches to the seed |
| Commission | `planning/pitch` 12 | Choose a focus, reader promise and depth or decline |
| Research | `research/questions` 4 and `research/select` 3 | Ask public questions and choose supporting excerpts |
| Synthesis | `planning/synthesis` 11 | Verify passages, identify gaps and request one follow-up if needed |
| Plan | `outline` 19 and `planning/review` 12 | Test the outline and permit one revision before writing |
| Draft | `draft` 33 | Generate the first complete article |
| Evidence review | `review/claims` 5 | Flag evidence gaps, incorrect certainty and extended retellings |
| Writing review | `review/writing` 11 | Apply [deslopify-writing](../../../.agents/skills/deslopify-writing/SKILL.md) in the context of the chosen form |
| Answer review | `review/answer` 1 | Verify the original request against the article body and eligible evidence |
| Reader review | `planning/reader` 14 | Challenge usefulness and reconcile conflicting advice |
| Revise | `polish` 28 | Apply feedback, recheck evidence and rebuild the claim map |
| Compare | `review/comparison` 4 | Check narrative dependence before judging added value |
| Optional links | `recommendations/commercial-crosslinks` 17 and `recommendations/further-reading` 12 | Candidate ID, exact anchor and reader benefit |
| Independent link audit | `review/links` 6 | Assess the proposed links together, including missed opportunities and value without links |
| On-demand editing | `editing/rewrite-title` 5 and `editing/rewrite-passage` 1 | Propose a bounded edit, never replace a live revision |

Automatic web research is optional. Keep merchant pins first. The remaining slots in the eight-pin
limit can hold archive evidence and then up to three web references plus one follow-up. Web research
never adds a publication. A supplied outline constrains planning. An empty outline, an editorial decline
or two unsuccessful outline reviews stop the job. Article depth follows the format and merchant
instructions. Answer practical questions early, define necessary terms where they first matter and
keep qualifications with the decisions they change. A narrative can earn its ending gradually.

Record both the first version and revision as separate article observations on the same trace. The
reader review uses the independent answer check and any available first-draft grades. The revision gets a fresh
claims and writing review. Only the revised version creates a workspace article. Keep early text,
source selections, critique, raw grades and prompt versions in private run and evaluation exports.

An extended verbatim match to a web or archive source rejects that attempt even if a judge
liked it. Retain the rejected generation and evaluation for backtesting. Retry that writing
step once with the matching source ID. A second match stops the job before it can save a draft.

The application selects the model by task through [OpenRouter](https://openrouter.ai/docs/guides/features/structured-outputs).
Check schema support and provider data controls before routing a request. Astra (`openai/gpt-6.3-astra`) writes and edits by default. Carbon (`google/gemini-4-carbon`) reviews and grades.
Pin requested and returned model, settings and usage. Graders have independent model settings in Langfuse.

## Editorial skill

The detailed writing review is separate from the numeric graders. Each new generated article starts
a claims check and the full editorial review. For a later saved revision, choose **Review writing and claims**.
The reviewer returns exact passages and proposed actions. The merchant decides which ones to use.

Run `node scripts/blogWriterReview.ts` from the app to compute the SHA-256 of the repository skill's
editorial section and its patterns, publishing, marketing and examples references. Social media and skill
maintenance instructions are outside this review. The Worker uses a pinned Langfuse prompt rather than
reading repository files at runtime. To publish a change to the existing project, supply the Langfuse
keys in the environment and run the same command with `--publish`. Check the resulting prompt version
and digest against the run metadata. Recheck accurate quotes, factual limits, publishing residue and
clean examples before using the new version. A change to the skill file alone does not update a live prompt.

## Coverage and replay

An [article type](../worker/src/blogWriter/formats.ts) supplies a writing goal and a review question.
The server passes both in `brief.articleType`. The idea, outline, draft, revision, editing and review
tasks carry this context. For custom forms, the merchant’s description is part of the provider input.
A change of type on a draft belongs to a new saved revision. Historic runs keep their original inputs.

Automatic grading is paused. The Worker setting `BLOG_EVALUATIONS=off` stops new Langfuse observations and feedback.
Generation still sends article inputs to OpenRouter and requests providers with zero data retention. It skips the answer grader, panel calls, individual link grades
and score polling. Exports show skipped checks without inventing scores. If an earlier submission
was already in flight, its prior costs and scores remain, and billing is marked incomplete.
The editorial reviews and the whole-article link audit still run. A fresh ungraded suggestion can
reach that audit. A low grade or an interrupted check cannot qualify as an intentional skip.

To resume, enable the four Merchant Kit evaluation rules and six targeted recheck rules in Langfuse,
then set `BLOG_EVALUATIONS` to `on` in the Worker configuration and deploy. Skipped work stays
ungraded. Do not requeue it automatically.

When grading is enabled, every article receives reader value, writing, grounding and promise checks. A random 25% of runs
also receive contribution and structure together. The Worker saves the choice when it creates a run.
The first hexadecimal digit of the random job ID selects the full panel for 0 through 3. The first
draft, polished version and any retries share the choice. A separately requested rewrite or a manual
save starts a new run. Jobs saved before sampling retain their full panel.

Each Langfuse rule runs on 100% of its exact observation name. The Worker handles sampling so it
can distinguish intentional skips from failures. The two article rules are mutually exclusive.

| Rule | Observation | Checks |
| --- | --- | --- |
| Merchant Kit core article review | `merchant-kit.blog-writer.article-core` | First four below |
| Merchant Kit article review | `merchant-kit.blog-writer.article` | All six below |
| Merchant Kit writing review | `merchant-kit.blog-writer.writing` | First three for title and passage proposals |
| Merchant Kit internal link review | `merchant-kit.blog-writer.link` | Link fit |

The independent answer check, claims review, writing review and link decisions keep their existing
coverage. Local files, keystrokes, retrieval and unrelated review outputs stay outside these rules.

| Check | What to look for |
| --- | --- |
| Reader value | What does this audience gain beyond what it likely knew? An earned insight, experience or perspective can be the payoff. |
| Writing quality | Does the voice fit, with concrete language and deliberate pacing? |
| Factual support | Do the claims and attributions hold up against the eligible evidence? |
| Headline accuracy | Does the body fulfill the expectation set by its title and excerpt? |
| What the post adds | Is there a specific insight, useful synthesis, fresh perspective or news? |
| Structure and flow | Does the chosen form make sense from opening to ending for this reader? |

Reader value uses the active `bw-reader-value` evaluator. Assess the audience’s gain independently
of brief compliance. An unresolved central decision caps the score at 5. A useful answer buried under
jargon, repeated qualifications or scattered caveats also loses credit. A 9 or 10 requires an exceptional payoff.
Treat short submissions at their requested scope. Retain previous evaluator versions and regrade frozen
inputs separately when comparing scores. Deslopify examines the prose and produces independent findings.

The checks draw on [Google’s guidance on helpful content](https://developers.google.com/search/docs/fundamentals/creating-helpful-content)
and [Nieman Storyboard’s notes on story focus](https://niemanstoryboard.org/2023/10/26/notes-from-a-nonfiction-writing-workshop/).
Scores describe the submitted text. They cannot establish originality across the web, reader satisfaction
after publication, search performance or accessibility of the rendered page. Separately check headings,
links and image descriptions with [W3C’s writing guidance](https://www.w3.org/WAI/tips/writing/).

New grades use integers from 1 through 10 with dimension-specific examples. Keep the original value,
grader version and scale. Historical raw grades of 0 through 4 display as 1 through 5. The original pilot
tables below use the historical raw scale. Compare like forms within a single scale.
Never fill in checks that did not exist for an earlier run. A full set of scores means that evaluation
finished. It does not approve a piece. See the separate, passage-level editorial review before publishing.

### Outline and revision

The reviewer checks the proposed answer, supporting evidence and the first place the intended reader
would have to guess. A revision gets the actual prior outline and its review. The evidence and
reader need determine depth unless the merchant requests a length. The pitch describes distinct
decisions or developments. It supplies a word count only when the merchant asks for one.
The reader review tests what would be lost by removing the weakest section. The writer and
editor cut commentary that repeats an example or gives away the ending, and calculations
that have no bearing on the reader’s decision.
Claim excerpts must match visible text and use eligible evidence IDs. A quoted clause may
capitalize its first word when taken from inside a sentence. Other case changes still fail.
Selected store examples travel
with the sections that cite them. The final link reviewer receives the matching live candidates and
can decline every suggestion.

With queue continuations, the editor can wait up to 32 seconds from the first draft assessment request
for reader feedback. A cron-only worker uses whatever feedback has arrived when revision starts.
The editor checks factual changes against the source excerpts. A review suggestion alone cannot
support a new claim. If a proposed angle needs stronger evidence than the brief does, the planner
can drop that angle. If the planner returns only gaps despite available sources, the scheduled
reviewer may request one replacement plan on the original question. Merchant outlines stay fixed.
An empty outline can never pass. Missing evidence for the requested answer puts the draft on hold.

Source records carry the title separately from the excerpt. Only the excerpt can support a verbatim
evidence selection. Shopify records also identify their content type. Related articles can answer a
follow-up question without serving as first-hand evidence for the main account.

The queue can wake the next due feedback check without reserving a lease while waiting. Cron remains
the recovery path. A targeted evaluator retry starts a fresh polling interval and retains all earlier
valid scores. A single proposed link is graded with its destination and the article. Abstention and
the article-wide audit still see the full candidate list.

OpenRouter can reserve credit for concurrent requests before it knows their actual cost. Langfuse
can pause an evaluator if those reservations exhaust available credit. Across all stores sharing
the bucket, two panels and four individual checks can be outstanding at once. An R2 conditional
write reserves each slot using only an opaque observation ID and expiry. No article or store data
is shared. A pending submission waits 9–12 seconds without spending a grading attempt. Completed
checks release their slot by ETag. An abandoned slot expires after five minutes. This bounds the
fan-out from Merchant Kit. It does not change provider limits or other applications' usage.

### Internal links

Start link recommendations before the final claims and writing reviews so the individual placement
graders can run in parallel with those reviews. If a proposed product phrase is missing, the same
section may supply a unique, exact product name. Reject ambiguous matches. The recovered name still
needs an independent grade and the article-wide check.

After the pitch, retrieve examples from permitted product and article indexes using the reader
question, promise and brief. Combine rare title matches and passage overlap with cached BGE-M3
embeddings of titles and short descriptions. Backfill up to 128 missing versions per retrieval.
The lexical ranking remains available during backfill. No private question is persisted in that cache.

The synthesis call considers up to four products and four articles and may decline all of them.
Before outlining, admit at most three unique examples with exact excerpt support, a reader need and
a benefit. Preserve merchant pins, cap total evidence at eight and retain the remaining candidates
separately for review. Only selected references receive evidence IDs. Check versions and live Shopify
visibility before relying on them. Reserve up to two slots while selecting additional archive
and web material. A full merchant selection still allows final link recommendations.

When a valid product suggestion uses a generic phrase, prefer the full multiword product name
if it occurs once in linkable text and identifies only that candidate. A missing anchor may
only be recovered in its named section. The independent link grader evaluates the actual placement.

An independent final audit rates relevance, naturalness, anchor accuracy, restraint, useful coverage,
value without the links and missed product opportunities. The first three are inapplicable when there are no placements.
When products are available, `bw-links-product-coverage` checks whether the article covered distinct
buying decisions, even if no product links survived grading. The reviewer cites specific missed matches
and discounts repeated, incompatible or arbitrary variants. A higher link count alone earns no credit.
The audit has its own model run recorded in Langfuse. Activity and the evaluation export include
the applicable 1–10 scores. Existing per-destination grading continues separately.

When product coverage falls below 8/10 on a generated draft, the automatic review can try one
editing pass if at least three model calls remain in the daily budget. The editor prioritizes unused
products named in the audit. It can propose up to two short clarifications in distinct paragraphs
or list items. Each must cite an exact catalog excerpt, preserve the original meaning and help even
without a link. The editor supplies plain text and a candidate ID. The worker resolves the destination.
The pass skips manual reviews, approved or remote articles and stores with product links disabled.

An independent reviewer checks each edit against the listing and original passage. Each surviving
link must earn at least 7/10 for fit. The worker keeps the original placements unless a second audit
approves the entire revised set, increases product coverage and preserves every other score.
It checks the current draft and Shopify destinations again before saving a new revision. Link insertion
alone keeps the prior article grades. A change to the prose triggers fresh article grading with the
original evaluation coverage, source pins and added product evidence. The original remains in history.
These checks assess a private draft. They never approve or publish it.

Review considers pinned destinations first. It also searches the connected product and published article
indexes available to the requester. A title match counts more for a rare term or a match with the assignment.
Review ranks products separately for each list item and sentence, using the nearest heading to disambiguate.
It alternates between sections so the opening cannot fill every slot. The shortlist includes up to 34 local
matches (40 when prioritized), up to six variants and the existing article-wide matches. These retrieval
budgets bound model input. They are independent of the eight evidence slots. Large catalogs get up to
12 additional section searches. Reviews freeze the shortlist and recheck it in groups of eight.
The group audit may veto individual placements with reasons. For a generated draft, the worker removes
those destinations and checks the smaller set once more. A second veto, an unknown destination or an
unsuccessful quality check prevents automatic insertion. Both decisions remain in the review snapshots.
It checks versions again before recommending links. Suggestions can be empty, even for a store with products.
The source review also checks whether the opening follows another author's personal story too closely.
Open the original before publication. The model sees excerpts and can miss a close paraphrase.
Use the published Shopify IDs and check them again at insertion. Remove the current article, feeds, duplicate
destinations and links already in the body. Each product can be recommended once. The commercial prompt
records skipped candidates and reasons in the run snapshot. Further reading has its own two-link allowance.
For a short compound phrase that paraphrases a title, require at least two meaningful terms in the phrase
and three additional terms shared by the stated benefit and the destination. The link still needs an independent fit score.
Require a unique, non-overlapping placement in one unlinked text run inside a paragraph or list item.
An exact heading can distinguish identical entries in different sections. A longer phrase may locate a repeated product name while only the name becomes the link. The editor applies chosen
links together in one undoable transaction after checking the saved revision and current document.

`bw-link-fit` scores the reader benefit, anchor accuracy, relevance, placement and sales pressure separately
from writing quality. Record the passage, title and available description without sending hrefs or tracking
parameters. A group with no usable suggestions earns a check for missed opportunities. A saved store link
gets one score per destination with its repetition count. Unrecognized pasted URLs have no store evidence.
The six synthetic controls earned 9 for both useful links, 1 for both unrelated links, 10 for declining an
unrelated product and 2 for skipping a specific product match. These examples calibrate the judge.
They do not measure store clicks or sales.

### Ten-point calibration

The December 16 backtest used the same 12 frozen candidates across three forms. Each cell is the
mean of six automated scores for one article. Carbon judged every model including Carbon itself.
These small samples support the current default and leave room for further blind comparisons.

| Writer | Profile | Essay | Comparison | Overall |
| --- | ---: | ---: | ---: | ---: |
| Astra | 8.33 | 9.83 | 9.50 | 9.22 |
| Carbon | 8.17 | 8.50 | 9.00 | 8.56 |
| Argon | 7.50 | 9.33 | 8.83 | 8.56 |
| Fable | 7.33 | 9.33 | 9.00 | 8.56 |

In a separate synthetic comparison both product links scored 9. The related guide repeated the full
ink test, so skipping it scored 10. When the passage gave only a short overview, suggesting the same
guide scored 9. All three links scored 9 after insertion. The excerpt still promised the whole test, so
headline accuracy fell from 10 to 6. Narrowing the excerpt to the comparison restored that score to 10
and all three links kept their 9. Keep the main promise intact when adding further reading.

### Replay

Use the [OTLP export](https://langfuse.com/integrations/native/opentelemetry) to link each attempt to its prompt.
`collectFeedback` checks every score page by trace and observation. Poll outstanding checks on the same
observation. When all remaining checks have timed out or produced unusable results, send the frozen
submission again for those checks alone. Retain the first valid grades and both raw observations.

For each of the six article evaluators, configure one additional observation rule at 100% sampling.
Require the exact observation name `merchant-kit.blog-writer.recheck` and a metadata filter on
`checks` containing the delimited evaluator name, for example `|bw-structure|`. Assign that evaluator
alone with its existing variable mapping. Short edits use the same rules for their three checks.
An internal link has a single evaluator and reuses its original rule. Billing counts the requested
checks on each observation separately.

The owner export records the article panel and lists expected, skipped and missing checks separately.
Only expected checks affect completion, retries and billing reconciliation. Skipped checks receive no
score. Pass the saved article panel to `archiveReplay` when backtesting a sampled run.
The export reports any pending answer review, the verified answer and
whether the assessment is complete. When Langfuse reports a paused evaluator, the Worker keeps
the other scores. Restore the evaluator before retrying the job. The Worker checks the original
observation for late grades and confirms recovery before sending a targeted request. A late link
grade cannot authorize insertion of a placement omitted from the group review.

An unconfirmed answer request keeps the charge flag. Collect
the already submitted grades for replay and withhold the adjusted scores until the answer is known.
Keep historical scores unchanged, including zeros. `archiveReplay` saves approved snapshots with all returned scores to
[revision history](https://us.cloud.langfuse.com/project/cmrvshirk0cjrad0ddhmhp2x8/datasets/cmxpskzce00jbad0mjxwg19jc).
The stable item ID includes trace and observation. The pilot keeps the brief, evidence, candidate list, outputs,
requested settings, actual model, costs, per-step IDs, prompt versions, evaluator version IDs, findings and score
reasons. Keep human decisions separate from automatic scores. A previous model answer is never the expected answer.

For production, atomically add a D1 evaluation job when saving each eligible revision. Track expected, received,
failed and overdue checks separately. Count coverage against all saved eligible revisions, including those that
failed before the trace arrived. Reconcile the outbox and the scores, retry only missing work and report overdue
items. Keep sensitive source snapshots in private R2, minimize traces, enforce the shop retention window and
propagate deletion. Do not silently exclude opt-outs or failed requests from the coverage report. Before
backtesting, recheck source permissions and pin the exact prior versions. Regrade saved outputs when evaluating
judges. Regenerate from identical briefs when comparing writers. Finish with the owner's blind comparison.

## Format checks

The six-form pilot used draft 8 with fictional briefs for a profile, essay, announcement, interview,
comparison and how-to. The narrative drafts showed that plausible additions still need checking.
The separate claims review caught a change to a deadline even when every automatic grade was at its
maximum. Three deliberately weak controls scored 0 for headline accuracy, 0 for contribution and 1
for structure respectively. These small samples test sensitivity, not calibration across all types.
A subsequent draft 9 [interview run](https://us.cloud.langfuse.com/project/cmrvshirk0cjrad0ddhmhp2x8/traces/dea972a302c7438fa1f8c800412f9a5a)
used the explicit interview type and preserved all three source exchanges. It received all six grades.

## Earlier pilot results

The [pilot trace](https://us.cloud.langfuse.com/project/cmrvshirk0cjrad0ddhmhp2x8/traces/48212a1bb906cfb5eded293bfc029825)
covers one fictional coffee store. The first two revisions were written by Carbon. The next two were editorial
corrections. All graders used Carbon in separate contexts. These results demonstrate behavior on one question
and do not establish which model writes best.

| Revision | Grounding | Reader value | Writing | Claim findings | Writing findings |
| --- | ---: | ---: | ---: | ---: | ---: |
| Draft 6 | 4 | 4 | 3 | 4 | 3 |
| Draft 7 | 2 | 4 | 3 | 2 | 0 |
| Editorial revision | 4 | 4 | 4 | 0 | 1 |
| Final sample | 4 | 4 | 4 | 0 | 0 |

The first run repeated arithmetic and gave steps out of order. The second overstated a change in taste.
The third received full scores, yet the detailed reviewer spotted that a beginner could put the dripper on
the scale without a mug. The final edit fixed the sequence. Keep passage-level feedback alongside scores.
Direct OpenRouter charges reported for the 19 generation and review calls totaled $0.168736. This excludes
the twelve automatic Langfuse grading calls, hosting and storage.
