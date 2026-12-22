import { AbsoluteFill } from "remotion"
import { bestSeller, count, leadTime, lostSales, money, month, networks, order } from "../data"
import { easeOut, easeOutHard, mixed, ramp, span } from "../motion"
import { brand, font } from "../theme"
import { cues, moments, scene, sections } from "../timeline"
import { docksShot, packed } from "../world/docks"
import { stockAt } from "../world/field"
import { forecastShot, spots, tip } from "../world/forecast"
import { journeyShot, orderAt, todayAt } from "../world/journey"
import { containerTop, portShot } from "../world/port"
import { Axes } from "./axes"
import { Captions } from "./captions"
import { Card, Figure, quiet } from "./cards"
import { Pin } from "./pin"
import { Cartons, GrossProfit, Updates } from "./shots"
import { centered, Headline } from "./type"

// Everything written over the 3D picture, section by section.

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
  return (
    <>
      <Scrim shown={ramp(t, selling.from + 0.4, selling.from + 0.8)} />
      <div
        style={{
          position: "absolute",
          inset: 0,
          opacity: ramp(t, 0.9, 1.4) * (1 - ramp(t, sections.seller.to - 0.5, sections.seller.to - 0.1)),
          background: "linear-gradient(90deg, rgb(16 12 10 / 0.8) 12%, transparent 58%)"
        }}
      />
      <Headline
        t={t}
        from={1.2}
        to={sections.seller.to - 0.1}
        at={[1.25, 1.5]}
        lines={["Your", "best-seller."]}
        size={150}
        color={cream}
        style={{ left: 110, top: 340 }}
      />
      <Headline
        t={t}
        from={6.75}
        to={selling.to + 0.2}
        at={[6.82, 7.1, 7.36, 7.75]}
        lines={[`Gone in ${bestSeller.daysLeft} days.`]}
        size={138}
        color={cream}
        align="center"
        style={centered}
      />
      <Card t={t} from={selling.from + 0.05} to={selling.to} style={{ left: 110, bottom: 160, width: 400 }}>
        <Figure value={count(left)} label="in stock" size={116} color={left < 260 ? brand.danger : brand.ink} />
      </Card>
      <Card t={t} from={7.3} to={selling.to} style={{ right: 110, bottom: 160, width: 400 }}>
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
    <Scrim shown={ramp(t, cues.restock - 0.1, cues.restock + 0.3)} tall={380} />
    <Headline
      t={t}
      from={cues.restock}
      to={moments.whole + 0.6}
      at={[9.1, 9.3, 9.55, 10.14, 10.5]}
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
      at={[17.15, 17.35, 17.7, 18.04, 18.64, 18.85, 19.1]}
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
  const { to: ends } = sections.forecast
  const planned = moments.lost[0] - 0.55
  return (
    <>
      <Scrim
        shown={
          t < moments.warned[0] || t >= moments.warned[1] ? 0.85 * ramp(t, moments.days[0], moments.days[0] + 0.5) : 0
        }
        tall={460}
      />
      <Pin t={t} from={moments.days[0] + 0.1} to={moments.runsOut} shot={shot} point={now.point} stem={64} lean={14}>
        {count(now.units)} left
      </Pin>
      {/* What it works out for every product, each as it's said. */}
      {[
        { text: "When you’ll run out.", at: moments.runsOut - 0.3 },
        { text: "When to reorder.", at: moments.orderBy - 0.1 },
        { text: "How many to buy.", at: moments.howMany - 0.1 }
      ].map(({ text, at }, i) => (
        <Headline
          key={text}
          t={t}
          from={at}
          to={planned}
          lines={[text]}
          size={96}
          color={cream}
          style={{ right: 110, left: "auto", top: 84 + i * 112, textAlign: "right" }}
        />
      ))}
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

// What each network takes, in the voice's own words.
const Rules = ({ t }: { t: number }) => (
  <>
    <Scrim shown={0.85 * ramp(t, cues.rules - 0.2, cues.rules + 0.2)} tall={360} />
    {/* The signs over the doors drift up behind the words as the camera pulls back, so they're dimmed first. */}
    <Scrim shown={ramp(t, moments.oversize - 1.4, moments.oversize - 0.9)} tall={560} />
    <Headline
      t={t}
      from={cues.rules}
      to={moments.oversize - 1.4}
      at={[64.02, 65, 65.2, 65.6, 65.95]}
      lines={["AWD: one SKU per carton."]}
      size={116}
      color={cream}
      align="center"
      style={centered}
    />
    <Headline
      t={t}
      from={moments.oversize - 1.3}
      to={moments.limits[0] - 1.4}
      at={[66.91, 67.7, 68, 68.35, 68.75]}
      lines={["GWD: no oversize items yet."]}
      size={116}
      color={cream}
      align="center"
      style={centered}
    />
    <Headline
      t={t}
      from={moments.limits[0] - 1.35}
      to={sections.rules.to}
      at={[69.55, 69.75, 70.81, 71.53, 72.11, 72.3, 72.5]}
      lines={["All three: size, weight, units per carton."]}
      size={96}
      color={cream}
      align="center"
      style={centered}
    />
    {/* What's checked on each network's carton, as the voice names it. */}
    {packed.map(({ name, point, size, weight, units }, i) => (
      <Pin
        key={name}
        t={t}
        from={moments.limits[0] - 0.5 + i * 0.08}
        to={sections.rules.to}
        shot={docksShot(t)}
        point={point}
        stem={36}
      >
        {name}
        {[size, weight, units].map((line, k) => {
          const from = (moments.limits[k] ?? 0) + i * 0.06
          return (
            <div
              key={line}
              style={{
                height: 44 * easeOutHard(span(t, from, from + 0.35)),
                overflow: "hidden",
                fontWeight: 500,
                fontSize: 32
              }}
            >
              {line}
            </div>
          )
        })}
      </Pin>
    ))}
  </>
)

// The packing list filled in as the case is packed, then the second check, on what's in it.
const Packing = ({ t }: { t: number }) => {
  const checked = moments.tape[1] + 0.12
  const list = moments.listed[0] - 0.3
  return (
    <>
      <Scrim shown={ramp(t, list, list + 0.3) * (1 - ramp(t, checked - 0.3, checked))} tall={330} />
      <Card
        t={t}
        from={list}
        to={checked}
        style={{ left: 90, top: 190, padding: 0, overflow: "hidden", borderRadius: 26 }}
      >
        <Cartons t={t} at={moments.listed} />
      </Card>
      <Headline
        t={t}
        from={moments.listed[0] - 0.05}
        to={checked}
        lines={["The packing list"]}
        size={104}
        color={cream}
        style={{ left: 90, top: 60 }}
      />
      <Scrim shown={ramp(t, moments.labels[0] - 0.2, moments.labels[0])} tall={330} />
      <Headline
        t={t}
        from={moments.labels[0] - 0.05}
        to={sections.packing.to}
        at={[79.32, 79.4, 79.5, 79.6]}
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
    <Scrim color={evening} shown={ramp(t, 90.5, 90.9) * (1 - ramp(t, sections.voyage.to - 0.5, sections.voyage.to))} />
    <Headline
      t={t}
      from={90.7}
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
          background: "linear-gradient(200deg, rgb(16 12 10 / 0.88) 22%, transparent 46%)"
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

const Agents = ({ t }: { t: number }) => (
  <>
    <Scrim shown={1 - ramp(t, moments.named[0] - 0.2, moments.named[0] + 0.1)} />
    <Headline
      t={t}
      from={cues.agents + 0.1}
      to={moments.named[0] - 0.1}
      at={[101.5, 101.8, 102.05, 102.2, 102.5, 102.81]}
      lines={["Or leave it to your agent."]}
      size={132}
      color={cream}
      align="center"
      style={centered}
    />
  </>
)

// Hundreds of products, each with its own dates, then what Copacker says about them.
const Shelves = ({ t }: { t: number }) => (
  <>
    <Scrim shown={ramp(t, 22.6, 22.9)} />
    {[
      { text: "Hundreds of products.", from: 22.8, to: 24.05, at: [22.92, 23.15, 23.3] },
      {
        text: "Each runs out on its own date.",
        from: 24.1,
        to: 25.95,
        at: [24.12, 24.2, 24.4, 24.6, 24.75, 24.94, 25.1]
      },
      {
        text: "Each takes its own time to restock.",
        from: 26,
        to: 27.95,
        at: [26, 26.05, 26.1, 26.16, 26.3, 26.55, 26.74]
      },
      { text: "Know what to reorder.", from: 30.6, to: 32.5, at: [30.62, 30.83, 30.95, 31.07] }
    ].map(({ text, ...times }) => (
      <Headline key={text} t={t} {...times} lines={[text]} size={112} color={cream} align="center" style={centered} />
    ))}
  </>
)

const Ending = ({ t }: { t: number }) => {
  const risen = (at: number) => {
    const x = easeOutHard(span(t, at - 0.1, at + 0.6))
    return { opacity: x, transform: `translateY(${(1 - x) * 60}px)` }
  }
  return (
    <>
      <Scrim shown={1} />
      <Headline
        t={t}
        from={cues.stocked + 0.2}
        to={114.35}
        at={[112.5, 112.8, 113, 113.4, 113.55]}
        lines={["Everything you sell, in stock."]}
        size={128}
        color={cream}
        align="center"
        style={centered}
      />
      <Headline
        t={t}
        from={114.4}
        to={sections.stocked.to - 0.1}
        at={[114.5, 114.8, 115.9, 116.1, 117.07]}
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
  const { section, at } = scene(t)
  return (
    <AbsoluteFill style={{ fontFeatureSettings: '"ss01"', WebkitFontSmoothing: "antialiased" }}>
      {section === "forecast" && <Axes t={at} />}
      {t < sections.soldOut.from && <Opening t={t} />}
      {section === "soldOut" && <SoldOut t={t} />}
      {t >= sections.hundreds.from && t < sections.reveal.to && <Shelves t={t} />}
      {t >= sections.forecast.from && t < sections.forecast.to && <Forecast t={t} />}
      {t >= sections.reorder.from && t < sections.reorder.to && (
        <>
          <Scrim shown={ramp(t, moments.paper, moments.paper + 0.3)} />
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
      {section === "shipment" && (
        <>
          <Scrim shown={ramp(t, moments.checks, moments.checks + 0.4)} tall={360} />
          <Headline
            t={t}
            from={moments.checks + 0.1}
            to={sections.shipment.to}
            lines={["Checked before packing starts."]}
            size={112}
            color={cream}
            align="center"
            style={centered}
          />
        </>
      )}
      {section === "rules" && <Rules t={t} />}
      {section === "packing" && <Packing t={t} />}
      {section === "split" && <Split t={t} />}
      {t >= sections.voyage.from && t < sections.voyage.to && <Voyage t={t} />}
      {section === "profit" && <Profit t={t} />}
      {t >= sections.agents.from && t < sections.agents.to && <Agents t={t} />}
      {t >= sections.stocked.from && <Ending t={t} />}
      <Captions t={t} />
    </AbsoluteFill>
  )
}
