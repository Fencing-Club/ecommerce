import type { GiftProduct } from "../../../shared/rewardsCatalog"
import { isMoneyCurrency } from "../money"
import type { Format } from "./format"
import { tierName } from "./GiftsSection"
import { giftName, sortTiers, type TierField } from "./rewardsForm"

/** The ID of a currency's amount field for a tier, which a check's problem links to. */
export const currencyFieldId = (currency: string, tierId: string) => `currency-${currency}-${tierId}`

/** Keep the editor bounded even at the tenth tier across hundreds of markets. */
export function OtherCurrenciesSection({
  products,
  tiers,
  currencies,
  storeCurrency,
  errors,
  onChange,
  format,
  selected,
  select
}: {
  products: ReadonlyMap<string, GiftProduct>
  tiers: readonly TierField[]
  currencies: readonly string[]
  storeCurrency: string
  errors: Record<string, string | undefined>
  onChange: (tier: TierField) => void
  format: Format
  selected: string
  select: (code: string) => void
}) {
  const { t } = format
  const shown = currencies.filter(isMoneyCurrency)
  const custom = shown.filter((code) => tiers.some((tier) => tier.amounts[code]?.trim()))
  const currency = shown.find((code) => code === selected) ?? custom[0] ?? shown[0]
  return (
    <div className="rw-layout">
      <section className="rw-panel">
        <h2>{t("rewards.home.amounts")}</h2>
        <p>{t("rewards.currencies.help", { currency: storeCurrency })}</p>
        <s-select
          id="rewards-currency"
          label={t("rewards.currencies.currency")}
          value={currency}
          onChange={(e) => select(e.currentTarget.value)}
        >
          {shown.map((code) => (
            <s-option key={code} value={code}>
              {t("rewards.currencies.block", { currency: code, name: format.currencyName(code) })}
            </s-option>
          ))}
        </s-select>
        {currency &&
          sortTiers(tiers).map((tier) => (
            <div key={currency + tier.id} className="rw-currency">
              <div>
                <strong>{tierName(tier, format)}</strong>
                <span className="rw-sub">{format.list(tier.gifts.map((gift) => giftName(gift, products)))}</span>
              </div>
              <s-money-field
                id={currencyFieldId(currency, tier.id)}
                label={t("rewards.currencies.amountLabel", { currency, tier: tierName(tier, format) })}
                labelAccessibilityVisibility="exclusive"
                currencyCode={currency}
                min={0}
                value={tier.amounts[currency] ?? ""}
                error={errors[`currency.${currency}.${tier.id}`]}
                onInput={(e) => onChange({ ...tier, amounts: { ...tier.amounts, [currency]: e.currentTarget.value } })}
              />
            </div>
          ))}
      </section>
      <section className="rw-panel">
        <h2>{t("rewards.home.overrides")}</h2>
        {custom.length > 0 && (
          <s-stack direction="inline" gap="small">
            {custom.map((code) => (
              <s-button key={code} onClick={() => select(code)}>
                {code}
              </s-button>
            ))}
          </s-stack>
        )}
        <p className="rw-sub">
          {custom.length
            ? t("rewards.home.conversion", { currency: storeCurrency })
            : t("rewards.home.convert", { count: shown.length })}
        </p>
      </section>
    </div>
  )
}
