import type { JSX } from "preact"
import { useMediaQuery } from "../useMediaQuery"
import type { Format } from "./format"
import { tierName } from "./GiftsSection"
import { SectionHeader } from "./parts"
import { sortTiers, type TierField } from "./rewardsForm"

/** Wide enough for a column per tier beside the currency's name. */
const wideTable = "(min-width: 490px)"

/** The currency codes a money field takes. */
type MoneyCurrency = Exclude<NonNullable<JSX.IntrinsicElements["s-money-field"]["currencyCode"]>, "auto">

const knownCurrencies = new Set<string>(Intl.supportedValuesOf("currency"))

/** Whether a currency code is one a money field can show. Shopify's currencies all are. */
const isMoneyCurrency = (currency: string): currency is MoneyCurrency => knownCurrencies.has(currency)

/** The ID of a currency's amount field for a tier, which a check's problem links to. */
export const currencyFieldId = (currency: string, tierId: string) => `currency-${currency}-${tierId}`

/**
 * Other currencies: a tier's own amount in each other currency the store sells in, so a cart in that currency compares
 * its subtotal with a round number of its own. A blank amount converts from the store's currency. On a phone, each
 * currency is a block with its tiers' fields side by side.
 */
export function OtherCurrenciesSection({
  tiers,
  currencies,
  storeCurrency,
  errors,
  onChange,
  format
}: {
  tiers: readonly TierField[]
  /** The other currencies the store sells in. */
  currencies: readonly string[]
  storeCurrency: string
  errors: Record<string, string | undefined>
  onChange: (tier: TierField) => void
  format: Format
}) {
  const { t } = format
  const wide = useMediaQuery(wideTable)
  const sorted = sortTiers(tiers)
  const shown = currencies.filter(isMoneyCurrency)
  const field = (currency: MoneyCurrency, tier: TierField, label: string, labelHidden: boolean) => (
    <s-money-field
      key={tier.id}
      id={currencyFieldId(currency, tier.id)}
      label={label}
      labelAccessibilityVisibility={labelHidden ? "exclusive" : "visible"}
      currencyCode={currency}
      min={0}
      value={tier.amounts[currency] ?? ""}
      error={errors[`currency.${currency}.${tier.id}`]}
      onInput={(event) => onChange({ ...tier, amounts: { ...tier.amounts, [currency]: event.currentTarget.value } })}
    />
  )
  return (
    <s-section>
      <s-stack gap="base">
        <SectionHeader heading={t("rewards.currencies.heading")} schedule={null} format={format} />
        {wide ? (
          <s-table>
            <s-table-header-row>
              <s-table-header listSlot="primary">{t("rewards.currencies.currency")}</s-table-header>
              {sorted.map((tier) => (
                <s-table-header key={tier.id}>{tierName(tier, format)}</s-table-header>
              ))}
            </s-table-header-row>
            <s-table-body>
              {shown.map((currency) => (
                <s-table-row key={currency}>
                  <s-table-cell>
                    <s-stack gap="small-100">
                      <s-text type="strong">{format.currencyName(currency)}</s-text>
                      <s-text color="subdued">{currency}</s-text>
                    </s-stack>
                  </s-table-cell>
                  {sorted.map((tier) => (
                    <s-table-cell key={tier.id}>
                      {field(
                        currency,
                        tier,
                        t("rewards.currencies.amountLabel", { currency, tier: tierName(tier, format) }),
                        true
                      )}
                    </s-table-cell>
                  ))}
                </s-table-row>
              ))}
            </s-table-body>
          </s-table>
        ) : (
          shown.map((currency) => (
            <s-stack key={currency} gap="small-200">
              <s-heading>{t("rewards.currencies.block", { name: format.currencyName(currency), currency })}</s-heading>
              <s-grid gridTemplateColumns={`repeat(${Math.min(sorted.length, 2)}, 1fr)`} gap="small-200">
                {sorted.map((tier) => field(currency, tier, tierName(tier, format), false))}
              </s-grid>
            </s-stack>
          ))
        )}
        <s-text color="subdued">{t("rewards.currencies.help", { currency: storeCurrency })}</s-text>
      </s-stack>
    </s-section>
  )
}
