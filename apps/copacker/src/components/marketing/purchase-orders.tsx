import { useTranslations } from "use-intl"
import { cn } from "@/lib/utils"
import { orderNumberInText, useDemo } from "./demo"
import { Chip, Say, Ticks } from "./parts"
import { block, card, focusLine, subTitle, tray } from "./site-styles"

// The packing list's first cartons: two are ready, one is over Amazon's 50 lb limit (22.68 kg) and one is short.
const cartons = [
  { id: "C1", kilograms: 7.4, units: 16, check: "ready" },
  { id: "C2", kilograms: 24.2, units: 16, check: "over" },
  { id: "C3", kilograms: 7.4, units: 14, check: "short" },
  { id: "C4", kilograms: 7.4, units: 16, check: "ready" }
] as const
const size = "60 × 40 × 40"
const limit = 22.68

const cell =
  "px-3 py-2.5 text-start first:rounded-s-[10px] last:rounded-e-[10px] last:text-end max-[861px]:px-[7px] max-[861px]:text-[15px] max-[861px]:whitespace-nowrap max-[381px]:px-1 max-[381px]:text-sm max-[351px]:text-[13px]"
const columnTitle = cn(cell, "text-[14.5px] max-[861px]:text-[14.5px]")

// The check that runs as a supplier fills in the packing list.
export function PackingCheck({ className }: { className?: string }) {
  const t = useTranslations("marketing.packing")
  const { number } = useDemo()
  // The number and its unit stay on one line.
  const kilograms = (value: number) => t("kilograms", { value }).replace(" ", "\u00A0")
  const found = (check: (typeof cartons)[number]["check"], units: number) => {
    if (check === "over") {
      return t("over", { limit: kilograms(limit) })
    }
    return check === "short" ? t("short", { count: 16 - units }) : t("ready")
  }
  return (
    <div className={cn(card, className)}>
      <table className="w-full tabular-nums">
        <caption className="pb-3 text-start font-medium">{t("caption", { number: orderNumberInText })}</caption>
        <thead>
          <tr className="text-(--soft) *:py-1 *:font-normal">
            <th scope="col" className={columnTitle}>
              {t("carton")}
            </th>
            <th scope="col" className={cn(columnTitle, "max-[861px]:hidden")}>
              {t("size")}
            </th>
            <th scope="col" className={columnTitle}>
              {t("weight")}
            </th>
            <th scope="col" className={cn(columnTitle, "max-[351px]:hidden")}>
              {t("units")}
            </th>
            <th scope="col" className={columnTitle}>
              {t("check")}
            </th>
          </tr>
        </thead>
        <tbody>
          {cartons.map(({ id, kilograms: weight, units, check }) => (
            <tr key={id} className={check === "ready" ? undefined : "bg-[#fdf1ec]"}>
              <th scope="row" className={cn(cell, "font-medium")}>
                {id}
              </th>
              <td className={cn(cell, "max-[861px]:hidden")}>{size}</td>
              <td className={cell}>{kilograms(weight)}</td>
              <td className={cn(cell, "max-[351px]:hidden")}>{units}</td>
              <td className={cell}>
                <Chip
                  tone={check === "ready" ? "good" : "new"}
                  className={cn(
                    "max-[861px]:px-2 max-[861px]:whitespace-normal max-[351px]:px-1.5",
                    check !== "ready" && "bg-transparent text-balance max-[861px]:ps-0"
                  )}
                >
                  {found(check, units)}
                </Chip>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="flex flex-wrap justify-between gap-x-4 gap-y-0.5 px-3 pt-4">
        <span className="font-medium">{t("toFix", { count: 2 })}</span>
        <span className="text-(--soft)">{t("packed", { packed: number(1198), total: number(1200) })}</span>
      </p>
    </div>
  )
}

// Every file in the packet a supplier downloads.
const packet = [
  { paper: "packingInstructions" },
  { paper: "packingList" },
  { paper: "cartonLabelReference" },
  { paper: "fnskuLabels" },
  { paper: "suffocationLabels", when: "polybags" },
  { paper: "chokingLabels", when: "smallParts" },
  { paper: "cartonLabels" },
  { paper: "palletLabels", when: "palletized" },
  { paper: "carrierLabels", when: "required" }
] as const

// Amazon's programs, by the names people hear and what each stands for.
const programs = [
  { code: "FBA", name: "Fulfillment by Amazon", href: "https://sell.amazon.com/fulfillment-by-amazon" },
  { code: "AWD", name: "Amazon Warehousing and Distribution", href: "https://sell.amazon.com/programs/warehousing" },
  { code: "AGL", name: "Amazon Global Logistics", href: "https://sell.amazon.com/programs/amazon-global-logistics" },
  {
    code: "GWD",
    name: "Global Warehousing and Distribution",
    href: "https://globalselling.amazon.com/en/logistics/gwd"
  }
] as const

export function PurchaseOrders() {
  const t = useTranslations("marketing")
  return (
    <section id="purchase-orders" aria-labelledby="purchase-orders-title" className={block}>
      <Say
        id="purchase-orders"
        topic={t("topics.purchaseOrders")}
        title={t("purchaseOrders.title")}
        text={[t("purchaseOrders.text")]}
        className="mb-[clamp(28px,3vw,44px)]"
      />
      <div className="grid grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] gap-4 max-[1081px]:grid-cols-[minmax(0,1fr)]">
        <article id="packing-checks" className={cn(tray, "flex scroll-mt-18 flex-col max-[861px]:scroll-mt-16")}>
          <h3 className={cn(subTitle, "max-[861px]:px-1")}>{t("purchaseOrders.checksTitle")}</h3>
          <p className="mt-2 max-w-[38em] text-pretty text-(--soft) max-[861px]:px-1">
            {t("purchaseOrders.checksText")}
          </p>
          <PackingCheck className="mt-[26px] flex-1" />
        </article>
        <article className={cn(tray, "flex flex-col")}>
          <h3 className={cn(subTitle, "max-[861px]:px-1")}>{t("purchaseOrders.packetTitle")}</h3>
          <p className="mt-2 max-w-[38em] text-pretty text-(--soft) max-[861px]:px-1">
            {t("purchaseOrders.packetText")}
          </p>
          <div className={cn(card, "mt-[26px] flex-1")}>
            <Ticks
              rows={packet.map((file) => ({
                label: t(`papers.${file.paper}`),
                note: "when" in file ? t(`purchaseOrders.when.${file.when}`) : undefined
              }))}
              className="h-full content-between"
              rowClassName="max-[1421px]:grid max-[1421px]:grid-cols-[auto_minmax(0,1fr)] max-[1421px]:gap-y-0"
              noteClassName="max-[1421px]:col-start-2 max-[1421px]:ms-0 max-[1421px]:text-start max-[1421px]:whitespace-normal"
            />
          </div>
        </article>
      </div>
      <div className="mt-12">
        <h3 className={subTitle}>{t("programs.title")}</h3>
        <dl className="mt-[22px] grid grid-cols-4 gap-x-8 gap-y-6 max-[1081px]:grid-cols-2 max-[861px]:grid-cols-[minmax(0,1fr)] max-[861px]:gap-5">
          {programs.map(({ code, name, href }) => (
            <div key={code} className="flex flex-col">
              <dt className="text-[28px] leading-[1.1] font-medium tracking-[-0.04em]">
                {code}
                <span lang="en" className="mt-2 block text-[17px] leading-[1.35] tracking-[-0.012em]">
                  {name}
                </span>
              </dt>
              <dd className="mt-1 flex max-w-[24em] flex-1 flex-col gap-2.5 text-pretty text-(--soft)">
                {t(`programs.${code}`)}
                <a
                  href={href}
                  target="_blank"
                  rel="noreferrer"
                  className={cn(
                    "mt-auto w-max rounded-lg font-medium text-(--ink) underline underline-offset-[0.18em]",
                    focusLine
                  )}
                >
                  {t("programs.learnMore", { code })}
                </a>
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  )
}
