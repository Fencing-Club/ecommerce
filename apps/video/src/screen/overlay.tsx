import { Fragment } from "react"
import { AbsoluteFill } from "remotion"
import { bestSeller, count, leadTime, lostSales, money, month, networks, order } from "../data"
import { easeOut, easeOutHard, mixed, ramp, span } from "../motion"
import { brand, font } from "../theme"
import { cues, moments, sectionAt, sections } from "../timeline"
import type { Line } from "../voiceover"
import takes from "../voiceover-takes.json"
import { docksShot, packed as cartons } from "../world/docks"
import { stockAt } from "../world/field"
import { forecastShot, spots, tip } from "../world/forecast"
import { journeyShot, orderAt, todayAt } from "../world/journey"
import { containerTop, portShot } from "../world/port"
import { Axes } from "./axes"
import { Card, Figure, quiet } from "./cards"
import { Pin } from "./pin"
import { Cartons, GrossProfit, Updates } from "./shots"
import { centered, Headline } from "./type"

// Everything written over the 3D picture, section by section. There's one thing to read at a time, as the voice says it,
// and it stays until it's been read.

// When a word is said, from how far into its line it is.
const said = (line: Line, into: number) => cues[line] + takes.lines[line].start + into

// Words on the darker sets.
const cream = "#fff6ec"

// The dark behind a headline, faded in from the top, so it reads over a busy set.
const shade = "rgb(16 12 10 / 0.82)"
const Scrim = ({ color = shade, shown, tall = 430 }: { color?: string; shown: number; tall?: number }) => (
  <div
    style={{
      position: "absolute",
      inset: "0 0 auto",
      height: tall,
      opacity: shown,
      background: `linear-gradient(${color} 42%, transparent)`
    }}
  />
)

const Opening = ({ t }: { t: number }) => {
  const left = stockAt(t)
  const { selling } = sections
  const gone = said("gone", 2.34)
  return (
    <>
      <Scrim shown={ramp(t, gone - 0.3, gone)} />
      <div
        style={{
          position: "absolute",
          inset: 0,
          opacity: ramp(t, 0.9, 1.4) * (1 - ramp(t, sections.seller.to - 0.4, sections.seller.to)),
          background: "linear-gradient(90deg, rgb(16 12 10 / 0.8) 12%, transparent 58%)"
        }}
      />
      <Headline
        t={t}
        from={said("bestSeller", 1.2)}
        to={sections.seller.to}
        at={[said("bestSeller", 1.2), said("bestSeller", 1.4)]}
        lines={["Your", "best-seller."]}
        size={150}
        color={cream}
        style={{ left: 110, top: 340 }}
      />
      <Headline
        t={t}
        from={gone}
        to={selling.to + 0.2}
        lines={[`Gone in ${bestSeller.daysLeft} days.`]}
        size={138}
        color={cream}
        align="center"
        style={centered}
      />
      <Card t={t} from={selling.from + 0.1} to={selling.to} style={{ left: 110, bottom: 110, width: 470 }}>
        <Figure value={count(left)} label="in stock" size={140} color={left < 260 ? brand.danger : brand.ink} />
      </Card>
    </>
  )
}

const SoldOut = ({ t }: { t: number }) => (
  <>
    <Scrim shown={ramp(t, said("restock", 0.16) - 0.3, said("restock", 0.16))} tall={380} />
    <Headline
      t={t}
      from={said("restock", 0.16)}
      to={moments.whole - 0.3}
      at={[0.16, 0.46, 0.86, 1.34, 1.68].map((word) => said("restock", word))}
      lines={[`Getting more takes ${leadTime} days.`]}
      size={132}
      color="#fff3ee"
      align="center"
      style={centered}
    />
    <Headline
      t={t}
      from={said("late", 1.36)}
      to={sections.soldOut.to}
      at={[1.36, 1.5, 1.8, 1.94, 2.58, 2.96, 3.22].map((word) => said("late", word))}
      lines={["You needed to reorder six weeks ago."]}
      size={106}
      color="#fff3ee"
      align="center"
      style={centered}
    />
    <Pin t={t} from={moments.lasts[0]} to={sections.soldOut.to} shot={journeyShot(t)} point={todayAt} stem={40}>
      Today
    </Pin>
    <Pin
      t={t}
      from={said("late", 2.58)}
      to={sections.soldOut.to}
      shot={journeyShot(t)}
      point={orderAt(t)}
      stem={40}
      lean={14}
    >
      6 weeks ago
    </Pin>
  </>
)

const Forecast = ({ t }: { t: number }) => {
  const shot = forecastShot(t)
  const lost = lostSales * easeOut(span(t, moments.lost[0], moments.lost[1]))
  const now = tip(t)
  const { to: ends } = sections.forecast
  const planned = moments.lost[0] - 0.4
  const shown =
    span(t, moments.lost[0] - 0.1, moments.lost[0] + 0.1) * (1 - span(t, moments.flight[0], moments.flight[0] + 0.3))
  return (
    <>
      <Scrim shown={0.85 * shown} tall={480} />
      <Pin t={t} from={moments.days[0] + 0.1} to={moments.runsOut} shot={shot} point={now.point} stem={64} lean={14}>
        {count(now.units)} left
      </Pin>
      <Pin t={t} from={moments.runsOut} to={planned} shot={shot} point={spots.soldOut} stem={130} tone="danger">
        Runs out Nov 24
      </Pin>
      <Pin t={t} from={moments.orderBy} to={planned} shot={shot} point={spots.today} stem={50} lean={14} tone="orange">
        Reorder by Sep 25
        {t >= moments.howMany && (
          <div
            style={{
              height: 52 * easeOutHard(span(t, moments.howMany, moments.howMany + 0.45)),
              overflow: "hidden",
              fontWeight: 500
            }}
          >
            <div style={{ paddingTop: 6 }}>{count(order.lines[0].units)} units</div>
          </div>
        )}
      </Pin>
      {shown > 0 && (
        <div
          style={{
            position: "absolute",
            right: 110,
            top: 76,
            textAlign: "right",
            fontFamily: font.sans,
            fontWeight: 600,
            fontSize: 200,
            lineHeight: 1,
            letterSpacing: "-0.055em",
            fontVariantNumeric: "tabular-nums",
            color: "#ff6b4a",
            transformOrigin: "100% 50%",
            opacity: shown,
            scale: String(mixed(0.86, 1, easeOutHard(span(t, moments.lost[0] - 0.1, moments.lost[0] + 0.5))))
          }}
        >
          {money(lost)}
          <div style={{ marginTop: 14, fontSize: 72, letterSpacing: "-0.04em", color: cream }}>in lost sales</div>
        </div>
      )}
      <Pin
        t={t}
        from={moments.lost[0] + 0.5}
        to={moments.flight[0] + 0.3}
        shot={shot}
        point={spots.gap}
        stem={150}
        tone="danger"
      >
        Out of stock for {leadTime - bestSeller.daysLeft} days
      </Pin>
      <Pin
        t={t}
        from={moments.arrives + 0.1}
        to={ends}
        shot={shot}
        point={spots.restocked}
        stem={70}
        lean={14}
        tone="orange"
      >
        Order arrives Nov 24
      </Pin>
    </>
  )
}

// What each network takes, in the voice's own words, then the three limits, each on one carton as it's named.
const Rules = ({ t }: { t: number }) => {
  const [one, big, all] = [said("awd", 0.9), said("gwd", 0.98), said("limits", 0.3)]
  const packed = cartons[1]
  return (
    <>
      <Scrim shown={0.85 * ramp(t, one - 0.4, one)} tall={360} />
      {/* The signs over the doors drift up behind the words as the camera pulls back, so they're dimmed first. */}
      <Scrim shown={ramp(t, moments.moved[0] - 0.2, moments.moved[1])} tall={560} />
      {[
        { text: "AWD: one SKU per carton.", from: one, to: moments.brought + 0.1 },
        { text: "GWD: no oversize items yet.", from: big, to: all - 0.2 },
        { text: "All three limit size, weight, and units.", from: all, to: sections.rules.to }
      ].map(({ text, from, to }) => (
        <Headline
          key={text}
          t={t}
          from={from}
          to={to}
          lines={[text]}
          size={120}
          color={cream}
          align="center"
          style={centered}
        />
      ))}
      <Pin
        t={t}
        from={moments.limits[0] - 0.1}
        to={sections.rules.to}
        shot={docksShot(t)}
        point={packed.point}
        stem={56}
      >
        <div
          style={{
            display: "grid",
            width: "max-content",
            gridTemplateColumns: "auto auto",
            columnGap: 44,
            textAlign: "left",
            fontSize: 50
          }}
        >
          {[
            ["Size", packed.size],
            ["Weight", packed.weight],
            ["Units", packed.units]
          ].map(([name, value], i) => {
            const x = easeOutHard(span(t, moments.limits[i] ?? 0, (moments.limits[i] ?? 0) + 0.35))
            const row = { height: 68 * x, lineHeight: "68px", overflow: "hidden", opacity: x }
            return (
              <Fragment key={name}>
                <div style={{ ...row, fontWeight: 500, color: quiet }}>{name}</div>
                <div style={{ ...row, textAlign: "right" }}>{value}</div>
              </Fragment>
            )
          })}
        </div>
      </Pin>
    </>
  )
}

// The packing list filled in as the case is packed, then the second check, on what's in it.
const Packing = ({ t }: { t: number }) => {
  const checked = moments.tape[1] + 0.12
  const labeled = said("labels", 0.9)
  return (
    <>
      <Card
        t={t}
        from={moments.listed[0] - 0.3}
        to={checked}
        style={{ left: 90, top: 80, padding: 0, overflow: "hidden", borderRadius: 26 }}
      >
        <Cartons t={t} at={moments.listed} />
      </Card>
      <Scrim shown={ramp(t, labeled - 0.3, labeled)} tall={330} />
      <Headline
        t={t}
        from={labeled}
        to={sections.packing.to}
        lines={["Checked again, then labeled."]}
        size={112}
        color={cream}
        align="center"
        style={centered}
      />
    </>
  )
}

// The sky over the ship, deepened behind its words.
const evening = "rgb(112 44 20 / 0.72)"

const Split = ({ t }: { t: number }) => (
  <>
    {networks.map((network, i) => (
      <Pin
        key={network.name}
        t={t}
        from={moments.signs[i] ?? 0}
        to={moments.lifts + 0.1}
        shot={portShot(t)}
        point={containerTop(i)}
        stem={46}
      >
        <div style={{ fontSize: 48 }}>{network.name}</div>
        <div style={{ fontSize: 30, fontWeight: 500, color: quiet }}>{network.detail}</div>
      </Pin>
    ))}
  </>
)

const Voyage = ({ t }: { t: number }) => (
  <>
    <Scrim color={evening} shown={ramp(t, moments.updates[0] - 0.4, moments.updates[0])} />
    <Headline
      t={t}
      from={said("voyage", 4.84)}
      to={sections.voyage.to}
      lines={["Everyone sees the same updates."]}
      size={104}
      color={cream}
      style={{ left: 110, top: 64 }}
    />
    <Card
      t={t}
      from={moments.updates[0] - 0.05}
      to={sections.voyage.to}
      style={{ left: 110, top: 200, padding: "8px 10px", overflow: "hidden" }}
    >
      <Updates t={t} at={moments.updates} scale={2.05} />
    </Card>
  </>
)

const Profit = ({ t }: { t: number }) => {
  const { from: opens, to: ends } = sections.profit
  const made = moments.kept - 0.1
  const x = easeOutHard(span(t, made, made + 0.6))
  return (
    <>
      <div
        style={{
          position: "absolute",
          inset: 0,
          opacity: ramp(t, made - 0.4, made),
          background: "linear-gradient(200deg, rgb(16 12 10 / 0.88) 22%, transparent 46%)"
        }}
      />
      <div
        style={{
          position: "absolute",
          left: 1276,
          top: 96,
          fontFamily: font.sans,
          fontWeight: 600,
          fontSize: 96,
          lineHeight: 1.08,
          letterSpacing: "-0.045em",
          color: cream,
          opacity: x,
          translate: `0 ${(1 - x) * 50}px`
        }}
      >
        You made
        <div style={{ fontSize: 134, letterSpacing: "-0.055em", color: "#ffb04a" }}>{money(month.profit)}</div>
      </div>
      <Card
        t={t}
        from={opens + 0.35}
        to={ends}
        style={{ left: 96, top: 84, padding: 0, overflow: "hidden", borderRadius: 30 }}
      >
        <GrossProfit t={t} at={[opens + 0.55, ...moments.costs, made]} />
      </Card>
    </>
  )
}

const Agents = ({ t }: { t: number }) => (
  <>
    <Scrim shown={1 - ramp(t, moments.named[0] - 0.2, moments.named[0] + 0.1)} />
    <Headline
      t={t}
      from={cues.agents + 0.1}
      to={moments.named[0]}
      lines={["Or leave it to your agent."]}
      size={132}
      color={cream}
      align="center"
      style={centered}
    />
  </>
)

const Ending = ({ t }: { t: number }) => {
  const more = said("stocked", 3.04)
  const risen = (at: number) => {
    const x = easeOutHard(span(t, at - 0.1, at + 0.6))
    return { opacity: x, transform: `translateY(${(1 - x) * 60}px)` }
  }
  return (
    <>
      <Scrim shown={ramp(t, more - 0.3, more)} />
      <Headline
        t={t}
        from={more}
        to={sections.stocked.to}
        at={[3.04, 3.28, 4.48, 4.76, 5.18].map((word) => said("stocked", word))}
        lines={["More products, more work saved."]}
        size={116}
        color={cream}
        align="center"
        style={centered}
      />
      <Headline
        t={t}
        from={moments.restocking}
        to={sections.end.to + 1}
        at={[moments.restocking, moments.handled]}
        lines={["Restocking, handled."]}
        size={150}
        color={cream}
        align="center"
        style={{ left: 0, right: 0, top: 96 }}
      />
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 56,
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          gap: 34,
          fontFamily: font.sans,
          fontSize: 44,
          fontWeight: 600,
          letterSpacing: "-0.03em",
          color: brand.ink
        }}
      >
        <span
          style={{
            padding: "26px 48px",
            borderRadius: 999,
            background: brand.ink,
            color: "#ffffff",
            boxShadow: "0 20px 50px rgb(60 40 20 / 0.3)",
            ...risen(moments.join)
          }}
        >
          Join the waitlist
        </span>
        <span
          style={{
            padding: "26px 44px",
            borderRadius: 999,
            background: "#ffffff",
            boxShadow: "0 20px 50px rgb(60 40 20 / 0.16)",
            ...risen(moments.address)
          }}
        >
          copacker.ai
        </span>
      </div>
    </>
  )
}

export const Overlay = ({ t }: { t: number }) => {
  const section = sectionAt(t)
  const many = said("hundreds", 2.98)
  return (
    <AbsoluteFill style={{ fontFeatureSettings: '"ss01"', WebkitFontSmoothing: "antialiased" }}>
      {section === "forecast" && <Axes t={t} />}
      {t < sections.soldOut.from && <Opening t={t} />}
      {section === "soldOut" && <SoldOut t={t} />}
      {section === "hundreds" && (
        <>
          <Scrim shown={ramp(t, many - 0.3, many)} />
          <Headline
            t={t}
            from={many}
            to={sections.hundreds.to}
            lines={["Hundreds of products."]}
            size={124}
            color={cream}
            align="center"
            style={centered}
          />
        </>
      )}
      {section === "forecast" && <Forecast t={t} />}
      {section === "rules" && <Rules t={t} />}
      {section === "packing" && <Packing t={t} />}
      {section === "split" && <Split t={t} />}
      {section === "voyage" && <Voyage t={t} />}
      {section === "profit" && <Profit t={t} />}
      {section === "agents" && <Agents t={t} />}
      {t >= sections.stocked.from && <Ending t={t} />}
    </AbsoluteFill>
  )
}
