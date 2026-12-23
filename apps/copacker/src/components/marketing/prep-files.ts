import { useTranslations } from "use-intl"
import type { TickedRow } from "./parts"

// The files Copacker prepares for PO-1048, with how many of each: 1,200 bottles in 75 cartons on 3 pallets.
export function usePrepFiles(): TickedRow[] {
  const t = useTranslations("marketing")
  const units = t("demo.units", { count: 1200 })
  const cartons = t("demo.cartons", { count: 75 })
  return [
    { label: t("papers.packingInstructions"), note: t("demo.attached") },
    { label: t("papers.packingList"), note: cartons },
    { label: t("papers.fnskuLabels"), note: units },
    { label: t("papers.suffocationLabels"), note: units },
    { label: t("papers.chokingLabels"), note: units },
    { label: t("papers.cartonLabels"), note: cartons },
    { label: t("papers.palletLabels"), note: t("demo.perPallet", { count: 4 }) }
  ]
}
