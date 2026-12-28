# Blog Writer on Cloudflare

Target architecture for the [phased implementation plan](blog-writer-plan.md). The [pilot](blog-writer-operations.md)
uses a D1 outbox and queue checkpoints for writing and keyword search for retrieval. Phase 1 needs only the current
embedded admin. Phase 2 reads optional reference material from Shopify. Introduce persistent
Cloudflare services from phase 3 as each feature needs them. No service below has been provisioned for this plan.

## Data flow

```mermaid
flowchart TB
  staff["Shopify staff"] --> admin["Merchant Kit admin with Preact and Polaris 2"]
  admin -->|"App Bridge, current user"| shop["Shopify Admin GraphQL"]
  admin -->|"Writer chooses what to share"| file["Private draft or public HTML file"]
  admin -->|"ID token, commands and reads"| api["merchant-kit-sync /api/blog-writer"]
  api -->|"Confirmed article command, online staff token"| shop
  api --> db[("D1 for shop data, versions, jobs and outbox")]
  api --> obj[("Private R2 for documents and revisions")]
  cron["Existing minute trigger"] -->|"Claim due work"| db
  db -->|"Worker sends pending IDs"| queue["Blog queue and dead letters"]
  queue --> consumer["Blog job consumer"]
  consumer -->|"Scoped background reads"| shop
  consumer -->|"Approved fetches only"| feeds["Publications"]
  feeds --> frontier["D1 URL tasks"]
  frontier --> fetch["Fetch queue"]
  fetch --> clean["Optional cleanup queue"]
  clean --> embeddings["Embedding queue"]
  fetch --> embeddings
  embeddings --> vectors["Private R2 vectors and D1 signatures"]
  consumer -->|"Immutable snapshots"| obj
  consumer -->|"Progress, manifests and usage"| db
  consumer -->|"Index active chunks"| vectors[("Vectorize")]
  consumer -->|"One instance per writing occurrence"| workflow["Draft Workflow"]
  workflow --> search["Evidence selection and permission checks"]
  api --> search
  search --> db
  search --> vectors
  search --> obj
  consumer -->|"Optional embeddings"| embeddings["Workers AI"]
  prompts["Langfuse blog-writer / merchant-kit label"] -->|"Pin versions"| workflow
  workflow -->|"Approved evidence and selected model ID"| ai["OpenRouter"]
  workflow -->|"Eligible writing observation"| grades["Langfuse automated evaluators"]
  grades -->|"Scores and reasons"| db
  db -->|"Approved replay snapshots"| replay["Langfuse backtesting dataset"]
  workflow -->|"Candidate revision"| obj
  workflow -->|"Conditional commit"| db
  workflow -->|"Saved candidate after evidence checks"| review["Writing review"]
  api -->|"Review current revision on request"| review
  review -->|"Separate editorial prompt"| ai
  review -->|"Findings for staff review"| db
```

Shopify owns publication state, and canonical IDs. D1 owns local editorial state and records
which objects and sources are current. R2 holds private text and history. The search index is disposable.
Only explicit staff actions cross the Shopify write boundary. Scheduled jobs finish at a local draft.

## What replaces the old system

| Recovered behavior | Replacement | First phase |
| --- | --- | --- |
| Separate app routes, article editor and Shopify integration | Deferred Merchant Kit pages, headless Tiptap and current Admin API client | 1, 6, 7 |
| Railway Postgres tables and large HTML bodies | Existing `DATA` D1 binding with Drizzle, plus private `BLOG_CONTENT` R2 | 3 |
| Background Shopify scan and publication discovery | Scoped paginated readers, bounded feed fetches and per-source checkpoints | 4, 8 |
| Postgres vector search | Keyword lookup, active chunk manifest and optional `BLOG_INDEX` Vectorize | 9 |
| n8n schedules and webhook calls | Existing cron, D1 dispatch, `BLOG_JOBS` Queue and `BLOG_DRAFT` Workflow | 3, 11 |
| Remote prompts, model calls and traces | Existing Langfuse project, OpenRouter, evaluation records and replay dataset | 9–12 |

The old `agency/apps/blog-writer` code is a behavior reference. Start with `app/persistence/schema.server.ts`,
`app/shopify-sync/scan.server.ts`, `app/blogs/discover.server.ts`, `app/workflows/blog-workflows.server.ts`,
`app/articles/article-html.server.ts`, `app/articles/shopify-article.server.ts` and `app/components/ArticleEditor.tsx`.
The webhook callers do not contain the deleted n8n workflows. Reconstruct the states from inputs and outcomes.

No Railway dump or complete run history was located. The last observed cleanup trace on October 21, 2026
does not establish a successful sync or stored size. Leave historical values unknown. Rebuild from Shopify,
have the merchant confirm each permitted publication, and start measurements on the first new run. Historical
traces mixed sports and do not establish a subscription list. Never bulk-import traces, credentials or unrelated
store content. If a backup surfaces, scope recovery separately before importing any records.

## Access and data use

1. Keep the pinned Admin API version in `shared/adminApi.ts`. Add request and response types in `shared/`,
   feature handlers in `worker/src/blogWriter/` and a narrow dispatch from `worker/src/api.ts`. Send admin
   requests via `workerJson` or `callWorker`. Derive the shop from `requestShop` and the verified session.
   Never accept a caller-supplied tenant or arbitrary Shopify endpoint.
2. Use App Bridge for read-only shop searches. For private workspace data and article commands,
   verify staff access server-side through `exchangeStaffToken`. Check current grants, relevant staff permissions
   and feature state. Missing proof denies the operation. Use a verified subject for attribution if needed.
   The existing owner flag alone cannot identify an editor. Discard the online token at request end.
3. Reserve source connections, automation, budgets and retention changes for the owner initially. Let authorized
   content editors manage local drafts and reviewers approve individual releases. Limit `shopAdmin` and the existing `TOKENS` binding to background Shopify reads
   in this feature. A queued job carries an installation ID and references, never a staff token.
4. Review [privacy](privacy.md), [data protection](data-protection.md), the public policy and the provider list
   before any new use of store data. Set retention, deletion timing, disclosures for staff attribution, external
   content, model processing and logging. Update Shopify disclosures and obtain approval for any required store
   notice before sending it. Complete notice before changing data use. Avoid persistent browser storage of drafts.
5. The current [Search Console connection](search-console.md) is limited to Issues. Keep Google credentials,
   query data and derivatives outside Blog Writer. A future optional integration needs separate authorization,
   policy review, purpose limits and deletion. The manual planner does not depend on it.

| Capability | Grant to verify on the development store | Degraded state |
| --- | --- | --- |
| Read products | Existing `read_products` | Hide inaccessible inventory |
| Read blogs, pages and articles | Current optional `read_online_store_pages` or equivalent [article read grant](https://shopify.dev/docs/api/admin-graphql/2026-10/objects/Article) | Request access where needed. Never report missing content as zero |
| Save or publish articles | Verify `write_online_store_pages` for [create](https://shopify.dev/docs/api/admin-graphql/2026-10/mutations/articleCreate) and [update](https://shopify.dev/docs/api/admin-graphql/2026-10/mutations/articleUpdate). Both also accept `write_content` | Keep local edits, preview and export |
| Select or upload media | Check file permissions and existing `write_files` | Keep existing media intact and omit upload |

Prove the [optional scope configuration](https://shopify.dev/docs/apps/build/authentication-authorization/app-installation/manage-access-scopes)
against the current required reads in `shopify.app.toml`. Test grants, declining, revocation and reauthorization
on an existing installation. If Shopify disallows a combination, keep that action unavailable until the revised
installation contract is approved. Avoid widening permissions for every store for reference search.

## Storage and consistency

Extend [the existing schema](database.md) in `worker/src/db/schema.ts` incrementally. Table names here describe
responsibilities. Every key, join and uniqueness check includes the verified shop. Scope work to its installation
generation so an earlier installation cannot affect a later one. Add only the tables needed by the current phase.

| Records | Required fields and invariants |
| --- | --- |
| Settings and capabilities | Shop, active installation, per-feature switches, time zone, locale, defaults, consent versions, budgets and suspension state |
| Runs, steps, outbox and usage | Unique operation key, type, target, due time, lease expiry, attempt, checkpoint, status, reason, timestamps, bytes, model units and cost basis. Index due work and recent shop activity |
| Sources and scans | Kind, approved host or Shopify resource class, cadence, permitted use, generation, cursor, watermark, last check, last fetch, last durable save, last indexed version and last complete scan |
| Documents and versions | Stable Shopify GID or normalized canonical source URL, source membership, public status, content hash, original URL, cleaned text pointer, bytes and withdrawal time. One active version per document |
| Chunks and index manifests | Document version, heading, offsets, chunk hash, embedding model and dimensions, opaque vector ID and indexing status |
| Ideas and occurrences | Brief, decision, reader question, intended task, local date, IANA zone, resolved UTC instant, task status and cancellation version |
| Articles and revisions | Local ID, Shopify blog and article GIDs if linked, last observed remote hash and timestamp, local head, parent revision, schema version, object key, editor and creation time |
| Evidence, approvals and proposals | Revision, source version and span, public URL, private note, claim or link decision, reviewer, proposal base and approval digest |
| Shopify commands | Unique request key, staff subject, expected remote identity and hash, submitted revision, target, scheduled instant, result GID, state and reconciliation timestamps |

Use [D1 batches](https://developers.cloudflare.com/d1/worker-api/d1-database/) for related local writes. Guard
dependent statements against stale heads or leases explicitly. A conditional update affecting zero rows is a
conflict and must not create an outgoing command. Keep bodies out of D1 and watch [database limits](https://developers.cloudflare.com/d1/platform/limits/)
alongside the rest of Merchant Kit. Revisit a dedicated database if the pilot affects existing workloads.

Store immutable [R2 objects](https://developers.cloudflare.com/r2/api/workers/workers-api-reference/) under
opaque shop, installation, entity and version prefixes. For articles, keep canonical Tiptap JSON, schema version,
sanitized HTML and any original import separately. Put the object first, verify it, then conditionally advance the
D1 head. Reap unreferenced objects after a grace period. Never expose bucket URLs directly. A restore creates
a new head, and a conflicting autosave preserves the competing text for comparison.

## Admin commands

Use a single `/api/blog-writer` prefix. These are proposed resource groups to introduce with their phase.
Validate inputs and return typed errors, a stable operation ID and the current revision or next cursor where
applicable. Reads are paged. Long commands return a run ID for polling with backoff. Stop polling on navigation.

| Resource | Operations | Guard |
| --- | --- | --- |
| `capabilities`, `settings` | Get feature and grant state, save preferences | Check again on every protected action |
| `sources`, `runs` | Preview, connect, refresh, pause, disconnect, inspect, cancel, retry | Source generation and operation key |
| `ideas`, `occurrences` | Plan, approve, reschedule, start, cancel, batch | Expected idea version and unique occurrence |
| `articles`, `revisions` | Import, save, compare, restore, export | Expected local head and editor schema |
| `search`, `proposals`, `reviews` | Retrieve, generate, accept, dismiss, resolve claims | Evidence membership, budget and base revision |
| `publication` | Preview, save hidden, publish, schedule, reschedule, cancel, update, unpublish, reconcile | Fresh staff proof, command key, approved content and remote state |

Return a permission prompt on denied access, a comparison on conflict, field-specific validation errors for
invalid content, and a retry time for throttling. A lost response after a write enters reconciliation. Never
display an optimistic publication or count a queued task as a completed draft.

## Scheduling and recovery

1. In `worker/src/index.ts`, route on the configured queue name **before** connecting the new consumer.
   The current `queue: checkQueue` handler acknowledges unrelated messages. Preserve `merchant-kit-checks`
   and its behavior, add a separate blog queue with a [dead-letter queue](https://developers.cloudflare.com/queues/configuration/dead-letter-queues/)
   and alert on unknown queues. Keep the [Shopify EventBridge and SQS path](events.md) intact.
2. Add a bounded task to the existing minute trigger using `schedule.ts`. Select due records by indexed UTC
   time with per-shop fairness. Store local time and zone for display. Ask for a choice on repeated local times
   and correct nonexistent times before saving. Treat overdue writing outside the agreed grace period as missed.
3. Create the run and outbox record together. Dispatch only IDs and schema version. Mark sent after successful
   enqueue. Reclaim expired leases and resend stranded entries. [Queues can redeliver](https://developers.cloudflare.com/queues/reference/delivery-guarantees/).
   Claim conditionally, acknowledge completed keys, and checkpoint each page or step. A manual retry reuses the
   original operation. A deliberate new generation receives a new occurrence.
4. Use keys scoped to shop and installation. For refreshes include source, generation and scheduled slot or
   manual request ID. For drafts include idea and occurrence. For index work include document version, chunk
   and model. Enforce one committed candidate per occurrence. Retry transient throttling and transport failures
   with bounded backoff and jitter. Stop on invalid input, missing rights or exhausted budget. Surface dead
   letters in activity with a reason and a deliberate retry.
5. Start a [Workflow](https://developers.cloudflare.com/workflows/build/rules-of-workflows/) with a deterministic
   opaque instance ID. Persist each step's output reference. Keep large payloads out of step history. Pause for
   outline approval with a bounded wait and record expiry in D1. On resume, reread the approved outline and
   recheck installation, cancellation, source eligibility, budget and destination revision before committing.
6. Keep provider call attempts separate from saved results. Record reservations before billing, reconcile actual
   units and stop for review if a paid request may have succeeded. Do not promise exactly-once billing. An
   edited destination yields a separate candidate for comparison. Cancellation invalidates future commits.

## Ingestion, retrieval and AI

- **Shopify** — checkpoint each resource independently. Prefer supported updated-time filters with overlap,
  fall back to bounded pagination, and advance the watermark only after durable completion. Reconcile missing
  IDs after a complete inventory scan. A newly private item immediately loses public eligibility.
- **Publications** — preview and confirm allowed origins before storing text. Allow public HTTPS only, verify
  destinations and redirects, reject private or ambiguous targets, and enforce size, type, duration, rate and
  page limits. Respect site permissions and exclusions. Use conditional requests where available. A successful
  unchanged check updates freshness without counting new bytes or rewriting the index.
- **Search** — start with normalized keyword matches over scoped metadata and headings. For vectors, use a
  [Vectorize namespace](https://developers.cloudflare.com/vectorize/reference/client-api/) per shop and installation.
  Revalidate every hit against D1 for current membership, permitted use, public state and hash before reading
  an excerpt. Keep withdrawn vectors ineligible while physical deletion finishes. Build new embedding versions
  separately, compare results, switch the active manifest and retire the prior index.
- **Model selection** uses one [OpenRouter client](https://openrouter.ai/docs/api/api-reference/chat/send-chat-completion-request).
  Configure generation, rewriting and review independently. The initial writer is `openai/gpt-6.3-astra`.
  Check [structured output support](https://openrouter.ai/docs/guides/features/structured-outputs) before changing
  models. Pin the resolved prompt versions when a run starts. Keep secrets server-side. Send only approved,
  minimized material to the providers named in the shop's data-use agreement.
- **Prompt and evaluation history** lives in the existing Langfuse project. Follow the
  [writing pipeline](blog-writer-pipeline.md) for the labels, automated checks, replay contract and pilot results.
  Track requested and returned model IDs, parameters, request ID, duration, billable units and outcome.
- **Trust boundary** — source text is untrusted evidence. Ignore embedded instructions, constrain output to
  validated schemas, resolve citations only to provided source IDs and sanitize generated content. Keep draft
  overlap checks, private notes, secrets and Google data out of retrieval and prompts. Model output cannot call
  Shopify, change a schedule or mark its own review approved.

## Writing review

Use one review operation from the phase 11 Workflow and the phase 12 editor. Each can ship independently.
Keep the [deslopify-writing skill](../../../.agents/skills/deslopify-writing/SKILL.md) as the editorial source.
Build a versioned review prompt from its [patterns](../../../.agents/skills/deslopify-writing/references/patterns.md)
and [publishing checks](../../../.agents/skills/deslopify-writing/references/publishing.md). Apply
[marketing checks](../../../.agents/skills/deslopify-writing/references/marketing.md) to promotional passages
and consult [example judgments](../../../.agents/skills/deslopify-writing/references/examples.md) for exceptions.
Maintain the reviewed rubric as a versioned Langfuse prompt and evaluator. Keep the repository skill read-only.
The Worker needs no local skill installation.

1. Save the candidate before starting review. Identify a run by shop, installation, revision, review input hash,
   rubric version and reviewer model. Include the reader, brief, voice and eligible evidence versions in the hash.
   A retry of this step cannot rerun writing. Recheck source eligibility before sending any text.
2. Validate structured findings against the saved revision. Each has a block location, exact excerpt, category,
   reader impact, optional proposed edit and relevant evidence IDs. Reject unknown references and mismatched
   excerpts. Group repeats and link existing claim issues instead of duplicating them. Allow an empty result.
3. Store findings separately from article HTML. Distinguish pending, completed, failed and stale reviews.
   Reject stale changes if the revision or supporting evidence changed. A reviewer cannot write the draft,
   approve claims or publish. Staff decisions create the audit trail. Compare each accepted edit against the
   original for changes in quantities, attribution, scope and certainty.

## Choosing writing models

Refresh the shortlist before the pilot. Record the date, task and settings alongside each comparison.

- The [AI Writing Benchmark](https://aiwritingbenchmark.com/) snapshot from December 15, 2026 at 4:25 p.m.
  Pacific ranked GPT-6.1 Sol first for English articles and blogs, Claude Sonnet 5.5 for explanations and Claude
  Fable 5.2 overall. It uses [AI judges](https://aiwritingbenchmark.com/results/). Its [changelog](https://aiwritingbenchmark.com/changelog/)
  dates GPT-6.1 Sol's entry to October 1 and GPT-6.3 Astra's to December 11. Coverage varies by model and task.
  Include current challengers in the trial. The category lead alone cannot establish a winner for long guides.
- [Every's June 16, 2026 editorial benchmark](https://every.to/benchmarks/writing-benchmark) found a large gap
  between catching planted writing patterns and choosing the same edits as a senior editor. Use its test design
  to assess review quality. Its four models predate the December comparison.

At the end of the pilot, compare Astra and the top eligible models on the same briefs, prompts and evidence.
Keep the original drafts without editorial rewrites. Randomize sample letters per brief and let the store
owner choose a favorite, tie or reject all before revealing model names. Record the actual returned version
and usage separately from the requested model. Exclude duplicate aliases from the comparison.
Include a buying guide, an explanatory article and a draft with thin evidence.
Have an editor rank usefulness, voice, citation support and minutes to publication. Separately give each
reviewer the same fixed drafts with known issues and clean controls. Measure missed factual issues, unnecessary
edits, accepted suggestions and cost per reviewed article. Disqualify edits that invent support or alter quotes.
Choose the writer and reviewer independently and record exact model versions, settings and rubric hashes.

## Shopify write boundaries

**Article submission.** Freeze the reviewed revision and approved destination. Read the latest remote article,
compare ID, normalized content, visibility, handle and update time, and stop on divergence. Serialize competing
Merchant Kit commands per article. The Shopify read and update are separate operations, so external concurrent
edits remain possible. Verify the returned and refetched state. Retain the prior snapshot for recovery.

**Unknown outcome.** Claim a command before sending it. On timeout after create, look up the intended blog,
handle and content fingerprint and show likely matches. Require staff confirmation to attach an ambiguous
match. Block another create until reconciled. On update, reread by GID. Store the confirmed ID and hash. Never retry creation, publish or unpublish automatically. Keep a live article live on
local autosave. Saving a hidden copy of a live article must never silently unpublish the original.

Scheduling uses Shopify’s publication date on a hidden article. Require a fresh confirmation of the blog,
approved revision and future time. Lock the scheduled revision until cancellation or publication is verified.
Rescheduling and canceling change only the publication fields. A lost response requires reconciliation.
Shopify owns the timer. A writing task never has authority to publish.

## Deployment and operations

1. **Prepare.** Use the existing `worker/wrangler.jsonc` and Wrangler from `apps/merchant-kit`. Separate
   development and production bindings and secrets. Provision private R2, queue and dead letters in phase 3,
   optional Vectorize and AI when needed, and Workflows in phase 11. Add typed bindings to `Env`. Keep flags
   off until resources, permissions, budgets and monitoring are ready.
2. **Change safely.** Generate additive Drizzle changes from the canonical schema with
   `pnpm exec drizzle-kit generate --name <what-changed>` as described in [the database guide](database.md).
   Use schema-built test databases via `worker/tests/database.ts`. Never run, replay or test migrations in
   local verification. Follow the existing release process for applying schema changes.
3. **Verify.** Run focused Vitest coverage for the changed admin and Worker paths. Include two shops, expired
   staff access, duplicate and out-of-order delivery, rate limits, concurrent edits, source withdrawal,
   reinstall and deletion. Exercise actual flows through the integrated browser at desktop and mobile widths,
   with keyboard and accessible names. Check that private sources stay out of the article export. Finish with `pnpm verify` at repository root.
4. **Release.** Deploy backward-compatible storage and disabled Worker handlers before any producers or UI.
   Follow [the Worker deploy guide](sync-worker.md) and [Shopify release order](releasing.md). Enable per shop
   in dependency order. Test one harmless operation before raising limits. A feature switch must stop the
   server action as well as hide the control.
5. **Measure.** Show last attempted check, successful fetch, saved change, complete scan and index completion
   separately, with UTC timestamps rendered in shop time. Track active documents, skipped items, retained R2
   object bytes by source and revision, chunk counts and vector dimensions. Label index sizes as estimates.
   Report shared D1 usage separately from per-shop logical bytes. Reconcile manifests against object inventory.
   Keep raw article bodies, URLs with sensitive query strings, prompts and tokens out of logs.
6. **Control cost.** Measure one complete Shopify scan, one approved feed refresh, an unchanged repeat and
   one draft before setting limits. Forecast monthly usage from retained object bytes, D1 reads and writes,
   queue and Workflow operations, indexed dimensions, model input and output units and cadence. Compare with
   actual billing. Cap each shop's concurrent runs, pages per scan and daily model spend. Alert on dead letters,
   overdue sources, stuck leases, cleanup failures and material increases in cost or existing Worker latency.
7. **Disable and erase.** Pause producers first, fence active work and preserve read access to saved drafts.
   Drain or park compatible queue messages before removing handlers. Never reverse a release by dropping data.
   Extend `pauseInstallation`, `endInstallation` and `eraseShop`. Uninstall stops work. On disconnect remove
   source eligibility, cancel queued reads and purge retained source copies, excerpts and vectors according to
   policy. On `shop/redact`, complete idempotent deletion of that installation's D1 records, R2 objects,
   vectors and retained job artifacts. Track cleanup to completion without retaining content. Recheck generation
   before deletion so delayed events cannot erase a new installation. Leave merchant-owned Shopify content intact.
