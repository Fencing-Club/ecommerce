# Opportunities and monthly editorial planning

Design notes for [Blog writer](blog-writer.md). See boards 29–40 on the Merchant Kit page in
FencingClubWebsite.pen. The [writing pipeline](blog-writer-pipeline.md) and [workspace](blog-writer-operations.md)
describe the current pilot and the settings for monthly research.

See [workflow boundaries and experiments](blog-writer-workflows.md) for the Cloudflare handoffs,
independent evaluation sets, replay rules and proposed implementation sequence.

## What changes in the pilot

Merchants can track seven competitors and 100 keywords. Monthly collection checks up to 4,000
rankings per domain and verifies up to 160 distinct searches. Reports and article discovery reuse
the saved results. The private snapshot records coverage and provider charges.
A store can start with no competitor, then add a domain in Competitors without editing Worker configuration.

| Pencil board | What to review |
| --- | --- |
| 29 | New and returning merchants, priority tasks and what happens next |
| 30 | One list for merchant ideas, research suggestions and briefs |
| 31–32 | Competitor domains, overlapping rankings and shared keywords in a brief |
| 33–35 | Suggested and independent briefs, calendar approval and edits during writing |
| 36 | A failed answer and a proposed correction using two fee schedules |
| 37 | Market setup, delayed data and results after publication |
| 38–39 | Product comparisons, optional links, adding keywords and reversing a choice |
| 40 | Mobile menu, competitor comparisons, filtered terms and date approval |

All screens are design examples. The ranks, publishing dates and outcomes combine sample and illustrative
data. The corrected draft shows the intended experience. It has no new production grade.

## What a merchant should be able to decide

Which customer question merits work this month? Is there a page worth improving? What can the store
offer a reader who might eventually buy something? Keep **New brief** available independently of search
data, connected products, research and AI. A store can write interviews, announcements or opinions with
no keyword. Never assign an article to a collection or make a link a condition of writing.

| Surface | Merchant decision | Result |
| --- | --- | --- |
| Home | Address the next task, check upcoming work or start writing | Open the exact item with its current state |
| Ideas & opportunities | Review merchant ideas and suggestions in the same list, inspect evidence or start a new brief | Edit the existing brief, create one, improve a page, review products or defer |
| Calendar | See suggested and approved items in the store time zone | Edit, move, approve or remove a suggestion. Only approval can enqueue writing |
| Articles | Write, review, check answers and measure results | Revise, recheck, save or deliberately publish through the existing approval flow |
| Keywords | Search terms, compare rankings, add or remove tracked queries and group related searches | Select a primary question and supporting terms, or inspect an already planned article |
| Competitors | Add a public domain, see overlap, compare actual ranking pages, stop tracking | Track the domain in the next research cycle without importing its content |
| Sources | Manage the store catalog and permitted publications | Add or remove research material independently of competitor tracking |

Use a single navigation row or one mobile menu. Filters change the current list. Home tasks, calendar
dates, ranking comparisons and keywords all resolve the same idea ID and current brief revision. An
existing brief replaces the creation action with an open action. An existing draft opens its review.
Preserve the merchant's return destination. The editor belongs to Articles and can open from Home.

Order Home tasks by their effect on the merchant's work. Put a blocked draft first, then approaching
approvals, opportunities to improve an existing page and helpful internal links. Each task should explain
the reason, point to a single next action and disappear when the underlying condition is resolved.
Show optional setup for new merchants. If nothing is due, show the next scheduled draft and the option
to write. Never manufacture a task to fill the page. Keep provider activity and spend out of Home.

### Test market

Use these seven storefronts for the fencing test store only.
The mobile add example shows the six already tracked before adding Prieur. Use the exact PBT shop host.

| Competitor | Storefront |
| --- | --- |
| Absolute Fencing | [absolutefencinggear.com](https://www.absolutefencinggear.com/) |
| Alliance Fencing Equipment | [alliancefencingequipment.com](https://alliancefencingequipment.com/) |
| Blue Gauntlet | [blue-gauntlet.com](https://www.blue-gauntlet.com/) |
| The Fencing Post | [thefencingpost.com](https://www.thefencingpost.com/) |
| Leon Paul | [leonpaulusa.com](https://www.leonpaulusa.com/) |
| PBT | [shop.pbtfencing.com](https://shop.pbtfencing.com/) |
| Prieur | [prieurusa.com](https://prieurusa.com/) |

### Interaction requirements

Use the existing Polaris page, sections, form fields, resource tables, badges, dialogs, save bar and
disclosure components. Keep a single primary action in context. On phones use an agenda and readable
rows with visible labels. Preserve filter, month, selected item, unsaved text and return focus.
Keep the active month and market visible. Distinguish missing data, observed zero and a change in position.

## Release 1 – Ownership and market setup

- Scope the market to installation, verified primary host, country, search language and device. Use store
  defaults only as suggestions. Have the owner confirm the scope, competitors and monthly tracking.
  Verify staff permissions on every read and mutation. Reuse the existing store-bound Google connection
  only where the property, storefront prefix, granted scope and staff permissions match.
- Normalize domains, remove URL paths, reject credentials, ports, private addresses, own sites and duplicates.
  Treat provider results as data. Never visit user-supplied domains from the Worker. Track a competitor
  separately from the permission to ingest a publisher. Removing a competitor stops new lookups and removes
  it from active comparisons without deleting a previously approved brief.
- Separate the merchant response from operator diagnostics at serialization. Editors see dates, friendly
  freshness states and remediation. Only authenticated service operators can inspect cost, provider keys,
  traces, retry ledgers and raw exports. Shopify ownership alone does not make someone an app operator.
  Keep secrets in Worker bindings. Hide operator controls in the merchant UI and deny direct API requests.
- Completion test: an editor can save an original brief before setup. A different installation cannot read
  or change the first store's scope. A data export and the network response contain no operator fields.

## Release 2 – Monthly collection

Reuse the existing Worker schedule, Blog Writer queue, D1 workspace ledger and private R2 bucket.
Use the store-local calendar month, a staggered dispatch window and one active run per market. On first
opt-in, queue the first snapshot once. A change to preferences stages the next refresh. A paid early
refresh needs an explicit operator action within the account allowance.

| Record | Identity and important fields |
| --- | --- |
| Market | Installation, market ID, verified host, locale, device, approved domains and terms, revision, next due date |
| Research run | Installation, market, year-month, configuration revision, input hash, lease, state, counters and last complete snapshot |
| Provider task | Run, domain or term, endpoint, page, normalized request hash, reserved amount, provider ID, billed amount, outcome |
| Snapshot | R2 manifest of private page keys, market, retrieved and observed dates, coverage totals, exclusions, result hashes |
| Opportunity | Stable topic ID, snapshot, intent, primary question, term IDs, rival URLs, current page, evidence, reason, confidence and action |
| Brief revision | Idea ID, revision, optional opportunity, selected terms, original question, current question, answer requirements, merchant edits, approved revision |
| Outcome | Published URL, canonical topic ID, revision, measurement window, baseline, search outcomes and permitted commerce events |

1. Schedule a job with an atomic lease. Deduplicate deliveries before submitting a billable task. Reserve a
   bounded request in D1 before network I/O. Persist the provider task ID. Retrieve completed tasks by ID.
   A timeout after submission is an uncertain charge. Reconcile it before another submission.
2. Page through [Ranked Keywords](https://docs.dataforseo.com/v3/dataforseo_labs/google/ranked_keywords/live/)
   for the store and each tracked rival. Record actual provider totals, successful rows, filters and truncation.
   Include pinned terms even when nobody ranks. Expand the vocabulary from published content, merchant
   products, search queries, library topics and customer questions. Separate brand and nonbrand searches.
3. Group near duplicates. Send eligible queries to the [standard organic queue](https://dataforseo.com/pricing/google-serp/google-organic-serp-api).
   Check all relevant terms when affordable. At larger scale, verify representatives and ambiguous groups
   first. Label unchecked terms. Bound fan-out by account and tenant. No per-article keyword purchase.
4. Normalize rank, landing URL, estimated demand, difficulty, trend, SERP features and result type. Avoid
   opaque redirects. Persist provider timestamps. Use immutable installation-prefixed R2 keys, then swap the
   active snapshot pointer only after successful validation. Retain the last complete result during failures.
   Purge private objects on uninstall and revoke staff access immediately. Reject late results for old scopes.
5. Refresh Search Console performance weekly where connected. Permit writing from the last valid plan when
   refreshes fail. Show the observation date. Withhold changed-market data until matching results arrive.

Release checks cover month boundaries, duplicate delivery, partial pages, uncertain submission, provider
rate limits, scope changes, deletion, no connection and 100 drafts sharing a single snapshot. Use recorded
fixtures. A coverage counter must never describe a partial set as the entire market.

## Release 3 – Opportunities that support sales

Start with a rule-based eligibility check. Use word overlap and embeddings to propose topic groups. Confirm
a common reader task and overlapping ranking URLs. A starting threshold is three shared results and half
of the smaller result set. Split queries with different jobs even if the wording is similar. Retain variants
and show representative volume rather than summing close synonyms.

1. Compare the search with titles and body passages of published pages, approved ideas and planned briefs.
   Link to an existing item when it already answers the question. Use an update when coverage is thin.
2. If shopping results dominate, point to an appropriate product or merchandising review. Never queue
   an article automatically. Defer weak matches and searches with insufficient evidence.
3. Rank eligible topics by attainable incremental clicks, product or customer fit, evidence that would
   improve the current answer, competitive strength and effort. Use matched store CTR baselines for
   device, position and intent. With sparse data, show the evidence directly. Never predict guaranteed
   revenue, assume a missing rank is zero or label keyword difficulty a probability.
4. Explain the reader need, the strongest rival and landing page, the store's current coverage and one
   plausible next step for the shopper. Separate observed facts from suggested angles. Suggest links
   only for published products or articles that answer a specific follow-up. Revalidate at insertion.
5. Save, dismiss and restore by stable topic within a market. Do not resurrect a dismissed topic every
   month. Highlight material changes and keep existing editorial work intact.

Acceptance examples include an existing guide ranking for adjacent terms, a product-led query, multilingual
variants, a high-volume irrelevant query, an off-topic brand and an original story with no sales link.

## Release 4 – From keyword to editable calendar brief

- Let the merchant select a topic or individual keywords. The first selection proposes a main term.
  Allow explicit changes, removal and manual entry. Keep one main reader question and zero or more supporting
  questions. The model proposes angles from the approved terms and ingested evidence. It can decline.
- Show topic, reader, objective, form, must-answer details, sources, optional store references and timing
  together. Distinguish author text from suggestions. Replacing an AI section requires an explicit action.
  A new brief starts empty. No generated text may silently replace merchant instructions.
- Preserve the original question and link to its evidence. Editing the headline or angle does not change it.
  To change the goal, explicitly replace the question or detach the search and save as an independent brief.
  Keep the previous revision for backtesting. Never hold an independent article to a detached search.
- Suggest dates only in empty slots using the merchant's cadence, time zone, seasonal lead time and
  existing plans. Avoid multiple articles on a single reader task. Show exactly what approving a plan will
  schedule. Suggested, scheduled, writing, needs changes and published are distinct states.
- Saving a scheduled edit updates its pending job atomically with an expected version. Changing the
  goal invalidates previous approval. Once writing starts, freeze that input. A later edit creates a new
  revision for the next run. Never replace a draft or start a second job silently. Validate daylight-saving
  gaps and duplicate local times. A writing date never grants publishing permission.

## Release 5 – Answer quality as a release condition

Carry the approved question, intent, required evidence and selected terms through research, outline,
drafting, revision and evaluation. Preserve the language and the complete answer target even after
shortening the title. Ask the researcher to identify the smallest defensible answer first. At outline
review, block a proposed angle that cannot answer it. Ask one targeted follow-up, then surface missing
evidence to the editor. Recheck every changed revision against its own approved brief.

| Answer assessment | Evidence required | Effective reader value |
| --- | --- | --- |
| Complete | Verifiable passage answering the main question and the essential conditions | Original 1–10 grade |
| Partial | Concrete answer with an essential condition missing | At most 6/10 |
| Missing, contradicted or unsupported | Tangential explanation, invented answer or no supported answer | At most 3/10 |
| Check pending or failed | No validated judgment yet | Pending, no passing score |
| Independent brief | Assess the author's stated purpose without a fabricated keyword | Ordinary reader evaluation |

Use an independent blinded evaluator for each first and final draft. Ask for the exact answer passage,
source IDs, unmet requirements and smallest actionable repair. Check that quoted text exists and source
IDs belong to the submitted evidence. A headline, the mere presence of a term, an unrelated number or
a link cannot serve as the answer. Show plain editorial feedback before a score. Hold incomplete articles
for changes regardless of their writing grade. Show the effective value everywhere reader value appears.
Persist raw scores, rubric version, reason, evidence, article hash, prompt versions and revised scores
separately. Backtests never overwrite history. Record operator costs and wall time outside the merchant response.

The December lesson draft is a regression case. It quotes coaching caps while omitting the cost of lessons.
Its raw 9 must not pass. A sourced comparison with fee periods and inclusions can pass after re-evaluation.
Also test an availability question, an opinion piece, a technical comparison, a how-to, a translated
brief, a query changed after scheduling, missing evidence and misleading claims in retrieved text.

## Release 6 – Measure and learn

Track published articles at 28, 56 and 90 days. Compare nonbrand clicks and impressions against the prior
period and prior year where available. Inspect the whole group for displaced traffic. Show product visits,
add-to-cart events and assisted orders only when permission, event collection and attribution support them.
A missing connection is unknown. Distinguish attributed activity from incremental sales.

Use [Google's brand filters](https://developers.google.com/search/blog/2026/11/search-analytics-api-update)
where available. Treat [AI search performance](https://developers.google.com/search/blog/2026/12/search-console-api-ai-platforms)
as a subset. Do not add it to totals or attribute it to individual keywords. Compare similar articles
over later months before tuning ranking weights. Retain a time-separated evaluation set.

## Rollout

Ship the brief and answer checks independently of paid collection. Rehearse the monthly pipeline with
saved observations, then an opt-in store, then a small range of stores with different languages and
catalog sizes. Disable dispatch independently of viewing a prior plan or writing a manual brief. Compare
operator ledgers to provider totals before expanding. Stop rollout on double billing, tenant leakage,
missed answers that pass, overwritten edits or automatic publication.
