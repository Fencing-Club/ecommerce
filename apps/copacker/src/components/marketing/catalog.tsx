import { useTranslations } from "use-intl"
import { cn } from "@/lib/utils"
import { people, productName, useDemo } from "./demo"
import { Chip, ProductLine } from "./parts"
import { card, cta, heading } from "./site-styles"

// What a buyer sees when they open a supplier's catalog: their own price, what's in stock, and an order to place.
export function CatalogPortal() {
  const t = useTranslations("marketing.catalog")
  const demo = useTranslations("marketing.demo")
  const { money, number, percent } = useDemo()
  return (
    <div>
      <p className="flex items-baseline justify-between gap-3 px-1 pb-4 text-(--soft) max-[861px]:flex-wrap max-[861px]:gap-y-0 max-[861px]:text-[15px] max-[861px]:whitespace-nowrap max-[351px]:text-[13px]">
        <span className="text-[20px] font-medium tracking-[-0.03em] text-(--ink) max-[861px]:text-[17px] max-[861px]:tracking-[-0.02em] max-[351px]:text-[15px]">
          {people.supplier}
        </span>
        <span>{t("wholesale")}</span>
      </p>
      <div className="grid grid-cols-2 overflow-hidden rounded-2xl bg-white max-[861px]:grid-cols-[minmax(0,1fr)]">
        <img
          src="/marketing/ridge-lg.webp"
          width={740}
          height={918}
          alt={t("photo", { product: productName })}
          loading="lazy"
          className="size-full object-cover max-[861px]:h-[280px]"
        />
        <div className="flex flex-col p-[clamp(20px,2vw,28px)] text-(--soft)">
          <p>{t("priceFor", { buyer: people.seller })}</p>
          <h3 className={cn(heading, "mt-1.5 mb-1 text-[28px] leading-[1.15] tracking-[-0.035em] text-(--ink)")}>
            {productName}
          </h3>
          <p>{demo("variant")}</p>
          <p className="mt-4 mb-1 flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <span className="text-[30px] leading-[1.1] font-medium tracking-[-0.04em] text-(--ink)">
              {money(7.2, 2)}
            </span>
            <s>{money(8, 2)}</s>
            <Chip>{t("off", { share: percent(10) })}</Chip>
          </p>
          <p>{t("available", { count: 3600 })}</p>
          <dl className="mt-auto grid gap-1.5 pt-6">
            {[
              [t("quantity"), number(1200)],
              [t("subtotal"), money(8640, 2)]
            ].map(([name, value]) => (
              <div key={name} className="flex items-center justify-between">
                <dt>{name}</dt>
                <dd className="text-[20px] font-medium text-(--ink) tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
          <span aria-hidden className={cn(cta, "mt-[18px] cursor-default hover:bg-(--ink)")}>
            {t("place")}
          </span>
        </div>
      </div>
    </div>
  )
}

// The prices behind that catalog: one for each buyer, and less for larger orders.
export function CatalogPrices() {
  const t = useTranslations("marketing.catalog")
  const { money, percent, units } = useDemo()
  const buyers = [
    { name: people.seller, rule: t("discount", { share: percent(10) }), price: 7.2 },
    { name: "Summit Outfitters", rule: t("setPrice"), price: 6.9 },
    { name: t("otherBuyers"), rule: t("catalogPrice"), price: 8 }
  ]
  const breaks = [
    { from: 1200, price: 8 },
    { from: 2400, price: 7.6 },
    { from: 4800, price: 7.2 }
  ]
  return (
    <div className={cn(card, "p-0 max-[861px]:p-0")}>
      <ProductLine detail={t("catalogPriceIs", { price: money(8, 2) })} />
      <table className="mt-5 w-full text-start tabular-nums">
        <caption className="pb-3 text-start font-medium">{t("byBuyer")}</caption>
        <tbody>
          {buyers.map(({ name, rule, price }) => (
            <tr key={name} className="first:bg-(--steel)">
              <th scope="row" className="rounded-s-[10px] px-3 py-2.5 text-start font-medium max-[861px]:px-[7px]">
                {name}
              </th>
              <td className="px-3 py-2.5 text-(--soft) max-[861px]:px-[7px] max-[861px]:text-[15px]">{rule}</td>
              <td className="rounded-e-[10px] px-3 py-2.5 text-end font-medium max-[861px]:px-[7px]">
                {money(price, 2)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3 className="mt-[22px] text-base leading-tight font-medium tracking-[-0.01em]">{t("breaks")}</h3>
      <ul className="mt-3 grid grid-cols-3 gap-2">
        {breaks.map(({ from, price }) => (
          <li key={from} className="rounded-xl bg-(--steel) px-3.5 py-3 max-[861px]:p-2.5">
            <span className="block text-[15px] text-(--soft) max-[861px]:text-[14px]">{units(from)}</span>
            <span className="text-[18px] font-medium tracking-[-0.02em]">{money(price, 2)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
