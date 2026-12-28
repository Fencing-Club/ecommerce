# Blog Writer implementation plan

[Blog writer](blog-writer.md) helps a merchant research, write and review articles. Any store can start with
a blank draft and a reader question. Store content is optional evidence. The owner decides where an article
goes. No storefront integration or catalog editing permission is required.

The design reference is **FencingClubWebsite.pen → Merchant Kit → Blog writer**, boards 01–40.
Boards 29–40 cover the [monthly research and Opportunities proposal](blog-writer-opportunities.md)
and await design approval. See the [Cloudflare backend](blog-writer-backend.md) for the data flow,
access checks, job contracts and rollout sequence.

## Current status

The embedded editor and optional [workspace pilot](blog-writer-operations.md) now share the Worker.
The pilot implements a bounded path through the phases below. The release criteria remain the acceptance
plan for production. Development-store acceptance, privacy approval and provisioning are outstanding.

## What to ship first

1. Deliver the editor and reference search together. Test on a store without posts and on stores with multiple
   blogs. Keep writing available even when a source is unavailable.
2. Compare the downloaded draft and exported article to verify that private references stay private.
3. Add a Cloudflare workspace when server persistence is ready. Keep export independent of sync,
   AI, Shopify write grants and publishing.

## Release map

Each row can ship once its listed prerequisites are available.
Numbers in **Needs** are the direct dependencies. Independent rows can run in parallel. Use the common responsive,
permission and recovery states on boards 22 and 24 in every release.

| Phase | Merchant outcome | Needs | Boards | Engineer-days |
| --- | --- | --- | --- | ---: |
| 1 | Write a rich article and keep a portable draft | Existing admin | 01, 11, 18, 21 | 2–3 |
| 2 | Search published sources and insert references | 1 | 01, 02, 14 | 1–2 |
| 3 | Enable private workspace storage and inspect operations | 1 | 02, 19, 24 | 3–5 |
| 4 | Refresh Shopify references and detect stale content | 3 | 02, 03, 10, 19 | 3–5 |
| 5 | Plan ideas and dates manually | 3 | 05, 06, 08 | 3–5 |
| 6 | Add server history and import to the Tiptap editor | 3 | 10, 11, 15, 16, 21 | 5–8 |
| 7 | Review changes and publish deliberately to Shopify | 6 | 13, 15–18 | 4–7 |
| 8 | Connect and monitor approved publications | 3 | 03, 04, 19 | 3–5 |
| 9 | Search eligible evidence and inspect citations | 4 or 8 | 03, 13, 19 | 3–5 |
| 10 | Generate and approve ideas | 5, 9 | 06, 07 | 3–5 |
| 11 | Schedule a draft and review evidence and writing | 5, 6, 9 | 08, 09, 13, 19, 23 | 5–8 |
| 12 | Revise a passage and review link suggestions | 6, 9 | 12–14, 23 | 4–7 |
| 13 | Plan a set of articles | 1, 5 | 01, 08, 20 | 2–4 |
| 14 | Rehearse rollout and verify the enabled features together | Chosen release set | 18, 19, 22, 24 | 2–3 |

**Budget choices** for one engineer familiar with the app, including focused tests and browser checks. Each line
is cumulative for the phases shown. Add phase 14 once for a production pilot of any chosen set.

| Stopping point | Phases included | Engineer-days before pilot |
| --- | --- | ---: |
| Writing, reference search and portable files | 1–2 | 3–5 |
| Manual writing through publication, with live Shopify reads | 1–3, 6–7 | 15–25 |
| Manual publishing plus scheduled planning and Shopify sync | 1–7 | 21–35 |
| Scheduled local drafts from Shopify evidence, with manual ideas and Shopify handoff | 1–6, 9, 11 | 25–41 |
| All core features | 1–13 | 41–69 |

Allow **43–72 engineer-days** for all core features and one pilot. The earlier 17–29 day estimate covered a
smaller rebuild with Shopify draft handoff. The full design adds an editor, version comparison, publishing
recovery, assisted revisions, batch planning and operational controls. Re-estimate after the scope tests in
phase 1, HTML round-trip trial in phase 6 and retrieval sample in phase 9. Ranges exclude content production,
merchant review, external approvals, provider fees and the optional tracks below.

## Release details

### 1. Writing and export

Use the deferred /blog-writer page with Polaris 2 and Tiptap. Keep plain title and rich body separate.
Provide keyboard formatting, copyable body HTML, a reader-facing HTML download and a private editable draft.
Mark unsaved work, protect navigation and let writers reopen their files. No new storage binding or write grant.

**Exit** after a writer can author, download and reopen a draft, discard changes, use the editor on a phone
and export without changing Shopify. Hiding the page leaves downloaded files intact.

### 2. Reference search

Offer product, page and blog post searches under current staff authority. Request page access only on demand.
Check publication status, derive URLs from Shopify and offer manual web addresses. Adding a reference to
research and inserting a public link are separate actions. Keep the user's place when linking a selection.

**Exit** after checking private, scheduled and unavailable records, repeated URLs, empty results, denied access
and a stale search response. The editor still works if Shopify search is offline.

### 3. Cloudflare workspace and activity

1. Clear the [data-use and access gates](blog-writer-backend.md#access-and-data-use). Add a verified capabilities
   endpoint, per-shop switches, a settings record and installation identity. An unavailable workspace leaves
   writing and export operational.
2. Introduce the D1 job ledger, outbox, private R2 store and dedicated queue routing. Add bounded dispatch,
   per-shop limits, cleanup, redaction and a minimal activity page. Use a harmless dev job that stores and
   retrieves a test document to prove the path before any ingestion.
3. Instrument attempts, last success, stored bytes and failure details. Document provisioning, pausing, replay
   and deletion in the app's operations docs as those capabilities ship.

**Exit** when duplicate delivery produces one committed result, one shop cannot access another's document,
failed work can be retried, and uninstall during a run prevents late writes. Verify existing checks and Shopify
event processing still work. Pause dispatch and intake while preserving reads and cleanup.

### 4. Shopify reference sync

1. Offer an initial scan and manual refresh of products, pages, blogs and articles. Add daily
   incremental refresh with saved cursors, deduplication, throttling and a periodic full reconciliation for
   removals. Split progress and errors by resource class. Use live reads for publication checks.
2. Store canonical URLs, IDs, status, timestamps and hashes. Save permitted changed text in R2. Exclude
   unpublished content from public evidence. Offer a separate draft-overlap check with minimal private metadata.
3. Show freshness and usage for Shopify as a distinct source. Revoke eligibility immediately on access loss.
   Preserve the last good snapshot through transient failures and label it stale.

**Exit** after a partial scan, resume, duplicate page, unchanged rerun, unpublish, delete and permission loss.
An interrupted scan must never retire unseen items. Disabling sync retains live reference search.

### 5. Manual planner

1. Add voice, language, formatting, author and destination preferences. Create, edit, approve, defer and archive
   ideas with a brief, a reader question and optional reference links. Provide manual topic entry and a bounded
   CSV preview with duplicate and invalid-row reporting. Keep Search Console disconnected.
2. Deliver the month calendar, mobile agenda and accessible date controls. Persist the shop time zone and show
   the resolved instant. Keep writing tasks separate from Shopify publication dates. Only an approved
   article can be scheduled for publication in phase 7. Existing tasks keep their original behavior.

**Exit** when rescheduling, canceling, daylight-saving ambiguity and a missed date have clear outcomes.
Writing tasks never publish an article.

### 6. Local library, editor and history

1. Separate local drafts, linked Shopify drafts, published articles and unsent edits. Support a blank document
   and explicit import of one article via App Bridge. Preserve original HTML and Shopify identity for comparison.
   Test a representative sample of tables, images, links and custom HTML before finalizing the editor schema.
2. Extend the [Tiptap editor](https://tiptap.dev/docs/editor/getting-started/install/vanilla-javascript) mounted
   by the Preact page in phase 1. Use the [open-source editor](https://tiptap.dev/pricing) and the Worker for
   AI requests. No paid Tiptap AI plan is assumed.
3. Implement accessible formatting, slash insertion, heading levels, table controls, links, images and alt text.
   Keep titles, handles and SEO fields plain text. Add author, blog, tags, excerpt and existing Shopify media
   selection. Sanitize import, preview and export. Flag unsupported markup and require review before conversion.
4. Autosave local revisions with expected version checks, explicit saved/unsaved states and leave protection.
   Add version comparison, restore as a new revision and recovery after a failed save or stale tab.

**Exit** when an editor can import, edit, reload, restore and export safe HTML without a Shopify mutation.
Verify clipboard, keyboard, focus, tablet, 320 px layout and failed autosave. Fall back to read-only history
and HTML export if the editor is disabled.

### 7. Staff review and Shopify publication

1. Add manual claim and source review, private notes, link checks and a sanitized preview of the exact revision.
   Show destination, URL, metadata, visibility and differences against the current Shopify article. Editing
   invalidates affected approval. Keep the current handle unless a change is deliberate.
2. Release **Save Shopify draft** first. Then gate **Publish**, **Update live article** and **Unpublish**
   separately. Require a fresh user action and permission check for each. Handle remote edits, uncertain writes
   and reconciliation before retry. Keep an unconfirmed result out of the published count.
3. Allow staff to schedule the approved revision with Shopify. Confirm the destination blog and local time,
   read the stored publication date back, and require a separate confirmation to reschedule or cancel.
   Verify visibility with Shopify when the date passes.
4. Keep publishing optional. Always offer independent export. After a confirmed change show the article URL and state.

**Exit** after proving hidden creation, updating the same ID, a stale edit, a lost response, staff denial,
unpublishing and independent export. Disable Shopify writes while local editing continues. Reverting published
content requires a reviewed revision and another explicit update.

### 8. External publications

1. Preview an approved sitemap, RSS or Atom URL. Confirm host, rights,
   sample items, frequency, item limit and exclusions. Add manual, daily and weekly runs. Explain unsupported
   sites and allow individual references without launching an unrestricted crawler.
2. Fetch within limits, normalize, deduplicate, store approved text and report skipped items. Record last check,
   last successful fetch, saved changes, search availability and usage independently. Implement pause, resume,
   disconnect and cleanup before enabling recurring runs.
3. [Backfill publications](blog-writer-ingestion.md) with separate fetch, cleanup and embedding queues.
   Check saved samples and search isolation before enabling a store.

**Exit** when an unchanged feed, bad redirect, malformed item, blocked host, timeout, duplicate URL and disconnect
during ingestion have predictable outcomes. Pausing refresh keeps the last permitted snapshot visible.
Disconnect removes it from retrieval immediately. Shopify sync continues independently.

### 9. Evidence search

1. Build a source-neutral query over either phase 4 or 8. Ship keyword matches and explicit source selection
   first. Add chunking, embeddings and Vectorize behind a separate switch after the provider review.
2. Return eligible excerpts with document version, heading and canonical link. Show inclusion and exclusion,
   freshness, missing evidence and the reason for a match. Allow a reviewer to pin or reject a reference.
3. Assemble a small human-rated query set across several stores with useful, irrelevant and unavailable results. Compare
   keyword and combined results, latency and cost before choosing defaults. Record embedding version and usage.

**Exit** when disconnects, source changes and another shop's similar documents cannot leak into results.
Rebuild the index from stored snapshots and verify keyword search still works with vectors disabled.

### 10. Assisted ideas

1. Start from a customer question or a brief. Show the selected evidence, voice and requested count of 1–10.
   Save candidates with rationale, audience, supporting links and potential overlap.
2. Compare with existing published articles, opted-in private draft metadata and the backlog. Mark unavailable
   comparisons. Allow edits, selection, dismissal and retry. Only approved ideas enter the backlog.

**Exit** when repeated requests cannot duplicate accepted ideas, a thin evidence set can return fewer ideas,
and an approval never schedules drafting. Switch off generation without affecting manual planning.

### 11. Scheduled drafting, evidence and writing review

Use OpenRouter with `openai/gpt-6.3-astra` as the initial writing model. Pin prompt versions from the
existing Langfuse project and record each revision for review. Keep the model configurable per task.

1. Add explicit **Write now** and **Schedule writing** actions for approved manual or generated ideas. Snapshot
   the brief, constraints and chosen sources. Dispatch one Workflow per occurrence. Show progress, cancellation,
   missed jobs, retry and budget blocks.
2. Retrieve evidence and write one coherent article. For long or complex briefs, offer an editable outline
   before drafting. Check claims and optional links. Save the candidate and enqueue all automated evaluations
   atomically. Keep unsupported claims visible and private evidence separate
   from publishable citations. A reviewer resolves or removes unsupported material before release.
3. Run **Writing review** on the assembled revision after the evidence and link checks. Base this pass on
   [deslopify-writing](../../../.agents/skills/deslopify-writing/SKILL.md). Give it the intended reader,
   purpose, store voice and approved evidence. Have it read the whole article for missing specifics, inflated
   claims, repeated openings, generic advice and leftover drafting notes. Preserve quotations, precise terms,
   qualifications, humor and deliberate repetition. Never estimate whether AI wrote the text.
4. Show findings next to the affected passages. Lead with factual and publication issues, then optional style
   suggestions. For each, show the shortest useful excerpt, why it matters and the smallest supported change.
   Group repeats. Route missing evidence back to claim review. Let staff edit or dismiss each finding. A clean
   review can return no findings. A failed review shows **Review unavailable** and can retry on the saved
   revision without regenerating the article.
5. Keep generation local even when phase 7 is enabled. Let staff review, edit and export without publication
   access. Retain competing edits if the destination has changed.

**Exit** when duplicate delivery, a canceled run, a changed draft, a withdrawn source, a provider outage and a
missed schedule each leave at most one candidate per occurrence and **zero Shopify writes**. Pause new runs
without losing work. Resume missed work only by explicit choice.

For the [writing review](blog-writer-backend.md#writing-review), verify that an unsupported promise and a
placeholder citation go to evidence review, a repeated introduction gets one suggestion, and an accurate quote
and a clean article remain unchanged. A style suggestion alone never blocks publication. Only staff can approve.

### 12. Assisted editing and links

1. Offer selected-text rewrites, title variants and whole-article polish. Compare the proposal with its exact
   base. Accept as one undoable editor change or dismiss. Invalidate stale proposals if the text changes.
2. Separate suggested product or page links from further reading. Check target visibility and URLs against
   Shopify, show anchor text and insertion point, and require individual acceptance. Hide unavailable suggestion
   types when store sources are absent. Recheck public links at publication.
3. Offer the same writing review on demand for imported, manually written or revised articles, independently
   of scheduled drafting. Preview individual fixes in Tiptap. On acceptance, save a new revision and recheck
   affected claims and links. Keep whole-article polish a separate, explicit request.

**Exit** when rejection changes nothing, undo restores formatting, stale output cannot overwrite typing and
private citations stay out of HTML. Each assistant action can be turned off without disabling Tiptap.

### 13. Plan an article set

Select approved ideas on related topics. Show their briefs and overlapping questions together. Confirm the selected
writing dates and any estimated generation cost. Without generation enabled, make manual tasks only.

**Exit** when individual failures can be retried without duplicating successful tasks. No batch publishes.

### 14. Pilot and release decision

After the release checks and recovery rehearsal, prepare a private set of articles for the store owner to compare. Use Astra and the
leading writing models available at that time. Run each on the same briefs and sources, shuffle the variants
for each article and reveal names and costs after the owner records a preference. Keep samples out of Shopify.

1. Exercise the chosen path end to end on a development store, including users with fewer permissions. Run
   the [release checks](blog-writer-backend.md#deployment-and-operations) and rehearse disabling each capability.
2. Try the same workflow with an empty store and a store with several blogs. Check search quality and verify
   that a complete draft and export work without a publishing integration.
3. Check duplicate jobs, unexpected writes, unresolved conflicts and aging sources. Measure accepted suggestions,
   editing time and cost per approved article. Pause the affected feature on failure.

4. Finish with the blind model comparison. Use identical frozen evidence and briefs, with independent judging
   and an owner decision. Keep feedback on every candidate, including rejected versions, within retention limits.

## Optional tracks

| Track | Earliest start | Extra days | Release condition |
| --- | --- | ---: | --- |
| Search Console topics, board 05 | 5 | 4–7 | Separate policy, consent and Google review. Limit purpose and deletion scope. Test disconnect without breaking Issues. Keep Google data out of model input. |
| Image generation, board 15 | 6 | 2–4 | Approve provider, rights, cost and retention. Preview and require alt text plus explicit save to Files. Existing image selection remains available. |

These estimates assume a single primary language per article, one active editor with conflict detection,
per-store source libraries and a staff-reviewed publishing model. Real-time collaboration, a full SEO research
suite, unrestricted crawling, publishing without approval and recovery of the deleted database are outside this plan.
