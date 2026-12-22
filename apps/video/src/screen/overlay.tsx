import { AbsoluteFill } from "remotion"
import { bestSeller, count, leadTime, lostSales, money, month, networks, order } from "../data"
import { easeIn, easeOut, easeOutHard, mixed, ramp, span } from "../motion"
import { brand, font } from "../theme"
import { cues, moments, scene, sections } from "../timeline"
import { blockTop, caseShot } from "../world/case"
import { stockAt } from "../world/field"
import { forecastShot, spots, tip } from "../world/forecast"
import { journeyShot, orderAt, todayAt } from "../world/journey"
import { soldAt } from "../world/listings"
import { Axes } from "./axes"
import { Captions } from "./captions"
import { Card, Figure, quiet, Steps } from "./cards"
import { Pin } from "./pin"
import { Cartons, GrossProfit, Updates } from "./shots"
import { beside, centered, Headline, Rise } from "./type"

// Everything written over the 3D picture, section by section.

// Words on the darker sets.
const cream = "#fff6ec"

// The set's own color, faded in from the top, so a headline reads over bottles in flight.
const Scrim = ({ color, shown }: { color: string; shown: number }) => (
  <div
    style={{
      position: "absolute",
      inset: "0 0 auto",
      height: 430,
      opacity: shown,
      background: `linear-gradient(${color} 42%, transparent)`
    }}
  />
)

const Opening = ({ t }: { t: number }) => {
  const left = stockAt(t)
  const dark = ramp(t, 6.2, 6.8)
  return (
    <>
      <Scrim color="#1c0503" shown={dark * 0.9} />
      <Headline
        t={t}
        from={cues.bestSeller + 0.1}
        to={2.45}
        lines={["This is your", "best-seller."]}
        size={150}
        color={cream}
        style={{ left: 110, top: 340 }}
      />
      <Headline
        t={t}
        from={cues.sells}
        to={sections.listings.to}
        lines={[`It sells ${bestSeller.perDay} a day.`]}
        size={138}
        color={cream}
        align="center"
        style={centered}
      />
      <Card t={t} from={2.65} to={5} style={{ left: 750, bottom: 70, width: 420, textAlign: "center" }}>
        <Figure value={String(soldAt(t))} label="sold today" size={136} />
      </Card>
      <Headline
        t={t}
        from={cues.gone - 0.05}
        to={sections.soldOut.from}
        lines={[`In ${bestSeller.daysLeft} days, it’s gone.`]}
        size={138}
        color={cream}
        align="center"
        style={centered}
      />
      <Card t={t} from={5.05} to={7} style={{ left: 110, bottom: 90, width: 400 }}>
        <Figure value={count(left)} label="in stock" size={116} color={left < 260 ? brand.danger : brand.ink} />
      </Card>
      <Card t={t} from={5.12} to={7} style={{ right: 110, bottom: 90, width: 400 }}>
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
      to={cues.late}
      lines={[`But restocking takes ${leadTime} days.`]}
      size={132}
      color="#fff3ee"
      align="center"
      style={centered}
    />
    <Headline
      t={t}
      from={cues.late}
      to={14}
      lines={["You needed to reorder six weeks ago."]}
      size={106}
      color="#fff3ee"
      align="center"
      style={centered}
    />
    <Pin t={t} from={moments.lasts[0]} to={13.9} shot={journeyShot(t)} point={todayAt} stem={40}>
      Today
    </Pin>
    <Pin t={t} from={moments.slides[1]} to={13.9} shot={journeyShot(t)} point={orderAt(t)} stem={40} lean={14}>
      6 weeks ago
    </Pin>
  </>
)

const Forecast = ({ t }: { t: number }) => {
  const shot = forecastShot(t)
  const lost = lostSales * easeOut(span(t, moments.lost[0], moments.lost[1]))
  const now = tip(t)
  return (
    <>
      <Pin t={t} from={moments.days[0] + 0.1} to={moments.runsOut} shot={shot} point={now.point} stem={64} lean={14}>
        {count(now.units)} left
      </Pin>
      <Headline
        t={t}
        from={24.5}
        to={29.6}
        lines={["Know when", "to reorder."]}
        size={128}
        color={cream}
        style={{ right: 110, left: "auto", top: 110, textAlign: "right" }}
      />
      <Pin t={t} from={moments.runsOut} to={29.55} shot={shot} point={spots.soldOut} stem={130} tone="danger">
        Runs out Nov 24
      </Pin>
      <Pin t={t} from={moments.orderBy} to={29.55} shot={shot} point={spots.today} stem={50} lean={14} tone="orange">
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
        from={29.85}
        to={moments.warned[0]}
        lines={["Miss it, and you lose"]}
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
        from={33.95}
        to={35.9}
        lines={["Order on time. Stay in stock."]}
        size={112}
        color={cream}
        align="center"
        style={centered}
      />
      {(t < moments.warned[0] || t >= moments.warned[1]) && (
        <Pin t={t} from={30.6} to={moments.arrives} shot={shot} point={spots.gap} stem={150} tone="danger">
          Out of stock for {leadTime - bestSeller.daysLeft} days
        </Pin>
      )}
      <Pin
        t={t}
        from={moments.arrives + 0.1}
        to={35.9}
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
      from={42.25}
      to={45.8}
      lines={["Your supplier", "fills in the rest."]}
      size={104}
      color={cream}
      style={beside}
    />
    <Card
      t={t}
      from={42.5}
      to={45.85}
      style={{ left: 111, top: 712, padding: 0, overflow: "hidden", borderRadius: 26 }}
    >
      <Cartons t={t} />
    </Card>
  </>
)

const Labels = ({ t }: { t: number }) => (
  <Headline
    t={t}
    from={46.3}
    to={51.95}
    lines={["Every label, made for you."]}
    size={124}
    color={cream}
    align="center"
    style={centered}
  />
)

const Split = ({ t }: { t: number }) => (
  <>
    <Headline
      t={t}
      from={53.5}
      to={57.6}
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
        to={57.55}
        shot={caseShot(t)}
        point={blockTop(i, t)}
        stem={46}
      >
        <div style={{ fontSize: 48 }}>{network.name}</div>
        <div style={{ fontSize: 30, fontWeight: 500, color: quiet }}>{network.detail}</div>
      </Pin>
    ))}
  </>
)

// The sky over the ship, deepened behind its words.
const evening = "rgb(112 44 20 / 0.72)"

const Voyage = ({ t }: { t: number }) => (
  <>
    <Scrim color={evening} shown={ramp(t, 60.4, 61)} />
    <Headline
      t={t}
      from={60.7}
      to={67.85}
      lines={["Everyone on", "the same order."]}
      size={104}
      color={cream}
      style={{ left: 110, top: 84 }}
    />
    <Card
      t={t}
      from={moments.updates[0] - 0.05}
      to={67.85}
      style={{ left: 110, top: 336, padding: "8px 10px", overflow: "hidden" }}
    >
      <Updates t={t} at={moments.updates} scale={1.55} />
    </Card>
  </>
)

const Profit = ({ t }: { t: number }) => {
  const kept = t >= moments.kept - 0.15
  const swap = moments.kept - 0.2
  const spent = (month.sales - month.profit) * easeOut(span(t, swap, moments.kept + 0.25))
  return (
    <>
      <Headline
        t={t}
        from={68.7}
        to={swap}
        lines={["What you sold."]}
        size={112}
        color={cream}
        style={{ left: 110, top: 70 }}
      />
      <Headline
        t={t}
        from={swap}
        to={73.85}
        lines={["What you kept."]}
        size={112}
        color={cream}
        style={{ left: 110, top: 70 }}
      />
      <div
        style={{
          position: "absolute",
          left: 104,
          top: 188,
          fontFamily: font.sans,
          fontWeight: 600,
          fontSize: 172,
          lineHeight: 1,
          letterSpacing: "-0.055em",
          fontVariantNumeric: "tabular-nums",
          color: kept ? "#ffb04a" : cream,
          opacity: span(t, 68.75, 69) * (1 - span(t, 73.6, 73.85)),
          transformOrigin: "0 50%",
          scale: String(1 + 0.06 * Math.exp(-Math.max(0, t - swap) * 7) * (kept ? 1 : 0))
        }}
      >
        {money(month.sales * easeOut(span(t, 68.7, 69.1)) - spent)}
      </div>
      <Card t={t} from={68.55} to={73.85} style={{ left: 110, top: 400, padding: 0, overflow: "hidden" }}>
        <GrossProfit t={t} at={[68.75, ...moments.costs, moments.kept - 0.15]} />
      </Card>
    </>
  )
}

const prompt = "Reorder anything that runs out before it arrives, and send it to AWD."
const Agents = ({ t }: { t: number }) => {
  const [from, to] = moments.asked
  const typed = prompt.slice(0, Math.round(prompt.length * span(t, from, to)))
  const sent = easeIn(span(t, moments.linked - 0.3, moments.linked))
  const cut = [
    { word: "Plan.", from: moments.plan, to: moments.order },
    { word: "Order.", from: moments.order, to: moments.ship },
    { word: "Ship.", from: moments.ship, to: moments.alongside }
  ].find((each) => t >= each.from && t < each.to)
  return (
    <>
      {t < moments.linked && (
        <AbsoluteFill
          style={{ backdropFilter: `blur(${13 * (1 - ramp(t, moments.linked - 0.45, moments.linked))}px)` }}
        />
      )}
      <Headline
        t={t}
        from={cues.agents}
        to={moments.linked - 0.05}
        lines={["Or ask your agent."]}
        size={132}
        color={cream}
        align="center"
        style={{ left: 0, right: 0, top: 170 }}
      />
      {t >= 74.2 && t < moments.linked && (
        <div
          style={{
            position: "absolute",
            left: 260,
            right: 260,
            top: 430,
            padding: "46px 56px",
            minHeight: 220,
            borderRadius: 48,
            background: "rgb(48 41 36 / 0.86)",
            boxShadow: "inset 0 0 0 2px rgb(255 255 255 / 0.12), 0 40px 120px rgb(0 0 0 / 0.5)",
            fontFamily: font.sans,
            fontSize: 58,
            fontWeight: 500,
            lineHeight: 1.22,
            letterSpacing: "-0.03em",
            color: cream,
            opacity: easeOut(span(t, 74.2, 74.6)) * (1 - sent),
            transform: `translateY(${mixed(60, 0, easeOutHard(span(t, 74.2, 74.9))) + sent * 130}px) scale(${1 - sent * 0.5})`
          }}
        >
          {typed}
          <span
            style={{
              display: "inline-block",
              width: 5,
              height: 58,
              marginLeft: 6,
              verticalAlign: "-10px",
              background: brand.orange,
              opacity: t < to || t % 0.8 < 0.4 ? 1 : 0
            }}
          />
        </div>
      )}
      {t >= 77.4 && t < 79.35 && <Scrim color="rgb(18 14 12 / 0.88)" shown={ramp(t, 77.4, 77.8)} />}
      <Headline
        t={t}
        from={77.5}
        to={79.35}
        lines={["Works with the agents you use."]}
        size={104}
        color={cream}
        align="center"
        style={{ left: 0, right: 0, top: 120 }}
      />
      {cut?.word === "Ship." && <Scrim color={evening} shown={1} />}
      {cut && (
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: 40,
            textAlign: "center",
            fontFamily: font.sans,
            fontWeight: 600,
            fontSize: 176,
            lineHeight: 1,
            letterSpacing: "-0.06em",
            color: cream
          }}
        >
          <Rise t={t} at={cut.from - 0.12}>
            {cut.word}
          </Rise>
        </div>
      )}
      <Card t={t} from={79.3} to={moments.plan} style={{ right: 110, top: 270, width: 800 }}>
        <Steps
          t={t}
          gap={30}
          steps={[
            { at: moments.works[0], text: "Found 2 products to reorder" },
            { at: moments.works[1], text: `Created ${order.number}` },
            { at: moments.works[2], text: `Sent ${order.number} to the supplier` },
            { at: moments.works[3], text: "Planned the Amazon AWD shipment" }
          ]}
        />
      </Card>
    </>
  )
}

// The orange sets, deepened behind their headline.
const dusky = "rgb(150 46 6 / 0.82)"

const Ending = ({ t }: { t: number }) => {
  const join = easeOutHard(span(t, moments.join, moments.join + 0.7))
  return (
    <>
      <Scrim color={dusky} shown={1} />
      <Headline
        t={t}
        from={cues.stocked}
        to={89.9}
        lines={[`${bestSeller.perDay} a day. Still in stock.`]}
        size={128}
        color={cream}
        align="center"
        style={centered}
      />
      <Headline
        t={t}
        from={moments.restocking}
        to={100}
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
          color: brand.ink,
          opacity: join,
          transform: `translateY(${(1 - join) * 60}px)`
        }}
      >
        <span
          style={{
            padding: "26px 48px",
            borderRadius: 999,
            background: brand.ink,
            color: "#ffffff",
            boxShadow: "0 20px 50px rgb(60 40 20 / 0.3)"
          }}
        >
          Join the waitlist
        </span>
        <span
          style={{
            padding: "26px 44px",
            borderRadius: 999,
            background: "#ffffff",
            boxShadow: "0 20px 50px rgb(60 40 20 / 0.16)"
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
      {section === "reveal" && <Scrim color={dusky} shown={1 - ramp(t, 17.3, 17.7)} />}
      {section === "connect" && <Scrim color={dusky} shown={1 - ramp(t, moments.sales - 0.25, moments.sales + 0.1)} />}
      {section === "reveal" && (
        <Headline
          t={t}
          from={cues.told}
          to={17.7}
          lines={["Copacker would have told you."]}
          size={124}
          color={cream}
          align="center"
          style={centered}
        />
      )}
      {section === "connect" && (
        <Headline
          t={t}
          from={18.1}
          to={moments.sales + 0.1}
          lines={["Every sale, from every store."]}
          size={124}
          color={cream}
          align="center"
          style={centered}
        />
      )}
      {t >= sections.forecast.from && t < sections.forecast.to && <Forecast t={t} />}
      {t >= sections.reorder.from && t < sections.reorder.to && (
        <>
          <Headline
            t={t}
            from={37.45}
            to={38.75}
            lines={["Reorder in one click."]}
            size={124}
            color={cream}
            align="center"
            style={centered}
          />
          <Headline
            t={t}
            from={40.3}
            to={41.8}
            lines={["Sent to your supplier."]}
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
