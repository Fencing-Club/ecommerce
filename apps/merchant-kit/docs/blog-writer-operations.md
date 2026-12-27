# Blog writer workspace pilot

The [editor](blog-writer.md) works on its own. The Worker exposes the optional workspace only to allowlisted
shops with verified online staff sessions. An owner initializes the shop. Other editors need product read and
online store page write permissions. Background jobs use the offline token for reads only.

## Optional web research

Set the Worker secret `FIRECRAWL_API_KEY` to enable **Web search** for authorized workspace editors.
For local development, keep it in the ignored `worker/.env.local` next to the Wrangler configuration.
Each submitted question makes one Firecrawl search for up to four pages with main content extraction.
Charges vary by result. The workspace reserves up to ten questions per shop per UTC day before sending
requests, including attempts that time out. This allowance is separate from model generation.

Only the submitted questions go to Firecrawl. The Worker signs each selected passage, title and URL for
the installation. A saved pin retains that snapshot through subsequent runs without contacting Firecrawl
again. Review links and dates for currency before reusing them.

Automatic web research defaults to off. Owners can enable it for new drafts. Allow two initial
questions and one optional follow-up. The Worker skips optional research if it would exceed the
remaining allowance. Every model call consumes the daily budget. Allow 14 calls for the core workflow
including both answer checks and the final reviews. Allow one for library selection, two for web research,
two for follow-up, two for an outline revision, two for passage comparisons and up to three for links. A job can pause at the
budget limit. Resume it after the allowance renews. Grading runs separately in Langfuse.
Private run downloads include the candidate excerpts and model responses. Evaluation exports include
the research summary alongside the draft input. Treat both exports as private store data.

## Prepare an isolated test installation

1. Use the existing [release process](sync-worker.md) and [database guide](database.md). Apply the additive
   workspace schema through release automation. Prepare private R2 bucket `merchant-kit-blog-content` and queues
   `merchant-kit-blog-jobs`, `merchant-kit-blog-dead`, `merchant-kit-blog-fetch`, `merchant-kit-blog-clean`
   and `merchant-kit-blog-embed`. Provision the `merchant-kit-blog-articles` Vectorize index with 1,024 dimensions
   and cosine distance in the target Cloudflare account. Production builds always retain these bindings.
   Use `BLOG_WRITER_BINDINGS=enabled` to include them on a development server.
2. Set `BLOG_SHOPS` to comma-separated exact myshopify.com domains without spaces. Empty disables admin
   access and dispatch. Set `BLOG_FEEDS` to comma-separated reviewed public HTTPS feed or sitemap URLs without
   credentials, query strings, ports or redirects. Verify the origin, publisher consent and permitted uses.
3. Open Blog writer as the owner. New workspaces sync Shopify content daily. Check **Sources** for missing
   permissions. The **Shopify content** switch controls products, pages and articles together. Verify **Sync now**
   and the last sync times. Turn the switch off and check that all three scans stop while external publications
   keep their schedules. Up to 64 sources can sync. [Shopify sync](blog-writer-shopify-sync.md) covers bulk
   exports, daily changes and recovery. Recent feed excerpts use at most
   1.5 MB and 50 items. [Publication imports](blog-writer-ingestion.md) use a separate paginated archive.
4. After provider, retention and disclosure approval set `OPENROUTER_API_KEY`, `LANGFUSE_PUBLIC_KEY` and
   `LANGFUSE_SECRET_KEY` as Worker secrets. Verify the four [primary rules](blog-writer-pipeline.md#coverage-and-replay) at 100% of their respective observation names, the six
   [targeted retry rules](blog-writer-pipeline.md#replay), seven active evaluators and the `merchant-kit` prompt label.
   `BLOG_MODELS` is an optional JSON binding with `writer`, `reviewer` and `editor` model IDs.
   Writing and editing default to `openai/gpt-6.3-astra`. Review defaults to `google/gemini-4-carbon`. Set `BLOG_MODEL_OPTIONS` to a comma-separated list of reviewed OpenRouter IDs to allow owner overrides. Enable AI in Activity only after checking access and charges.
   The daily cap counts generation and editorial calls in UTC. Langfuse grading is billed separately.
   Budget for four checks per draft or revision, with two extra on 25% of writing runs. A first draft and
   its revision therefore use eight or twelve article checks. A short edit uses three checks.
   Allow one check per proposed or saved internal destination and one per skipped group. Each failed judge
   can run once more. The dedicated Langfuse connection is `blog-writer-openrouter`.
   Replay frozen cases sequentially, waiting for complete grades before sending the next. A burst of
   simultaneous articles paused the graders during calibration even with a positive OpenRouter balance.
   Check the evaluators assigned to each rule, since older paused definitions remain for history.
5. Start with exports. To test online handoff, release the optional Shopify scope, grant it on request,
   then set `BLOG_WRITES` to `draft`. The separate `publish` setting also permits publishing, live updates
   unpublishing and scheduled publication. Scheduling requires an approved saved revision and an online staff
   token. Shopify owns the timer. A future publishDate with isPublished false must round-trip through publishedAt.
   Changing a schedule updates the timestamp only. Cancellation must read back a hidden article with no future date.
   No publishing token is stored in the job queue. Turning off the Worker will not cancel an existing Shopify schedule.
   Never retry a mutation after an unknown outcome. Reconcile by Shopify article ID.
   Confirm hidden creation, staff denial and a conflicting remote edit in a development shop before release.

## Storefront links

Store references use ordinary anchors. For example, a product link has
`class="mk-reference" data-reference-type="product" data-product-id="123" data-product-handle="scale"`.
Pages and articles use the same pattern with `page` or `article`. The ID is the decimal part of the
Shopify global ID. Treat it as a string. Use the href for navigation even when no widget is installed.
The Worker checks the store's published URLs against these IDs before sending article HTML to Shopify.
Markdown exports use standard links. Editing Markdown in place keeps the metadata for unchanged URLs.

## Operations and limits

A single versioned D1 manifest per shop commits heads, approval decisions and jobs together. Private R2
stores revision bodies, source text, run inputs, outputs and raw evaluation results. The minute trigger picks
one step per due shop, up to ten shops. Writing jobs queue the next ready step after committing each result.
Cron recovers missed deliveries. Failed jobs record a step and a sanitized failure category for operators.
Langfuse can return grades before the last evaluator charge. The Worker checks incomplete charges
again after 2, 5 and 15 minutes while automation is enabled. It preserves the scores and completion
time and never reruns a grader to collect a price. Missing charges keep the total marked partial.
A five-minute lease protects each delivery. A timed-out charged
step needs investigation. A response that hits the output limit records the provider’s reported cost
and stops without using partial text. Retry manually only after checking the cost and model settings. A writing task over 30 minutes late waits for explicit retry. Pause syncing or AI
in Activity to stop new work. Monitor blocked jobs, missing scores, queue dead letters and storage.
Use **Download private run data** for a single job or **Download all evaluations** for backtesting across versions. Treat these files as confidential.

Keep the `merchant-kit` label on `blog-writer/review/answer`. An article commissioned from a brief
uses two extra reviewer calls, one per draft. A manual revision with an inherited brief gets a fresh check.
The independent reviewer sees the original intent, visible body and eligible sources. It cannot use the
editor’s narrower pitch or the generated headline as proof. The Worker verifies the passage and source IDs.
Evaluation exports preserve the original grades, the independent review and the resulting grades separately.
The latter can only reduce a ten-point score. Five-level historical scores stay unchanged.

The pilot uses bounded keyword search, Vectorize, private article archives and queue checkpoints.
Search Console reports require a connected property. A manifest approaching
1.65 MB needs partitioning before sustained use. The displayed bytes measure the active source snapshots
and referenced article versions, not total provider billing. Superseded objects are swept after a grace
period. Disconnect removes retrieval access. Historical drafts can contain copied excerpts. Uninstall
pauses the workspace. Redaction removes the installation's bucket prefix and D1 record. Verify provider
retention, trace erasure and reinstall handling before onboarding real shops. The [backend design](blog-writer-backend.md)
describes the intended larger deployment.
