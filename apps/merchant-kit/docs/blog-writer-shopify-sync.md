# Shopify content sync

An owner enables products, pages and articles together. The app uses the installation’s offline read
token. Published content is the only material available for writing. External feeds keep separate schedules.

## Import path

- Enable the [Blog Writer bindings](blog-writer-operations.md) and release the additive `blog_catalog`
  table through the [database release process](database.md) before deploying this Worker.
- Enable **Bulk queries** in Shopify's Dev Dashboard under **Merchant Kit → Settings → Access requests**.
  Shopify can disable [bulk queries](https://shopify.dev/docs/apps/build/apis/graphql-admin/bulk-operations/queries#enabling-access-to-bulk-operations)
  after inactivity. Bulk mutations are unnecessary for sync.
- Owner requests and daily checks send all three messages to `BLOG_JOBS` in one batch. Cron recovers expired
  leases. Each job reads up to [250 products](https://shopify.dev/docs/api/usage/pagination-graphql) or
  100 pages or articles at a time to bound the amount of body text held in memory. Small sources and
  most daily changes finish in one request.
- When the first page has more results, the Worker checks whether more than 250 records remain.
  It requests only pagination metadata, using the same cursor and filter. It follows ordinary cursors
  for up to 250 remaining records. Larger results start one
  [Shopify bulk query](https://shopify.dev/docs/api/usage/bulk-operations/queries) for the full matching
  set before any records are staged. The first status check is due after one second. While the export
  is running, the Worker checks again every five seconds. Never use partial results. Count root records
  only once the export finishes. Consume complete JSONL lines in bounded chunks, normally up to 400 records
  or 4 MB, with smaller batches of 40 for article embedding. A follow-up queue message resumes at the
  last saved byte offset. Signed URLs stay out of D1, queue messages and responses.
- If Shopify denies the app's bulk query at launch, the Worker keeps the first page and follows the
  normal Shopify cursors. A denied product, page or article read still stops the job. At Shopify's
  [25,000-record pagination limit](https://shopify.dev/docs/api/usage/pagination-graphql), the Worker
  keeps the last complete catalog. Enable bulk queries and retry to restart the affected source.
- D1 stages each batch by installation, source, Shopify GID and generation. Indexed articles use the
  existing private R2, embedding queue and Vectorize path. Jobs can finish in any order. One workspace
  update makes all three generations visible to the editor and writing pipeline. A canceled or stale
  ticket cannot publish a snapshot.
- Daily checks include updates from one minute before the last successful scan started. Unpublished
  items withdraw earlier records. A full reconciliation every seven days or after 14 generations removes
  hard deletes. The daily sweep reclaims superseded generations older than a day. Uninstall cleanup
  cascades from the installation.

## Operate and recover

Check **Sources** for per-type progress. A percentage needs a total for every source. Counts during an
import represent Shopify records processed, including records checked for publication. Completed counts
represent usable published references. Daily refreshes show changes instead of the whole catalog.

Transient failures retry with increasing delays. The last completed catalog stays readable. **Try again**
resumes incomplete sources. An expired download restarts that export. **Review Shopify access** is for
permission errors. Turning off sync invalidates pending work and leaves the last completed catalog in place.
Use a development store to check a first import, an unchanged refresh, unpublishing and cancellation.
