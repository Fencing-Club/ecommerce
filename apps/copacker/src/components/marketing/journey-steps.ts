import { useTranslations } from "use-intl"
import { orderNumber, people, productName, useDemo } from "./demo"
import type { TickedRow } from "./parts"
import { usePrepFiles } from "./prep-files"

// The six steps of PO-1048's trip, with what's on the order at each. A supplier's last step is the delivery itself,
// where a seller's is the stock it adds.
export function useJourneySteps(audience: "sellers" | "suppliers") {
  const t = useTranslations("marketing.journey")
  const papers = useTranslations("marketing.papers")
  const demo = useTranslations("marketing.demo")
  const stock = useTranslations("marketing.stock")
  const { day, money, number, units, cartons } = useDemo()
  const files = usePrepFiles()
  const attached = demo("attached")
  const packingList = { label: papers("packingList"), note: cartons(75) }
  const invoice = { label: papers("commercialInvoice"), note: attached }
  const bill = papers("billOfLading")
  const received: Record<typeof audience, TickedRow[]> = {
    sellers: [
      { label: "Amazon FBA", note: stock("added", { count: 1200 }) },
      { label: t("rows.warehouses"), note: units(400) },
      { label: t("rows.total"), note: units(1600) }
    ],
    suppliers: [
      { label: t("rows.deliveredTo"), note: "Amazon FBA" },
      { label: t("rows.cartons"), note: t("rows.received", { count: 75, total: 75 }) },
      { label: t("rows.units"), note: number(1200) }
    ]
  }
  const steps = [
    {
      key: "order",
      date: day(9, 2),
      rows: [
        { label: t("rows.buyer"), note: people.seller },
        { label: t("rows.product"), note: productName },
        { label: demo("unitsAt", { units: units(1200), price: money(7.2, 2) }), note: money(8640) }
      ]
    },
    { key: "pack", date: day(9, 6), rows: files },
    {
      key: "pickup",
      date: day(9, 7),
      rows: [
        packingList,
        { label: papers("packingInstructions"), note: attached },
        invoice,
        { label: papers("orderPickupForm"), note: demo("fromAgl") }
      ]
    },
    {
      key: "ship",
      date: day(9, 9),
      rows: [
        { label: papers("packingList"), note: day(9, 6) },
        { label: papers("commercialInvoice"), note: day(9, 7) },
        { label: bill, note: day(9, 9) }
      ]
    },
    {
      key: "customs",
      date: day(9, 29),
      rows: [{ label: t("rows.port"), note: "Long Beach" }, invoice, { label: bill, note: demo("fromCarrier") }]
    },
    { key: "delivery", date: day(10, 2), rows: received[audience] }
  ] as const satisfies { key: string; date: string; rows: TickedRow[] }[]
  return steps.map(({ key, ...step }) => ({
    ...step,
    key,
    name: t(`steps.${key}.name`),
    status: t(`steps.${key}.status`),
    // What the tag that follows the order says.
    tag: t("tag", { number: orderNumber, status: t(`steps.${key}.tag`) }),
    title: t(`${audience}.steps.${key}.title`),
    text: t(`${audience}.steps.${key}.text`)
  }))
}
