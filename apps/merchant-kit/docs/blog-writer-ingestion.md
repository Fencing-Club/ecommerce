# Import a publication

Open **Sources** as the store owner. If publication syncing is off, enable it in **Activity**. Choose full articles, enter an
approved HTTPS sitemap, RSS or Atom URL, and set the article path. For a mixed storefront sitemap, start with
the blog folder. Preview the links, check permission and connect. A feed lists only the items the publisher
includes. Choose a sitemap or sitemap index to backfill older posts. Recent feed excerpts remains a separate,
bounded option.

Inspect articles shows current work, an import status filter and a comparison of the first 3,500 characters
of page text and saved text. Search includes only ready articles. Uncertain pages stay out of briefs. Check
the reason and sync again after correcting a problem. Pausing stops new work and leaves existing ready
articles accessible. Disconnect removes access immediately and schedules private data deletion.

## Scheduled refreshes

Weekly sources become due seven days after their last successful import. Each scheduler pass queues every due source for the selected store once. The minute scheduler queues a
refresh when the workspace and source are enabled and no refresh is active. New publications default to weekly. Daily checks are optional. Pause a source to stop polling while keeping saved articles searchable. Resume queues overdue work on the next scheduler pass. Shopify content has its own schedule.

For an approved full-article source, operators can record import settings in the private source record.
These settings apply to backfills and subsequent refreshes. They do not change the store's other sources.

- A private `baseline` object can list URLs excluded in an earlier review. New links still go through the normal checks.
- Use `directChildren` with a folder prefix ending in a slash to omit nested category and tag pages.
  Use `excludedPaths` for reviewed URLs that should stay out of future imports.
- Use `language` for sites that need a fixed `lang` query on the robots file and article pages. The
  sitemap URL stays unchanged. The crawler checks the original and localized paths against the robots
  rules and requires the localized page to identify the original URL as canonical.
- Use `headlines` for an approved HTML blog index with linked headings inside article cards.
  Only the listed links are discovered. Already indexed articles are retained when they roll off the
  index. This mode finds new links and does not check older pages for edits. Prefer a sitemap for
  complete history and modification dates.

## Processing

```mermaid
flowchart LR
  A[Owner confirms source] --> B[Check approved URL and robots.txt]
  B --> C[Read sitemap index or feed]
  C --> D[(D1 URL tasks)]
  D --> E[Parallel fetch queue]
  E -->|Nested map| C
  E --> F[Strip navigation, ads and boilerplate]
  F -->|Confident| H[Original paragraphs]
  F -->|Ambiguous with consent| G[Langfuse prompt and OpenRouter]
  G -->|Validated ranges| H
  G -->|Invalid or over budget| J[Needs review]
  F -->|Listing or restricted| K[Skipped]
  H --> L[(Private R2)]
  L --> M[Embedding queue and Workers AI]
  M --> N[Private vector and D1 signature]
  N --> O[Scoped search]
  O --> Q[Compare related articles and verify supporting passages]
  O --> R[Manually pinned evidence]
  M --> P[Vectorize]
  P --> O
```

Each URL has one D1 task per source and installation. A discovery delivery inserts up to 150 links, then saves
its cursor. Deliveries claim batches of up to 40 tickets. Each ticket is consumed once with a conditional
update. The coordinator recovers expired tickets, while successful workers immediately dispatch the next
stage. Separate queues allow six fetches, three cleanup calls and four embedding deliveries concurrently.
Limits apply across the deployment. A publisher's crawl delay switches that source to one delayed fetch
at a time. Preview supports delays up to 15 seconds. The robots check, index and article requests honor
Retry-After up to one day. For HTTP 429 and server errors the Worker retries an index up to six times
with increasing delays. Individual pages get three retries. For robots and index failures, the Worker
logs the request type, status and minimum wait without storing the URL or response text in logs. A successful sitemap
last-modified match or page ETag avoids repeat processing. An unchanged article digest reuses its vector.
Earlier articles remain in the archive when a rolling feed drops them. Use disconnect to retire a publication.

The crawler follows same-origin links from approved XML documents or configured headline indexes. It checks robots rules, rejects
redirects, respects restrictions on article indexing, filters path prefixes and ignores common marketing
parameters. Discovery supports up to 50,000 entries per sitemap, 50 MiB of expanded XML and 3 MB per page.
JavaScript-only pages, gated text, cross-origin sitemap hosts and unsupported formats need a different source.
Source byte counts measure current saved article JSON, excluding vectors, raw samples and database overhead.

## Configuration and quality checks

Use the [workspace setup](blog-writer-operations.md). Provision the fetch, clean and embed queues before
enabling the bindings. The owner must enable automation and opt into source cleanup. The
`blog-writer/cleanup/blocks` prompt is pinned at the start of the crawl. The configurable `BLOG_CLEAN_MODEL`
defaults to `deepseek/deepseek-v4.1-flash-1017`. The model selects ordered block ranges. It cannot supply
replacement copy. Bounded inputs, listing detection and range checks protect the saved text. The separate
`BLOG_CLEAN_DAILY_LIMIT` defaults to 100 calls per installation per UTC day. Over-budget and ambiguous
outcomes go to review. A manual refresh can retry them. No cleanup request is needed for confident pages.

Workers AI embeds full accepted articles with `@cf/baai/bge-m3`. The private R2 record carries the
installation, the connecting staff member's scoped identifier, source, article version and model. Staff
access follows the same store permissions as other evidence. No client supplies the owner or namespace.
The Blog Writer build binds `merchant-kit-blog-articles`, a 1,024-dimensional cosine index. Vectorize
searches the installation namespace. Matches must pass installation, owner, source and current version
checks in D1. If the query fails or returns no usable matches, the Worker scans D1 sign signatures
across up to 65,536 candidates and reranks the shortlist with full R2 vectors. A successful upsert can
take time to appear in queries. Sync existing sources again to index cached articles without re-embedding them.

To compare cleanup models, keep a private JSON array of Langfuse pairs outside Git. Include observation `id`,
original Markdown `input` and prior cleaned `output`. For a hand-reviewed listing add `expected` set to
`listing`. An optional `result` holds a cached status and ranges. Run `node scripts/blogWriterExtraction.ts
<file>` in Merchant Kit for offline scoring. Append `--run <model-id>` for each live comparison run after
setting the credentials. Live runs bill every eligible pair per model. Use a bounded sample.

Retained-line F1 measures agreement with earlier output on normalized lines of 20 or more characters,
weighted by character count. Review precision, recall, listing rejections, errors, latency and cost together.
Old output can contain boilerplate or miss passages. Check new domains against the source text directly.
