import type { BlogReport, Idea } from "../../../shared/blogWriter"
import type { Tools } from "./workspace"
export function IdeaEvidence({ tools, idea, report }: { tools: Tools; idea: Idea; report?: BlogReport }) {
  const { t, space } = tools
  const target = idea.update
  const article = space.articles.find((a) => a.id === target?.articleId)
  const remote = article?.remote
  const current =
    target && remote?.published && remote.revision === target.revision && article?.history[0].id === target.revision
  const row =
    current &&
    space.features.owner &&
    report?.queries?.find(
      (q) =>
        q.keys[1] === remote.url && q.keys[0].toLowerCase().trim() === target.term.toLowerCase().trim() && q.clicks > 0
    )
  const recommendation = space.jobs.find((j) => j.recommendation?.id === idea.id)?.recommendation
  return (
    <div className="bw-list">
      {row && report && (
        <>
          <div className="bw-between">
            <div className="bw-actions">
              <s-icon type="chart-vertical" />
              <strong>{t("ideaGsc")}</strong>
              <s-text color="subdued">
                {report.start} – {report.end}
              </s-text>
            </div>
            <s-button variant="tertiary" onClick={() => tools.performance(target.articleId)}>
              {t("briefSourceEnd")}
            </s-button>
          </div>
          <div className="bw-metrics bw-search-data">
            <div>
              <s-text color="subdued">{t("ideaSearchEvidence")}</s-text>
              <strong>“{row.keys[0]}”</strong>
            </div>
            {[
              [row.impressions.toLocaleString(), "trafficShown"],
              [row.clicks.toLocaleString(), "trafficClicked"],
              [
                Intl.NumberFormat(undefined, { style: "percent", maximumFractionDigits: 1 }).format(
                  row.clicks / row.impressions
                ),
                "trafficRate"
              ]
            ].map(([value, label]) => (
              <div key={label}>
                <strong>{value}</strong>
                <s-text color="subdued">{t(label)}</s-text>
              </div>
            ))}
          </div>
        </>
      )}
      {target && (
        <div className="bw-list">
          <strong>{t("ideaArticle")}</strong>
          {!current && <s-banner tone="warning" heading={t("briefStale")} />}
          {remote?.published && (
            <s-link href={remote.url} target="_blank">
              {article?.history.find((r) => r.id === remote.revision)?.title ?? remote.url}
            </s-link>
          )}
          {current && idea.overlap && <q>{idea.overlap}</q>}
        </div>
      )}
      {recommendation && (
        <div>
          <s-badge tone="info">{t("recommendedIdea")}</s-badge> {recommendation.reason}
        </div>
      )}
      {!target && !!idea.pins.length && (
        <>
          <strong>{t("whyLibrary")}</strong>
          {idea.pins.map((pin) => (
            <s-link key={pin.id} href={pin.url} target="_blank">
              {pin.title}
            </s-link>
          ))}
        </>
      )}
      {!target && idea.overlap && (
        <s-text color="subdued">
          {t("overlap")} {idea.overlap}
        </s-text>
      )}
    </div>
  )
}
