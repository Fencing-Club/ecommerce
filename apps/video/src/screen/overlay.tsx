import { AbsoluteFill } from "remotion"
import { bestSeller, count, leadTime, lostSales, money, month, networks, order } from "../data"
import { easeOut, easeOutHard, mixed, ramp, span } from "../motion"
import { brand, font } from "../theme"
import { cues, moments, scene, sections } from "../timeline"
import { stockAt } from "../world/field"
import { forecastShot, spots, tip } from "../world/forecast"
import { journeyShot, orderAt, todayAt } from "../world/journey"
import { containerTop, portShot } from "../world/port"
import { Axes } from "./axes"
import { Captions } from "./captions"
import { Card, Figure, quiet, Steps } from "./cards"
import { Pin } from "./pin"
import { Cartons, GrossProfit, Updates } from "./shots"
import { beside, centered, Headline } from "./type"

// Everything written over the 3D picture, section by section.

// Words on the darker sets.
const cream = "#fff6ec"

// The set's own color, faded in from the top, so a headline reads over bottles in flight.
const Scrim = ({ color, shown, tall = 430 }: { color: string; shown: number; tall?: number }) => (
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
  const dark = ramp(t, moments.lastSold - 0.9, moments.lastSold - 0.3)
  return (
    <>
      <Scrim color="#1c0503" shown={dark * 0.9} />
      <div
        style={{
          position: "absolute",
          inset: 0,
          opacity: ramp(t, 0.2, 0.9) * (1 - ramp(t, sections.seller.to - 0.4, sections.seller.to)),
          background: "linear-gradient(90deg, rgb(6 32 34 / 0.86) 12%, transparent 58%)"
        }}
      />
      <Headline
        t={t}
        from={cues.bestSeller + 0.3}
        to={sections.seller.to - 0.05}
        lines={["Your", "best-seller."]}
        size={150}
        color={cream}
        style={{ left: 110, top: 340 }}
      />
      <Headline
        t={t}
        from={selling.from + 0.1}
        to={selling.to}
        lines={[`Gone in ${bestSeller.daysLeft} days.`]}
        size={138}
        color={cream}
        align="center"
        style={centered}
      />
      <Card t={t} from={selling.from + 0.05} to={selling.to} style={{ left: 110, bottom: 160, width: 400 }}>
        <Figure value={count(left)} label="in stock" size={116} color={left < 260 ? brand.danger : brand.ink} />
      </Card>
      <Card t={t} from={selling.from + 0.12} to={selling.to} style={{ right: 110, bottom: 160, width: 400 }}>
        <Figure
          value={String(Math.ceil((left / bestSeller.inStock) * bestSeller.daysLeft))}
          label="days left"
          size={116}
          color={left < 260 ? brand.danger : brand.ink}
        />
      </Card>
    </>
  )
}

const SoldOut = ({ t }: { t: number }) => (
  <>
    <Headline
      t={t}
      from={cues.restock}
      to={moments.whole + 0.6}
      lines={[`Getting more takes ${leadTime} days.`]}
      size={132}
      color="#fff3ee"
      align="center"
      style={centered}
    />
    <Headline
      t={t}
      from={moments.whole + 0.7}
      to={sections.soldOut.to}
      lines={["You needed to reorder six weeks ago."]}
      size={106}
      color="#fff3ee"
      align="center"
      style={centered}
    />
    <Pin t={t} from={moments.lasts[0]} to={sections.soldOut.to - 0.1} shot={journeyShot(t)} point={todayAt} stem={40}>
      Today
    </Pin>
    <Pin
      t={t}
      from={moments.slides[1]}
      to={sections.soldOut.to - 0.1}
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
  const { from: opens, to: ends } = sections.forecast
  const planned = moments.lost[0] - 0.75
  return (
    <>
      <Pin t={t} from={moments.days[0] + 0.1} to={moments.runsOut} shot={shot} point={now.point} stem={64} lean={14}>
        {count(now.units)} left
      </Pin>
      <Headline
        t={t}
        from={opens + 0.4}
        to={planned}
        lines={["Know when", "to reorder."]}
        size={128}
        color={cream}
        style={{ right: 110, left: "auto", top: 110, textAlign: "right" }}
      />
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
      <Headline
        t={t}
        from={planned + 0.1}
        to={moments.warned[0]}
        lines={["Order late, and you lose"]}
        size={92}
        color={cream}
        style={{ right: 110, left: "auto", top: 70, textAlign: "right" }}
      />
      {t >= moments.lost[0] - 0.1 && t < moments.warned[0] && (
        <div
          style={{
            position: "absolute",
            right: 110,
            top: 178,
            textAlign: "right",
            fontFamily: font.sans,
            fontWeight: 600,
            fontSize: 200,
            lineHeight: 1,
            letterSpacing: "-0.055em",
            fontVariantNumeric: "tabular-nums",
            color: "#ff6b4a",
            transformOrigin: "100% 50%",
            opacity: span(t, moments.lost[0] - 0.1, moments.lost[0] + 0.1),
            scale: String(mixed(0.86, 1, easeOutHard(span(t, moments.lost[0] - 0.1, moments.lost[0] + 0.5))))
          }}
        >
          {money(lost)}
        </div>
      )}
      <Headline
        t={t}
        from={moments.flight[0] + 0.3}
        to={ends - 0.1}
        lines={["Order on time. Stay in stock."]}
        size={112}
        color={cream}
        align="center"
        style={centered}
      />
      {(t < moments.warned[0] || t >= moments.warned[1]) && (
        <Pin
          t={t}
          from={moments.lost[0] + 0.5}
          to={moments.arrives}
          shot={shot}
          point={spots.gap}
          stem={150}
          tone="danger"
        >
          Out of stock for {leadTime - bestSeller.daysLeft} days
        </Pin>
      )}
      <Pin
        t={t}
        from={moments.arrives + 0.1}
        to={ends - 0.1}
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

const Packing = ({ t }: { t: number }) => (
  <>
    <Headline
      t={t}
      from={sections.packing.from + 0.25}
      to={sections.packing.to - 0.2}
      lines={["The packing list,", "filled in for you."]}
      size={104}
      color={cream}
      style={beside}
    />
    <Card
      t={t}
      from={sections.packing.from + 0.45}
      to={sections.packing.to - 0.15}
      style={{ left: 111, top: 660, padding: 0, overflow: "hidden", borderRadius: 26 }}
    >
      <Cartons t={t} at={moments.listed} />
    </Card>
  </>
)

// What the check found, over the app's own words for it.
const Labels = ({ t }: { t: number }) => (
  <>
    <Scrim
      color="rgb(12 30 42 / 0.86)"
      tall={250}
      shown={
        ramp(t, moments.refused - 0.4, moments.refused) *
        (1 - ramp(t, moments.passes[1] + 0.3, moments.passes[1] + 0.6))
      }
    />
    <Headline
      t={t}
      from={moments.refused}
      to={moments.swept[0] + 0.3}
      lines={["Too heavy for FBA."]}
      size={112}
      color="#ffb3a1"
      align="center"
      style={centered}
    />
    <Headline
      t={t}
      from={moments.passes[0] - 0.05}
      to={moments.passes[1] + 0.5}
      lines={["Ready for Amazon."]}
      size={112}
      color={cream}
      align="center"
      style={centered}
    />
  </>
)

// The sky over the ship, deepened behind its words.
const evening = "rgb(112 44 20 / 0.72)"

const Split = ({ t }: { t: number }) => (
  <>
    <Scrim color={evening} shown={1 - ramp(t, moments.lifts - 0.1, moments.lifts + 0.3)} />
    <Headline
      t={t}
      from={moments.parts - 0.2}
      to={moments.lifts + 0.1}
      lines={["Stock where you need it."]}
      size={124}
      color={cream}
      align="center"
      style={centered}
    />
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
    <Scrim
      color={evening}
      shown={
        ramp(t, moments.updates[0] - 2.2, moments.updates[0] - 1.7) *
        (1 - ramp(t, sections.voyage.to - 0.5, sections.voyage.to))
      }
    />
    <Headline
      t={t}
      from={moments.updates[0] - 1.9}
      to={sections.voyage.to - 0.15}
      lines={["Everyone sees the same updates."]}
      size={104}
      color={cream}
      style={{ left: 110, top: 64 }}
    />
    <Card
      t={t}
      from={moments.updates[0] - 0.05}
      to={sections.voyage.to - 0.15}
      style={{ left: 110, top: 200, padding: "8px 10px", overflow: "hidden" }}
    >
      <Updates t={t} at={moments.updates} scale={1.92} />
    </Card>
  </>
)

const Profit = ({ t }: { t: number }) => {
  const swap = moments.kept - 0.2
  const kept = t >= swap
  const { from: opens, to: ends } = sections.profit
  const spent = (month.sales - month.profit) * easeOut(span(t, swap, moments.kept + 0.25))
  const right = { left: 1276, top: 96 }
  return (
    <>
      <div
        style={{
          position: "absolute",
          inset: 0,
          opacity: ramp(t, opens + 0.3, opens + 0.7) * (1 - ramp(t, ends - 0.4, ends - 0.1)),
          background: "linear-gradient(200deg, rgb(12 24 38 / 0.9) 22%, transparent 46%)"
        }}
      />
      <Headline t={t} from={opens + 0.35} to={swap} lines={["You sold"]} size={96} color={cream} style={right} />
      <Headline t={t} from={swap} to={ends - 0.15} lines={["You made"]} size={96} color={cream} style={right} />
      <div
        style={{
          position: "absolute",
          left: 1270,
          top: 200,
          fontFamily: font.sans,
          fontWeight: 600,
          fontSize: 134,
          lineHeight: 1,
          letterSpacing: "-0.055em",
          fontVariantNumeric: "tabular-nums",
          color: kept ? "#ffb04a" : cream,
          opacity: span(t, opens + 0.4, opens + 0.65) * (1 - span(t, ends - 0.4, ends - 0.15)),
          transformOrigin: "0 50%",
          scale: String(1 + 0.06 * Math.exp(-Math.max(0, t - swap) * 7) * (kept ? 1 : 0))
        }}
      >
        {money(month.sales * easeOut(span(t, opens + 0.35, opens + 0.9)) - spent)}
      </div>
      <Card
        t={t}
        from={opens + 0.35}
        to={ends - 0.15}
        style={{ left: 96, top: 84, padding: 0, overflow: "hidden", borderRadius: 30 }}
      >
        <GrossProfit t={t} at={[opens + 0.55, ...moments.costs, moments.kept - 0.15]} />
      </Card>
    </>
  )
}

// What the agent does, each over the place it does it.
const jobs = [
  { from: moments.plan, to: moments.order, done: moments.works[0], text: `Created ${order.number}` },
  { from: moments.order, to: moments.ship, done: moments.works[1], text: `Sent ${order.number} to your supplier` },
  { from: moments.ship, to: moments.alongside, done: moments.works[2], text: "Planned the Amazon shipment" }
]

const Agents = ({ t }: { t: number }) => {
  const job = jobs.find((each) => t >= each.from && t < each.to)
  return (
    <>
      <Scrim color="rgb(7 14 20 / 0.86)" shown={1 - ramp(t, moments.asked[0] - 0.8, moments.asked[0] - 0.5)} />
      <Headline
        t={t}
        from={cues.agents + 0.1}
        to={moments.asked[0] - 0.6}
        lines={["Or leave it to your agent."]}
        size={132}
        color={cream}
        align="center"
        style={centered}
      />
      {job && (
        <div style={{ position: "absolute", left: 0, right: 0, top: 64, display: "grid", placeItems: "center" }}>
          <Card
            t={t}
            from={job.from - 0.12}
            to={job.to + 0.26}
            style={{ position: "relative", padding: "30px 56px 32px 42px", fontSize: 72, fontWeight: 600 }}
          >
            <Steps t={t} size={76} steps={[{ at: job.done, text: job.text }]} />
          </Card>
        </div>
      )}
    </>
  )
}

// The orange sets, deepened behind their headline.
const dusky = "rgb(150 46 6 / 0.82)"

const Ending = ({ t }: { t: number }) => {
  const risen = (at: number) => {
    const x = easeOutHard(span(t, at - 0.1, at + 0.6))
    return { opacity: x, transform: `translateY(${(1 - x) * 60}px)` }
  }
  return (
    <>
      <Scrim color={dusky} shown={1} />
      <Headline
        t={t}
        from={cues.stocked}
        to={sections.stocked.to - 0.1}
        lines={["Your best-seller, still in stock."]}
        size={128}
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
          bottom: 92,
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
  const { section, at } = scene(t)
  return (
    <AbsoluteFill style={{ fontFeatureSettings: '"ss01"', WebkitFontSmoothing: "antialiased" }}>
      {section === "forecast" && <Axes t={at} />}
      {t < sections.soldOut.from && <Opening t={t} />}
      {section === "soldOut" && <SoldOut t={t} />}
      {section === "reveal" && (
        <Scrim color={dusky} shown={1 - ramp(t, sections.reveal.to - 0.7, sections.reveal.to - 0.3)} />
      )}
      {section === "reveal" && (
        <Headline
          t={t}
          from={cues.told}
          to={sections.reveal.to - 0.3}
          lines={["Copacker tells you in time."]}
          size={124}
          color={cream}
          align="center"
          style={centered}
        />
      )}
      {t >= sections.forecast.from && t < sections.forecast.to && <Forecast t={t} />}
      {t >= sections.reorder.from && t < sections.reorder.to && (
        <>
          <Scrim color="rgb(8 36 38 / 0.8)" shown={ramp(t, moments.paper, moments.paper + 0.3)} />
          <Headline
            t={t}
            from={moments.paper + 0.15}
            to={sections.reorder.to - 0.1}
            lines={["Sent in one click."]}
            size={124}
            color={cream}
            align="center"
            style={centered}
          />
        </>
      )}
      {section === "packing" && <Packing t={t} />}
      {section === "labels" && <Labels t={t} />}
      {section === "split" && <Split t={t} />}
      {t >= sections.voyage.from && t < sections.voyage.to && <Voyage t={t} />}
      {section === "profit" && <Profit t={t} />}
      {t >= sections.agents.from && t < sections.agents.to && <Agents t={t} />}
      {t >= sections.stocked.from && <Ending t={t} />}
      <Captions t={t} />
    </AbsoluteFill>
  )
}
