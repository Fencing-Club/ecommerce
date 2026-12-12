import { isAmountPack, type Pack } from "./offer"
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
  /** The quantity of the pack product pages mark Most popular, if any. */
  popularQuantity: number | null | undefined
}

/** What each pack costs for one product, marked as product pages show it. */
export function PackPriceTable({ t, money, packs, unitPrice, defaultQuantity, popularQuantity }: PackPriceTableProps) {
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
        {/* The regular price, in grey, gives each pack's prices something to compare with. */}
        <s-table-row>
          <s-table-cell>
            <s-text color="subdued">{t("prices.packName", { quantity: 1 })}</s-text>
          </s-table-cell>
          <s-table-cell>
            <s-text color="subdued">{money(unitPrice)}</s-text>
          </s-table-cell>
          <s-table-cell>
            <s-text color="subdued">{money(unitPrice)}</s-text>
          </s-table-cell>
          <s-table-cell>
            <s-text color="subdued">{t("prices.noSaving")}</s-text>
          </s-table-cell>
        </s-table-row>
        {packPrices(packs, unitPrice.amount).map(({ pack, each, total, saving }) => {
          // Savings show in a green badge; a pack that makes the item free, which is rarely meant, in a red one.
          const free = each <= 0
          return (
            <s-table-row key={pack.quantity}>
              <s-table-cell>
                <s-stack direction="inline" gap="small-200" alignItems="center">
                  <s-text>{t("prices.packName", { quantity: pack.quantity })}</s-text>
                  {pack.quantity === popularQuantity ? <s-badge>{t("prices.popular")}</s-badge> : null}
                  {pack.quantity === defaultQuantity ? <s-badge tone="info">{t("prices.preselected")}</s-badge> : null}
                </s-stack>
              </s-table-cell>
              <s-table-cell>{money({ amount: each, currencyCode })}</s-table-cell>
              <s-table-cell>{money({ amount: total, currencyCode })}</s-table-cell>
              <s-table-cell>
                <s-badge tone={free ? "critical" : "success"}>
                  {isAmountPack(pack)
                    ? t("prices.savingEach", {
                        amount: money({ amount: saving, currencyCode }),
                        each: money({ amount: saving / pack.quantity, currencyCode })
                      })
                    : t("prices.savingPercent", {
                        amount: money({ amount: saving, currencyCode }),
                        percent: pack.percent
                      })}
                </s-badge>
              </s-table-cell>
            </s-table-row>
          )
        })}
      </s-table-body>
    </s-table>
  )
}
