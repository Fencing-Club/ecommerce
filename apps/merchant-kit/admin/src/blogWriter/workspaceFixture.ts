import { researchSource, type Job } from "../../../shared/blogWriter"
import { fixture } from "./BlogWriterPage.stories"
import type { Client } from "./workspace"
import { emptyDoc, emptyIdea } from "./workspace"
export function workspaceFixture() {
  return reviewFixture(false)
}
export function reviewFixture(repeated: boolean) {
  const title = "How to brew better coffee at home"
  const stats = {
    discovered: 1,
    queued: 0,
    ready: 1,
    review: 0,
    failed: 0,
    skipped: 0,
    maps: 1,
    indexed: 1,
    cached: 0,
    bytes: 300,
    cost: 0
  }
  const client: Client = async (action) => ({
    workspace: {
      version: 1,
      shopifySync: true,
      features: {
        research: true,
        archive: true,
        ai: true,
        owner: true,
        read: true,
        products: true,
        feeds: true,
        write: true,
        publish: true
      },
      settings: {
        voice: "",
        zone: "America/Los_Angeles",
        style: "",
        author: "",
        blog: "",
        language: "English",
        dailyLimit: 20,
        sync: true,
        automation: true,
        autoResearch: true
      },
      articles: [
        {
          id: "a",
          history: [
            {
              id: "r",
              evaluation: "current",
              review: [
                {
                  type: "link",
                  decision: repeated ? undefined : "inserted",
                  linkHeading: repeated ? "At home" : undefined,
                  evaluation: "product",
                  excerpt: "coffee scale",
                  issue: "Check the scale’s specifications.",
                  action: "Coffee scale",
                  target: {
                    kind: "products",
                    title: "Coffee scale",
                    source: "s",
                    version: "v",
                    id: "gid://shopify/Product/123",
                    url: "https://example.com/products/scale",
                    excerpt: "Coffee scale"
                  }
                }
              ],
              title,
              at: Date.now(),
              writer: "A",
              bytes: 210
            }
          ]
        }
      ],
      sources: [
        {
          id: "journal",
          kind: "feed",
          cadence: "weekly",
          paused: false,
          limit: 1000,
          exclude: "",
          url: "https://example.com/sitemap.xml",
          count: 1,
          bytes: 300,
          skipped: 0,
          archive: { prefix: "/blog/", cleanup: false, stats }
        },
        {
          id: "s",
          kind: "products",
          cadence: "daily",
          paused: false,
          limit: 15,
          exclude: "",
          url: "",
          count: 5,
          bytes: 500,
          skipped: 0
        }
      ],
      ideas: [
        { ...emptyIdea, id: "picked", title: "Why a finer grind can make coffee taste weaker", status: "proposed" },
        {
          ...emptyIdea,
          id: "i",
          title,
          status: "approved",
          overlap: "“Choosing a coffee grinder” covers equipment. This piece focuses on technique."
        }
      ],
      jobs: [
        {
          id: "researched",
          timing: {
            cost: {
              search: 0.1,
              ideas: 0.14,
              drafting: 1.08,
              review: 0.1,
              grading: 0.88,
              total: 2.3,
              partial: false,
              retries: 0
            },
            requestedAt: 100000,
            draftRequestedAt: 130000,
            draftReadyAt: 370000,
            completedAt: 425000,
            wallMs: 325000,
            discoveryMs: 30000,
            draftMs: 240000
          },
          kind: "draft",
          target: "coffee",
          title,
          state: "done",
          due: Date.now(),
          created: Date.now(),
          attempts: 3,
          library: [
            {
              title: "Timing a pour-over",
              url: "https://example.com/pour-over-time",
              strength: "The author tracks how fast water drains through two different grinds.",
              addition: "Show how to isolate the cause when switching beans."
            }
          ],
          editorial: {
            examples: [
              {
                title: "Coffee scale",
                need: "How can I repeat the same dose?",
                benefit: "A tare button lets you weigh the beans separately from the cup."
              }
            ],
            angles: ["Dial in a new bag of coffee", "Why a pour-over slows down", "Choosing a grinder"],
            selected: "Why a pour-over slows down",
            focus: "Why does the same recipe take longer with a new bag of beans?",
            promise: "Help readers decide what to change first and how to tell whether it helped.",
            reason: "A slow brew gives the reader a specific problem to solve.",
            depth: "About 1,000 words, including two worked examples.",
            outline: ["Establish your usual brew time", "Change one variable", "Compare the next cup"],
            feedback: ["Show what to do when a coarser grind fails to help."],
            revision: "The first example needs a clear starting point.",
            firstWords: 910,
            finalWords: 1032
          },
          research: {
            questions: ["How does grind size change extraction time?", "What causes a pour-over to drain slowly?"],
            references: [
              {
                title: "A guide to adjusting grind size",
                url: "https://example.com/grind-size",
                use: "Explain when to try a coarser grind before changing the amount of coffee."
              }
            ]
          }
        },
        {
          id: "comparison",
          scores: [
            {
              name: "bw-links-independence",
              value: 9,
              scale: "1-10",
              comment: "The reader can repeat the test without opening the product page."
            }
          ],
          kind: "review",
          target: "coffee",
          title,
          state: "done",
          due: Date.now(),
          created: Date.now(),
          attempts: 3,
          comparison: {
            title: "Timing a pour-over",
            url: "https://example.com/pour-over-time",
            verdict: "similar",
            assessment: "Both explain how grind size affects brew time.",
            action: "Show a second brew after adjusting the grind."
          }
        },
        {
          id: "suggestions",
          searchReview: {
            charged: 0.1,
            reused: false,
            partial: false,
            terms: [
              { term: "how to compare burr sizes", action: "consider" },
              { term: "pour over coffee ratio", action: "refresh" },
              { term: "coffee scales", action: "shop" }
            ]
          },
          recommendation: {
            id: "picked",
            reason: "Two brewing tests show how uneven flow can change the taste of a cup."
          },
          kind: "ideas",
          target: "request",
          title: "Home brewing",
          state: "done",
          reason: "someCovered",
          due: Date.now(),
          created: Date.now(),
          attempts: 1
        },
        {
          id: "writing",
          kind: "draft",
          target: "i",
          title,
          state: "blocked",
          reason: "covered",
          due: Date.now(),
          created: Date.now(),
          attempts: 1
        },
        ...["proposal", "current", "product"].map((id): Job => ({
          id,
          scope: id === "product" ? "link" : "article",
          kind: "scores",
          target: "a",
          revision: "r",
          title,
          due: Date.now(),
          created: Date.now(),
          state: "done",
          attempts: 1,
          scores:
            id === "product"
              ? [{ name: "bw-link-fit", scale: "1-10", value: 9, comment: "The scale is a useful next step." }]
              : [
                  {
                    name: "bw-structure",
                    scale: "1-10",
                    value: id === "current" ? 8 : 10,
                    comment: "The middle section needs a transition."
                  }
                ]
        }))
      ]
    },
    ...(action?.action === "inspect"
      ? {
          inspection: {
            stats,
            items: [
              {
                id: "one",
                url: "https://example.com/blog/article",
                state: "ready",
                indexed: true,
                bytes: 300,
                title: "Comparing grinds"
              }
            ],
            sample: { raw: "Home. Start with a scale.", clean: "Start with a scale." }
          }
        }
      : {}),
    ...(action?.action === "research"
      ? {
          results: [
            {
              id: "web",
              source: researchSource,
              kind: "feed" as const,
              version: "preview",
              title: "A guide to brewing ratios",
              url: "https://example.com/ratios",
              excerpt:
                "Weigh the water and ground coffee for each brew. Change only one amount at a time so you can compare the results."
            }
          ]
        }
      : {}),
    ...(action?.action === "open"
      ? {
          articleId: "a",
          revisionId: "r",
          document: {
            ...emptyDoc,
            title,
            body: repeated
              ? "<h2>At the office</h2><p>Use a coffee scale.</p><h2>At home</h2><p>Use a coffee scale.</p>"
              : '<p>Start with a <a href="https://example.com/products/scale" class="mk-reference" data-reference-type="product" data-product-id="123" data-product-handle="scale">coffee scale</a>.</p>'
          }
        }
      : {})
  })
  return fixture("ready", client)
}
