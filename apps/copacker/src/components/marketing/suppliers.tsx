import { Bot, ClipboardList, Printer, Store, Tag, Truck } from "lucide-react"
import { Suspense } from "react"
import { useTranslations } from "use-intl"
import { cn } from "@/lib/utils"
import { Agents } from "./agents"
import { CatalogPortal, CatalogPrices } from "./catalog"
import { orderNumber, orderNumberInText, people, useDemo } from "./demo"
import { Faq } from "./faq"
import { Hero, HeroCard, HeroDate, HeroStage } from "./hero"
import { Journey } from "./journey"
import { PrintedLabels } from "./labels"
import { Arrow, Below, Chip, Facts, ProductLine, Say, Ticks } from "./parts"
import { usePrepFiles } from "./prep-files"
import { Site } from "./site"
import { SiteLink, WaitlistLink } from "./site-links"
import { block, card, cta, ctaQuiet, half, halfPicture, halves, tray } from "./site-styles"
import { Tour } from "./tour"
import { Waitlist } from "./waitlist"

// The marketing page for suppliers, at /suppliers: selling from a catalog, then getting each order packed, labeled and
// handed over. It follows the same order as the sellers' page, from the other side.

function OrderCard() {
  const t = useTranslations("marketing")
  const { units, money, percent } = useDemo()
  return (
    <HeroCard spot="order">
      <p className="flex items-center justify-between gap-3">
        <span className="text-[20px] font-medium tracking-[-0.03em]">{orderNumber}</span>
        <Chip>{t("suppliers.newOrder")}</Chip>
      </p>
      <p className="mt-0.5 mb-4 flex items-center gap-2 text-[15px] text-(--soft)">
        {people.seller}
        <Arrow className="w-[17px]" />
        Amazon FBA
      </p>
      <ProductLine
        detail={t("demo.unitsAt", { units: units(1200), price: money(8, 2) })}
        end={money(9600)}
        className="-mx-1.5 rounded-xl bg-(--steel) p-3"
      />
      <Facts
        rows={[
          [t("suppliers.buyerDiscount", { share: percent(10) }), `−${money(960)}`],
          [t("suppliers.orderTotal"), money(8640)]
        ]}
        strongLast
        className="mt-4"
      />
    </HeroCard>
  )
}

function PapersCard() {
  const t = useTranslations("marketing.suppliers")
  const files = usePrepFiles()
  return (
    <HeroCard spot="papers">
      <p className="font-medium">{t("readyToPack")}</p>
      <Ticks
        rows={files}
        className="mt-[18px] max-[861px]:text-[15px]"
        rowClassName="max-[861px]:gap-2"
        noteClassName="max-[861px]:text-[14px]"
      />
    </HeroCard>
  )
}

const feature = "grid items-center gap-x-[clamp(32px,5vw,80px)] gap-y-9 max-[1081px]:grid-cols-[minmax(0,1fr)]"

function SuppliersOrder() {
  const t = useTranslations("marketing")
  const { day } = useDemo()
  return (
    <HeroStage alt={t("suppliers.hero.picture")}>
      <HeroDate label={t("suppliers.pickup")} date={day(9, 7)} detail={people.forwarder} />
      <Suspense>
        <OrderCard />
      </Suspense>
      <Suspense>
        <PapersCard />
      </Suspense>
    </HeroStage>
  )
}

function SuppliersHero() {
  const t = useTranslations("marketing")
  return (
    <Hero
      turns={[t("suppliers.hero.turn")]}
      end={t("suppliers.hero.end")}
      text={t("suppliers.hero.text")}
      actions={
        <>
          <WaitlistLink from="suppliers" className={cta}>
            {t("site.joinWaitlist")}
          </WaitlistLink>
          <SiteLink from="suppliers" to="suppliers" section="catalogs" className={cn(cta, ctaQuiet)}>
            {t("suppliers.hero.explore")}
          </SiteLink>
        </>
      }
    >
      <SuppliersOrder />
    </Hero>
  )
}

function SuppliersTour() {
  const t = useTranslations("marketing")
  return (
    <Tour
      title={t("tour.suppliers.title")}
      jobs={[
        { icon: Store, name: t("topics.catalogs"), text: t("tour.suppliers.catalogs"), section: "catalogs" },
        { icon: Tag, name: t("topics.catalogPricing"), text: t("tour.suppliers.pricing"), section: "pricing" },
        {
          icon: ClipboardList,
          name: t("topics.buyerOrders"),
          text: t("tour.suppliers.orders"),
          section: "orders"
        },
        { icon: Printer, name: t("topics.amazonPaperwork"), text: t("tour.suppliers.amazon"), section: "amazon" },
        { icon: Truck, name: t("topics.freightHandoffs"), text: t("tour.suppliers.freight"), section: "freight" },
        { icon: Bot, name: t("topics.mcp"), text: t("tour.suppliers.mcp"), section: "mcp" }
      ]}
      screens={(["po-supplier", "catalog", "packet"] as const).map((image) => ({
        image,
        name: t(`tour.screens.${image}.name`),
        caption: t(`tour.screens.${image}.caption`),
        alt: t(`tour.screens.${image}.alt`)
      }))}
    />
  )
}

function Catalogs() {
  const t = useTranslations("marketing")
  return (
    <section
      id="catalogs"
      aria-labelledby="catalogs-title"
      className={cn(block, feature, "grid-cols-[minmax(0,4.6fr)_minmax(0,7.4fr)]")}
    >
      <Say
        id="catalogs"
        topic={t("topics.catalogs")}
        title={t("catalog.title")}
        text={[t("catalog.text"), t("catalog.more")]}
      />
      <div className={cn(tray, "p-[clamp(12px,2.6vw,36px)] max-[861px]:p-3")}>
        <CatalogPortal />
      </div>
    </section>
  )
}

function Pricing() {
  const t = useTranslations("marketing")
  return (
    <section
      id="pricing"
      aria-labelledby="pricing-title"
      className={cn(block, feature, "grid-cols-[minmax(0,7.4fr)_minmax(0,4.6fr)]")}
    >
      <Say
        id="pricing"
        topic={t("topics.catalogPricing")}
        title={t("catalog.pricing.title")}
        text={[t("catalog.pricing.text")]}
        className="min-[1081px]:order-2"
      />
      <CatalogPrices />
    </section>
  )
}

function PaperworkAndFreight() {
  const t = useTranslations("marketing")
  const { day, cartons, number } = useDemo()
  const files = usePrepFiles()
  return (
    <div className={halves}>
      <section id="amazon" aria-labelledby="amazon-title" className={half}>
        <Say
          id="amazon"
          topic={t("topics.amazonPaperwork")}
          title={t("suppliers.amazon.title")}
          text={[t("suppliers.amazon.text")]}
          size="half"
          className="max-[861px]:px-1"
        />
        <div className={halfPicture}>
          <PrintedLabels />
          <div className={cn(card, "mt-3 flex flex-col")}>
            <Ticks rows={files} className="flex-1 content-between" />
          </div>
        </div>
      </section>
      <section id="freight" aria-labelledby="freight-title" className={half}>
        <Say
          id="freight"
          topic={t("topics.freightHandoffs")}
          title={t("suppliers.freight.title")}
          text={[t("suppliers.freight.text")]}
          size="half"
          className="max-[861px]:px-1"
        />
        <div className={cn(halfPicture, "grid-rows-[1fr_auto]")}>
          <div className={cn(card, "flex flex-col")}>
            <p className="flex flex-wrap items-center justify-between gap-3">
              <span className="min-w-0 flex-1 basis-32 text-[20px] font-medium tracking-[-0.03em]">
                {t("suppliers.freight.sharedWith", { forwarder: people.forwarder })}
              </span>
              <Chip tone="good">{t("suppliers.freight.ready")}</Chip>
            </p>
            <Ticks
              rows={[
                { label: t("papers.commercialInvoice"), note: t("demo.attached") },
                { label: t("papers.packingList"), note: cartons(75) },
                { label: t("papers.billOfLading"), note: t("demo.fromCarrier") },
                { label: t("papers.orderPickupForm"), note: t("demo.fromAgl") },
                { label: t("papers.packingInstructions"), note: t("demo.attached") }
              ]}
              className="mt-[18px] flex-1 content-between"
            />
          </div>
          <Facts
            rows={[
              [t("suppliers.freight.cartons"), t("suppliers.freight.onPallets", { cartons: 75, pallets: 3 })],
              [
                t("suppliers.freight.weight"),
                t("suppliers.freight.weightIs", { weight: number(555), volume: number(7.2) })
              ],
              [t("suppliers.pickup"), day(9, 7)],
              [t("suppliers.freight.carrier"), people.forwarder],
              [t("suppliers.freight.tracking"), "BYL 4402 118"],
              [t("suppliers.freight.due"), day(10, 2)]
            ]}
            className={cn(card, "mt-3")}
          />
        </div>
      </section>
    </div>
  )
}

function SuppliersAgents() {
  const t = useTranslations("marketing")
  const { day, units, cartons } = useDemo()
  const pickup = t("agents.pickup", { date: day(9, 7) })
  return (
    <Agents
      title={t("agents.suppliers.title")}
      text={t("agents.suppliers.text")}
      talk={{
        ask: t("agents.suppliers.ask", { buyer: people.seller }),
        steps: [
          t("agents.suppliers.steps.checked"),
          t("agents.suppliers.steps.matched", { units: units(1200), cartons: cartons(75) }),
          t("agents.suppliers.steps.shared", { number: orderNumberInText })
        ],
        partners: [
          {
            role: t("agents.roles.buyer"),
            name: people.seller,
            says: t("agents.suppliers.buyer", { number: orderNumberInText, count: 1200 })
          },
          {
            role: t("agents.roles.forwarder"),
            name: people.forwarder,
            says: t("agents.forwarder", { date: day(9, 7, "long") })
          }
        ],
        messages: [
          {
            party: "first",
            sends: true,
            text: orderNumber,
            says: true,
            status: { text: t("agents.status.ordered"), settled: false }
          },
          { party: "yours", sends: false, text: units(1200) },
          { party: "yours", sends: true, text: t("agents.checkStock") },
          { party: "yours", sends: false, text: units(3600), step: 0 },
          {
            party: "yours",
            sends: true,
            text: cartons(75),
            step: 1,
            status: { text: t("agents.status.packed"), settled: true }
          },
          { party: "yours", sends: true, text: t("papers.packingList"), step: 2 },
          { party: "second", sends: false, text: t("papers.packingList") },
          { party: "second", sends: true, text: pickup, says: true, status: { text: pickup, settled: true } },
          { party: "first", sends: false, text: pickup }
        ]
      }}
      cli={{
        title: t("connect.suppliers.title"),
        text: t("connect.suppliers.text"),
        commands: ["copacker inventory list --json", "copacker shipment list --json"]
      }}
    />
  )
}

function SuppliersFaq() {
  const t = useTranslations("marketing")
  return (
    <Faq
      page="suppliers"
      title={t("faq.suppliers.title")}
      questions={(["orders", "prices", "labels", "forwarders", "cost"] as const).map((key) => ({
        question: t(`faq.suppliers.questions.${key}.question`),
        answer: t(`faq.suppliers.questions.${key}.answer`)
      }))}
    />
  )
}

export function Suppliers() {
  return (
    <Site page="suppliers">
      <main id="main-content">
        <SuppliersHero />
        <Below tall={[1350, 1370]}>
          <SuppliersTour />
        </Below>
        <Below tall={[1160, 660]}>
          <Catalogs />
        </Below>
        <Below tall={[700, 480]}>
          <Pricing />
        </Below>
        <Suspense>
          <Journey audience="suppliers" />
        </Suspense>
        <Below tall={[1550, 890]}>
          <PaperworkAndFreight />
        </Below>
        <Below tall={[2150, 1290]}>
          <SuppliersAgents />
        </Below>
        <Below tall={[780, 640]}>
          <SuppliersFaq />
        </Below>
        <Below tall={[1090, 810]}>
          <Waitlist suggested="supplier" />
        </Below>
      </main>
    </Site>
  )
}
