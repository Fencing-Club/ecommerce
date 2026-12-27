# Blog Writer content strategies

One installation can have its own default strategy. Each job saves the effective settings when it enters the queue. Changing the defaults leaves waiting jobs and retries alone. The current permissions, automation switch, research allowance and budget still apply. This contract is available to the backend before any settings screen ships.

## Run an editorial brainstorm

Send a workspace command with the current workspace version. The following override applies only to this batch. It also turns off automatic product suggestions for the resulting briefs.

```json
{
  "action": "discover",
  "version": 42,
  "strategy": {
    "schemaVersion": 1,
    "ideas": { "preset": "editorial" },
    "writing": {
      "approach": "editorial",
      "depth": "adaptive",
      "productLinks": "off",
      "relatedReading": "whenUseful",
      "research": "existing"
    }
  }
}
```

Only an owner can change `settings.strategy` through the settings command. Monthly discovery uses the saved defaults. Without saved preferences, the monthly job uses the search preset. Supply `strategy` on `discover` or `ideas` for one batch. A specific topic goes directly to topic development. Save `idea.writing` for a brief, then optionally override `strategy.writing` on a plan item or on the command that saves and schedules the brief. A named ideas preset resets all six weights before applying partial overrides. Omitting the preset retains unspecified weights. Writing preferences are independent.

## Find fresh subjects

Each automatic discovery request looks back at the store’s last eight completed batches with saved evidence. It skips the same versions of articles and products, search terms pitched in the most recent batch and keywords already assigned to saved ideas. It also skips paid web queries those batches already ran. A new version can return. When relevance is equal, products the planner has yet to see come first. The archive and keyword lists favor unseen options, then the least recently offered.

The planner reserves space for the latest five pitches, including those the editor held back. It fills the remaining space with relevant saved ideas, earlier pitches and published articles. When two options were last offered in the same batch, the planner favors subjects without phrases from recent pitches. A related subject can still make the list. The final similarity check compares against all saved ideas and published articles. Different sources can cover the same question, so fresh inputs alone cannot guarantee unique ideas.

When the archive has no unused material, the job ends before a model call. A strategy that puts search or product relevance alone in first place also needs at least one available keyword or product respectively. Other strategies can continue with the remaining evidence. An explicit topic or a writing brief can still use an older source.

## Rank the shortlist

| Factor in ideas.weights | balanced | editorial | search | product |
| --- | ---: | ---: | ---: | ---: |
| readerValue | 25 | 50 | 25 | 25 |
| searchOpportunity | 20 | 0 | 40 | 10 |
| productRelevance | 20 | 0 | 5 | 35 |
| sourceDepth | 15 | 25 | 15 | 15 |
| originality | 10 | 25 | 10 | 5 |
| relatedReading | 10 | 0 | 5 | 10 |

Weights are integers from 0 to 100. At least one must be positive. Zero disables the corresponding discovery path for search, products or related reading. Published coverage still informs duplicate detection. The library scout, targeted search retrieval and relevant shop excerpts share eight evidence slots. The planner can return fewer than five proposals.

The assessor receives the evidence and candidate-specific destinations without the weights. It rates each dimension from 0 to 10. A keyword pitch needs at least 7 for intent. The Worker multiplies intent by the verified opportunity score divided by 100 and rounds to the nearest point. An operator-supplied list without search results uses log demand relative to the largest volume in that list. A positive store score needs a matching destination, a verbatim excerpt, a stated benefit and at least 7 for fit. Invalid placements score zero and stay in the audit record. A missing destination after a successful lookup also scores zero.

Verified opportunities award up to 20 points each for log demand, lower difficulty and catalog overlap, 15 for the share of editorial results, 10 each for competitor coverage and an attainable existing position, and 5 for mixed shopping and editorial results. The score ranks editorial opportunities. It does not predict traffic. The highest scoring eligible query represents a group of overlapping results. Up to four secondary terms follow it into the editable brief. An existing article takes precedence, and a previously claimed secondary query suppresses a competing brief. Only the best eligible pitch per primary term is offered. Other pitches stay in the private scorecard.

Cloudflare sums each score times its weight and divides by the total weight. Ties favour reader value, evidence depth and finally stable proposal ID. Unsupported ideas and duplicates cannot win. If an active factor lacks data, the batch keeps its eligible proposals without naming a winner. If product relevance or search opportunity has the highest weight alone and no eligible item scores on that factor, the run records the gap and withholds a recommendation.

## Write and replay

Approach accepts `editorial`, `search` or `comparison`. Depth accepts `adaptive`, `concise` or `inDepth`. Research accepts `existing` or `asNeeded`. Set product links and related reading independently to `off`, `whenUseful` or `prioritize`. Prioritizing looks for more candidates while retaining the fit checks. Off leaves explicit evidence and existing links intact. Evaluation and publishing rules stay independent.

The two new Langfuse definitions live in `scripts/blogWriterPrompts.ts`. The Worker pins the prompt versions when the run starts. D1 keeps the settings and references to private R2 data. The assessment in the saved result includes candidate IDs, support, scores, link purposes, weighted contributions, unavailable factors and the winning margin. The trace records the strategy separately from model input.

For a read-only comparison, an owner can submit `action: "replay"`, the ideas job ID and a different `strategy.ideas` object. The response adds `replay.ranking` without changing any brief or calling providers. Replaying a shortlist cannot discover missing candidates. A missing factor requires new discovery or a zero weight. Older runs without scorecards need a fresh assessment.
