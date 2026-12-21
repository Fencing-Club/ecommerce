import { clamp, span } from "../motion"
import { font } from "../theme"
import { cues } from "../timeline"
import { isLine, type Line, voiceover } from "../voiceover"
import takes from "../voiceover-takes.json"

// What the voice is saying, along the bottom, each word lit as it's spoken. Lines and sentences that a headline already
// spells out go without.
const spelled = new Set<Line>(["bestSeller", "sells", "gone", "supplier", "late", "told", "stocked", "end"])
const headlines = new Set(["Or ask your agent."])

type Word = { text: string; start: number; end: number }

// A line in pieces short enough for one row, cut after punctuation where it can be.
const longest = 58
const pieces = Object.entries(takes.lines).flatMap(([id, take]) => {
  if (!isLine(id) || spelled.has(id)) {
    return []
  }
  const words: Word[] = voiceover[id].caption.split(" ").map((text, i) => ({
    text,
    start: cues[id] + (take.words[i]?.start ?? 0),
    end: cues[id] + (take.words[i]?.end ?? 0)
  }))
  const rows: Word[][] = [[]]
  words.forEach((word, i) => {
    const row = rows.at(-1) ?? []
    row.push(word)
    const length = row.reduce((sum, { text }) => sum + text.length + 1, 0)
    const rest = words.slice(i + 1).reduce((sum, { text }) => sum + text.length + 1, 0)
    if (
      rest > 0 &&
      ((/[.?]$/.test(word.text) && length > 12) ||
        (word.text.endsWith(",") && length > 24 && length + rest > longest) ||
        length > longest)
    ) {
      rows.push([])
    }
  })
  return rows.map((row, i) => ({
    text: row.map(({ text }) => text).join(" "),
    row,
    from: (row[0]?.start ?? 0) - 0.12,
    to: rows[i + 1]?.[0] ? (rows[i + 1]?.[0]?.start ?? 0) - 0.12 : (row.at(-1)?.end ?? 0) + 0.45
  }))
})

export const Captions = ({ t }: { t: number }) => {
  const piece = pieces.find(({ text, from, to }) => t >= from && t < to && !headlines.has(text))
  if (!piece) {
    return null
  }
  const shown = Math.min(span(t, piece.from, piece.from + 0.12), 1 - span(t, piece.to - 0.1, piece.to))
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: 52,
        display: "flex",
        justifyContent: "center",
        opacity: shown
      }}
    >
      <div
        style={{
          padding: "15px 32px 17px",
          borderRadius: 24,
          background: "rgb(31 27 24 / 0.86)",
          fontFamily: font.sans,
          fontSize: 38,
          fontWeight: 500,
          lineHeight: 1.2,
          letterSpacing: "-0.015em",
          color: "#ffffff"
        }}
      >
        {piece.row.map(({ text, start }, i) => (
          <span key={`${text}-${i}`} style={{ opacity: 0.45 + 0.55 * clamp((t - start + 0.06) / 0.12) }}>
            {i > 0 ? " " : ""}
            {text}
          </span>
        ))}
      </div>
    </div>
  )
}
