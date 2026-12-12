import type { Pack } from "./offer"
import { packPrices } from "./preview"

export type Translate = (key: string, options?: Record<string, string | number>) => string
export type Money = { amount: number; currencyCode: string }

type PackPriceTableProps = {
  /** Reads the `prices` keys each extension's locale file carries. */
  t: Translate
  money: (money: Money) => string
  packs: readonly Pack[]
  unitPrice: Money
  /** The quantity of the pack product pages preselect, if any. */
  defaultQuantity: number | null | undefined
}

/** What each pack costs for one product, with its badge, as product pages show it. */
export function PackPriceTable({ t, money, packs, unitPrice, defaultQuantity }: PackPriceTableProps) {
  const { currencyCode } = unitPrice
  return (
    <s-table>
      <s-table-header-row>
        <s-table-header listSlot="primary">{t("prices.pack")}</s-table-header>
        <s-table-header listSlot="labeled" format="currency">
          {t("prices.each")}
        </s-table-header>
        <s-table-header listSlot="labeled" format="currency">
          {t("prices.total")}
        </s-table-header>
        <s-table-header listSlot="labeled" format="currency">
          {t("prices.saving")}
        </s-table-header>
      </s-table-header-row>
      <s-table-body>
        {packPrices(packs, unitPrice.amount).map(({ pack, each, total, saving }) => (
          <s-table-row key={pack.quantity}>
            <s-table-cell>
              <s-stack direction="inline" gap="small-200" alignItems="center">
                <s-text>{t("prices.packName", { quantity: pack.quantity })}</s-text>
                {pack.label ? <s-badge>{pack.label}</s-badge> : null}
                {pack.quantity === defaultQuantity ? <s-badge tone="info">{t("prices.preselected")}</s-badge> : null}
              </s-stack>
            </s-table-cell>
            <s-table-cell>{money({ amount: each, currencyCode })}</s-table-cell>
            <s-table-cell>{money({ amount: total, currencyCode })}</s-table-cell>
            <s-table-cell>
              {t("prices.savingValue", { amount: money({ amount: saving, currencyCode }), percent: pack.percent })}
            </s-table-cell>
          </s-table-row>
        ))}
      </s-table-body>
    </s-table>
  )
}
