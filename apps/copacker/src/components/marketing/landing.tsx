import { Bot, CalendarClock, ChartColumn, ClipboardList, PackageSearch, RefreshCw, Route, Split } from "lucide-react"
import { Suspense } from "react"
import { useTranslations } from "use-intl"
import { cn } from "@/lib/utils"
import { Agents } from "./agents"
import { orderNumber, orderNumberInText, people, useDemo } from "./demo"
import { Faq } from "./faq"
import { Film } from "./film"
import { Hero, HeroCard, HeroDate, HeroStage } from "./hero"
import { Journey } from "./journey"
import { Arrow, Below, Chip, ProductLine, Say, Ticks } from "./parts"
import { usePrepFiles } from "./prep-files"
import { Reporting } from "./profit"
import { PurchaseOrders } from "./purchase-orders"
import { RestockPlan } from "./restock-plan"
import { Site } from "./site"
import { WaitlistLink } from "./site-links"
import { cta, ctaQuiet, half, halfPicture, halves } from "./site-styles"
import { SplitShipments } from "./split-shipments"
import { StockSync } from "./stock-sync"
import { Stores } from "./store-marks"
import { Tour } from "./tour"
import { Waitlist } from "./waitlist"

// The marketing page anyone signed out sees at /, for sellers: what Copacker does, then each job with the part of the
// app that does it. Suppliers have their own (./suppliers).

// The order the page follows, ready for its supplier.
function OrderCard() {
  const t = useTranslations("marketing")
  const { units, money } = useDemo()
  const files = usePrepFiles()
  return (
    <HeroCard spot="order">
      <p className="flex items-center justify-between gap-3">
        <span className="text-[20px] font-medium tracking-[-0.03em]">{orderNumber}</span>
        <Chip tone="good">{t("hero.labelsReady")}</Chip>
      </p>
      <p className="mt-0.5 mb-4 flex items-center gap-2 text-[15px] text-(--soft)">
        {people.supplier}
        <Arrow className="w-[17px]" />
        Amazon FBA
      </p>
      <ProductLine
        detail={t("demo.unitsAt", { units: units(1200), price: money(7.2, 2) })}
        end={money(8640)}
        className="-mx-1.5 rounded-xl bg-(--steel) p-3"
      />
      <Ticks
        rows={[...files, { label: t("papers.commercialInvoice"), note: t("demo.attached") }]}
        className="mt-4 max-[861px]:text-[15px]"
        rowClassName="max-[861px]:gap-2"
        // Each file ticks off as the card lands.
        tickClassName="motion-safe:animate-in motion-safe:zoom-in-0 motion-safe:duration-500 motion-safe:ease-(--out) motion-safe:fill-mode-both motion-safe:[animation-delay:calc(0.55s+var(--row)*0.09s)]"
        noteClassName="max-[861px]:text-[14px]"
      />
    </HeroCard>
  )
}

function TripCard() {
  const t = useTranslations("marketing.hero")
  const { day } = useDemo()
  const stops = [
    { name: t("stops.ordered"), date: day(9, 2), done: true },
    { name: t("stops.packed"), date: day(9, 6), done: true },
    { name: t("stops.inTransit"), date: day(9, 9), done: true },
    { name: t("stops.due"), date: day(10, 2), done: false }
  ]
  return (
    <HeroCard spot="trip">
      <p className="flex items-center justify-between gap-3 text-[15px]">
        <span className="text-(--soft)">{t("route")}</span>
        <Chip>{t("stops.inTransit")}</Chip>
      </p>
      <p className="mt-0.5 flex items-center gap-2 text-[21px] font-medium tracking-[-0.03em]">
        Shenzhen
        <Arrow className="w-5 text-(--soft)" />
        Long Beach
      </p>
      <ol className="mt-3.5 grid grid-cols-4 gap-1 text-[13.5px] leading-[1.35] tracking-[-0.02em] max-[381px]:grid-cols-2 max-[381px]:gap-y-3">
        {stops.map(({ name, date, done }, index) => (
          <li key={name}>
            <span aria-hidden className="mb-[9px] block h-1.5 overflow-hidden rounded-[3px] bg-(--mid)">
              {done && (
                <span
                  style={{ animationDelay: `${1 + index * 0.25}s` }}
                  className="block h-full origin-left rounded-[3px] bg-(--orange) motion-safe:animate-fill rtl:origin-right"
                />
              )}
            </span>
            <span className="block font-medium">{name}</span>
            <span className="text-(--soft)">{date}</span>
          </li>
        ))}
      </ol>
    </HeroCard>
  )
}

function SellersOrder() {
  const t = useTranslations("marketing")
  const { day, units } = useDemo()
  return (
    <HeroStage alt={t("hero.picture", { buyer: people.seller })}>
      <HeroDate label={t("hero.reorderBy")} date={day(9, 2)} detail={units(1200)} />
      <Suspense>
        <OrderCard />
      </Suspense>
      <Suspense>
        <TripCard />
      </Suspense>
    </HeroStage>
  )
}

function SellersHero() {
  const t = useTranslations("marketing")
  return (
    <Hero
      turns={[t("hero.turns.restock"), t("hero.turns.sync"), t("hero.turns.plan"), t("hero.turns.ship")]}
      end={t("hero.end")}
      text={t("hero.text")}
      actions={
        <>
          <WaitlistLink from="sellers" className={cta}>
            {t("site.joinWaitlist")}
          </WaitlistLink>
          <Film className={cn(cta, ctaQuiet)} />
        </>
      }
    >
      <SellersOrder />
    </Hero>
  )
}

function SellersTour() {
  const t = useTranslations("marketing")
  return (
    <Tour
      title={t("tour.sellers.title")}
      jobs={[
        {
          icon: ClipboardList,
          name: t("topics.purchaseOrders"),
          text: t("tour.sellers.purchaseOrders"),
          section: "purchase-orders"
        },
        { icon: Route, name: t("topics.orderTracking"), text: t("tour.sellers.tracking"), section: "tracking" },
        { icon: Split, name: t("topics.splitShipments"), text: t("tour.sellers.split"), section: "split" },
        {
          icon: RefreshCw,
          name: t("topics.inventorySync"),
          text: t("tour.sellers.inventory"),
          section: "inventory"
        },
        {
          icon: CalendarClock,
          name: t("topics.restocking"),
          text: t("tour.sellers.restocking"),
          section: "restocking"
        },
        { icon: ChartColumn, name: t("topics.reporting"), text: t("tour.sellers.reporting"), section: "reporting" },
        { icon: Bot, name: t("topics.mcp"), text: t("tour.sellers.mcp"), section: "mcp" },
        {
          icon: PackageSearch,
          name: t("topics.packingChecks"),
          text: t("tour.sellers.packingChecks"),
          section: "packing-checks"
        }
      ]}
      screens={(["po-seller", "restock", "overview"] as const).map((image) => ({
        image,
        name: t(`tour.screens.${image}.name`),
        caption: t(`tour.screens.${image}.caption`),
        alt: t(`tour.screens.${image}.alt`)
      }))}
    />
  )
}

function StockAndPlan() {
  const t = useTranslations("marketing")
  return (
    <div className={halves}>
      <section id="inventory" aria-labelledby="inventory-title" className={half}>
        <Say
          id="inventory"
          topic={t("topics.inventorySync")}
          title={t("stock.title")}
          text={[t("stock.text"), t("stock.more")]}
          size="half"
          className="max-[861px]:px-1"
        />
        <div className={halfPicture}>
          <StockSync />
        </div>
      </section>
      <section id="restocking" aria-labelledby="restocking-title" className={half}>
        <Say
          id="restocking"
          topic={t("topics.restocking")}
          title={t("plan.title")}
          text={[t("plan.text"), t("plan.more")]}
          size="half"
          className="max-[861px]:px-1"
        />
        <div className={halfPicture}>
          <RestockPlan />
        </div>
      </section>
    </div>
  )
}

function SellersAgents() {
  const t = useTranslations("marketing")
  const { day, units } = useDemo()
  const pickup = t("agents.pickup", { date: day(9, 7) })
  return (
    <Agents
      title={t("agents.sellers.title")}
      text={t("agents.sellers.text")}
      talk={{
        ask: t("agents.sellers.ask"),
        steps: [
          t("agents.sellers.steps.checked"),
          t("agents.sellers.steps.drafted", { number: orderNumberInText, count: 1200 }),
          t("agents.sellers.steps.planned")
        ],
        partners: [
          {
            role: t("agents.roles.supplier"),
            name: people.supplier,
            says: t("agents.sellers.supplier", { count: 75 })
          },
          {
            role: t("agents.roles.forwarder"),
            name: people.forwarder,
            says: t("agents.forwarder", { date: day(9, 7, "long") })
          }
        ],
        messages: [
          { party: "yours", sends: true, text: t("agents.checkStock") },
          { party: "yours", sends: false, text: units(1600), step: 0 },
          {
            party: "yours",
            sends: true,
            text: orderNumber,
            step: 1,
            status: { text: t("agents.status.draft"), settled: false }
          },
          {
            party: "first",
            sends: false,
            text: orderNumber,
            status: { text: t("agents.status.ordered"), settled: false }
          },
          {
            party: "first",
            sends: true,
            text: t("papers.packingList"),
            says: true,
            status: { text: t("agents.status.packed"), settled: true }
          },
          { party: "yours", sends: false, text: t("demo.cartons", { count: 75 }), step: 2 },
          { party: "second", sends: false, text: t("agents.shipment") },
          { party: "second", sends: true, text: pickup, says: true, status: { text: pickup, settled: true } },
          { party: "yours", sends: false, text: pickup }
        ]
      }}
      cli={{
        title: t("connect.sellers.title"),
        text: t("connect.sellers.text"),
        commands: ["copacker inventory list --json", "copacker report restock --json"]
      }}
    />
  )
}

function SellersFaq() {
  const t = useTranslations("marketing")
  return (
    <Faq
      page="sellers"
      title={t("faq.sellers.title")}
      questions={(
        ["stores", "reorders", "supplierFiles", "accounts", "forwarders", "warehouse", "awd", "cost"] as const
      ).map((key) => ({
        question: t(`faq.sellers.questions.${key}.question`),
        answer: t(`faq.sellers.questions.${key}.answer`)
      }))}
    />
  )
}

export function Landing() {
  return (
    <Site page="sellers">
      <main id="main-content">
        <SellersHero />
        <Stores />
        <Below tall={[1580, 1390]}>
          <SellersTour />
        </Below>
        <Below tall={[2220, 1120]}>
          <PurchaseOrders />
        </Below>
        <Suspense>
          <Journey audience="sellers" />
        </Suspense>
        <Below tall={[1470, 950]}>
          <SplitShipments />
        </Below>
        <Below tall={[2140, 1080]}>
          <StockAndPlan />
        </Below>
        <Below tall={[1120, 970]}>
          <Reporting />
        </Below>
        <Below tall={[2150, 1290]}>
          <SellersAgents />
        </Below>
        <Below tall={[1020, 840]}>
          <SellersFaq />
        </Below>
        <Below tall={[1090, 810]}>
          <Waitlist suggested="seller" />
        </Below>
      </main>
    </Site>
  )
}
