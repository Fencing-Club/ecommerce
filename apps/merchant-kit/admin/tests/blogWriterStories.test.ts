import { render } from "preact"
import { expect, it } from "vitest"
import feedbackMeta, { Feedback } from "../src/blogWriter/Accordion.stories"
import articleTypeMeta, { ArticleTypeView } from "../src/blogWriter/ArticleType.stories"
import pageMeta, { Write, Empty } from "../src/blogWriter/BlogWriterPage.stories"
import BriefMeta, { ManualNotes } from "../src/blogWriter/Brief.stories"
import toolbarMeta, { Insert } from "../src/blogWriter/EditorToolbar.stories"
import evidencePickerMeta, { EvidencePickerView } from "../src/blogWriter/EvidencePicker.stories"
import IdeaEvidenceMeta, { Suggestion } from "../src/blogWriter/IdeaEvidence.stories"
// @vitest-environment happy-dom
import IdeasMeta, { IdeaList } from "../src/blogWriter/Ideas.stories"
import libraryMeta, { LibraryView } from "../src/blogWriter/Library.stories"
import operationsMeta, { OperationsView, ShopifySync } from "../src/blogWriter/Operations.stories"
import plannerMeta, { PlannerView } from "../src/blogWriter/Planner.stories"
import publishingMeta, { Schedule, Immediately, AfterEdit } from "../src/blogWriter/Publishing.stories"
import panelMeta, { RequestAccess, UnavailableStore } from "../src/blogWriter/ReferencePanel.stories"
import reportsMeta, { OverviewReports } from "../src/blogWriter/Reports.stories"
import reviewMeta, { ReviewView, SectionLink } from "../src/blogWriter/Review.stories"
import syncMeta, {
  Importing,
  Counting,
  Preparing,
  Retrying,
  Failed,
  Access,
  Daily,
  Ready,
  NoItems
} from "../src/blogWriter/ShopifySync.stories"

for (const [title, stories] of [
  [publishingMeta.title, { Schedule, Immediately, AfterEdit }],
  [IdeasMeta.title, { IdeaList }],
  [IdeaEvidenceMeta.title, { Suggestion }],
  [BriefMeta.title, { ManualNotes }],
  [reportsMeta.title, { OverviewReports }],
  [feedbackMeta.title, { Feedback }],
  [plannerMeta.title, { PlannerView }],
  [libraryMeta.title, { LibraryView }],
  [operationsMeta.title, { OperationsView, ShopifySync }],
  [syncMeta.title, { Importing, Counting, Preparing, Retrying, Failed, Access, Daily, Ready, NoItems }],
  [reviewMeta.title, { ReviewView, SectionLink }],
  [evidencePickerMeta.title, { EvidencePickerView }],
  [articleTypeMeta.title, { ArticleTypeView }],
  [pageMeta.title, { Write, Empty }],
  [toolbarMeta.title, { Insert }],
  [panelMeta.title, { RequestAccess, UnavailableStore }]
] as const) {
  for (const [name, story] of Object.entries(stories)) {
    it(title + " / " + name, async () => {
      const canvasElement = story.render()
      document.body.append(canvasElement)
      try {
        await expect(story.play({ canvasElement })).resolves.toBeUndefined()
      } finally {
        render(null, canvasElement)
        canvasElement.remove()
      }
    })
  }
}
