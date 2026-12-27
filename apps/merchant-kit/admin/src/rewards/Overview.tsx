import { useState } from "preact/hooks"
import { savedRewardsOn, type RewardsState } from "../../../shared/rewardsAdmin"
import { type GiftProduct } from "../../../shared/rewardsCatalog"
import type { Format } from "./format"
import { GiftThumbnail, ScheduleBadge } from "./parts"
import {
  giftState,
  offeredList,
  parseAmount,
  rewardDates,
  type RewardsForm,
  scheduleState,
  sortTiers
} from "./rewardsForm"
import { zonesByMinimum } from "./Summary"

export type View = "overview" | "gifts" | "shipping" | "currencies" | "results"

import type { Placement } from "./themeRewards"
type Props = {
  form: RewardsForm
  state: RewardsState
  products: ReadonlyMap<string, GiftProduct>
  format: Format
  theme: Placement | null | undefined
  dirty: boolean
  open(view: View, focus?: string): void
}

export function remaining(minimum: number, value: string) {
  const amount = parseAmount(value)
  return amount === null || amount < 0 ? null : Math.max(0, Math.round(minimum * 100) - Math.round(amount * 100)) / 100
}

export function Overview({ form, products, state, format, theme, dirty, open }: Props) {
  const { t, money } = format
  const { gifts, freeShipping } = form
  const { checkout, shop, settings } = state
  const [before, setBefore] = useState("")
  const [after, setAfter] = useState("")
  const giftSchedule = scheduleState(rewardDates(gifts.dates, shop.timeZone))
  const minimum = parseAmount(freeShipping.minimum)
  const rows = [
    ...sortTiers(gifts.on ? gifts.tiers : []).map((tier) => {
      const offered = offeredList(tier, products, gifts.stock)
      const gift = tier.gifts.find((item) => !giftState(item, products, gifts.stock))
      const image = gift?.type === "product" ? products.get(gift.variantId)?.image : gift?.image
      let title = t("rewards.home.noGift")
      if (offered) {
        title =
          offered.kind === "names" ? format.or(offered.names) : t("rewards.home.choices", { count: offered.count })
      }
      return {
        id: tier.id,
        title,
        amount: parseAmount(tier.minimum),
        detail: t("rewards.home.before"),
        available: Boolean(offered),
        schedule: giftSchedule ?? scheduleState(rewardDates(tier.dates, shop.timeZone)),
        image,
        shipping: false,
        edit: () => open("gifts", `tier-${tier.id}-minimum`)
      }
    }),
    ...(!freeShipping.on || !minimum
      ? []
      : zonesByMinimum(freeShipping, minimum, state.zones, settings.freeShipping.rateIds).map(([amount, zones]) => ({
          id: "shipping-" + amount,
          title: t("rewards.freeShipping.heading"),
          amount,
          detail: t("rewards.home.zone", { zones: format.and(zones) }),
          available: true,
          schedule: scheduleState(rewardDates(freeShipping.dates, shop.timeZone)),
          image: null,
          shipping: true,
          edit: () => open("shipping", "free-shipping-minimum")
        })))
  ].sort((a, b) => (a.amount ?? Infinity) - (b.amount ?? Infinity))
  const themeLabel = (found?: boolean | null) => {
    if (theme === undefined) {
      return t("rewards.home.checking")
    }
    if (theme === null || found === null) {
      return t("rewards.home.unknown")
    }
    return t(found ? "rewards.home.detected" : "rewards.home.missing")
  }
  const check = (label: string, status: string, ok: boolean | null) => {
    const icon = ok ? "check-circle" : "alert-triangle"
    const tone = ok ? "success" : "warning"
    return (
      <div className="rw-row">
        <s-icon type={ok === null ? "clock" : icon} tone={ok === null ? "neutral" : tone} />
        <span className="rw-grow">{label}</span>
        <span className="rw-sub">{status}</span>
      </div>
    )
  }
  const active = savedRewardsOn(state)
  const overrides = shop.otherCurrencies.filter((currency) =>
    gifts.tiers.some((tier) => tier.amounts[currency]?.trim())
  )
  return (
    <div className="rw-layout">
      <div className="rw-column">
        <section className="rw-panel">
          <div className="rw-row">
            <h2 className="rw-grow">{t("rewards.home.byAmount")}</h2>
            <span className="rw-sub">{shop.currency}</span>
          </div>
          {rows.length === 0 && (
            <div className="rw-column">
              <strong>{t(gifts.tiers.length ? "rewards.home.noneOn" : "rewards.home.start")}</strong>
              <p>{t("rewards.home.startHint")}</p>
              <s-stack direction="inline" gap="small">
                <s-button variant="primary" onClick={() => open("gifts", "gifts-on")}>
                  {t("rewards.home.setupGifts")}
                </s-button>
                <s-button onClick={() => open("shipping", "free-shipping-on")}>
                  {t("rewards.home.setupShipping")}
                </s-button>
              </s-stack>
            </div>
          )}
          {rows.map((row) => (
            <button key={row.id} className="rw-linkrow rw-row" type="button" onClick={row.edit}>
              {row.shipping ? (
                <span className="rw-thumb">
                  <s-icon type="delivery" />
                </span>
              ) : (
                <GiftThumbnail src={row.image ?? null} />
              )}
              <span className="rw-grow">
                <strong>{row.title}</strong>
                <span className="rw-sub">{row.detail}</span>
                <ScheduleBadge schedule={row.schedule} format={format} />
              </span>
              <strong>{row.amount ? money(row.amount) : t("rewards.gifts.newTier")}</strong>
              <s-icon type="chevron-right" />
            </button>
          ))}
          {rows.length > 0 && gifts.on && <p className="rw-sub">{t("rewards.home.each")}</p>}
        </section>
        {rows.length > 0 && (
          <section className="rw-panel">
            <h2>{t("rewards.home.test")}</h2>
            <p>{t(dirty ? "rewards.home.testDraft" : "rewards.home.testSaved", { currency: shop.currency })}</p>
            <div className="rw-inputs">
              {gifts.on && (
                <s-money-field
                  currencyCode={format.currency}
                  label={t("rewards.home.subtotal")}
                  min={0}
                  value={before}
                  onInput={(e) => setBefore(e.currentTarget.value)}
                />
              )}
              {freeShipping.on && (
                <s-money-field
                  currencyCode={format.currency}
                  label={t("rewards.home.total")}
                  min={0}
                  value={after}
                  onInput={(e) => setAfter(e.currentTarget.value)}
                />
              )}
            </div>
            <div aria-live="polite" className="rw-column">
              {rows.map((row) => {
                const gap = row.amount && remaining(row.amount, row.shipping ? after : before)
                if (gap === null || !row.amount || !row.available || row.schedule) {
                  return null
                }
                return (
                  <div key={row.id} className="rw-row">
                    <s-icon type={gap === 0 ? "check-circle" : "circle"} tone={gap === 0 ? "success" : "neutral"} />
                    <span className="rw-grow">
                      {row.title}
                      {row.shipping ? " (" + money(row.amount) + ")" : ""}
                    </span>
                    <strong>
                      {gap === 0 ? t("rewards.home.reached") : t("rewards.home.more", { amount: money(gap) })}
                    </strong>
                  </div>
                )
              })}
            </div>
            <p className="rw-sub">{t("rewards.home.testHint")}</p>
          </section>
        )}
      </div>
      <div className="rw-column">
        <section className="rw-panel">
          <h2>{t("rewards.home.checks")}</h2>
          {active ? (
            <>
              {check(t("rewards.home.cartBar"), themeLabel(theme?.bar), theme?.bar ?? null)}
              {state.settings.gifts.on &&
                check(t("rewards.home.cartChoice"), themeLabel(theme?.choice), theme?.choice ?? null)}
              {check(t("rewards.home.drawerBar"), themeLabel(theme?.drawerBar), theme?.drawerBar || null)}
              {state.settings.gifts.on &&
                check(t("rewards.home.drawerChoice"), themeLabel(theme?.drawer), theme?.drawer || null)}
              {settings.gifts.on && (
                <>
                  {check(
                    t("rewards.home.rule"),
                    t(checkout.validation?.enabled ? "rewards.home.on" : "rewards.home.off"),
                    Boolean(checkout.validation?.enabled)
                  )}
                  {check(
                    t("rewards.home.discount"),
                    t("rewards.home." + (checkout.discount?.status ?? "missing")),
                    checkout.discount?.status === "SCHEDULED" ? null : checkout.discount?.status === "ACTIVE"
                  )}
                </>
              )}
              <s-divider />
              <p className="rw-sub">{t("rewards.home.themeHint")}</p>
            </>
          ) : (
            <p>{t("rewards.home.firstCheck")}</p>
          )}
        </section>
        {shop.otherCurrencies.length > 0 && gifts.tiers.length > 0 && gifts.on && (
          <section className="rw-panel">
            <div className="rw-row">
              <h2 className="rw-grow">{t("rewards.home.currencies")}</h2>
              <s-link onClick={() => open("currencies", "rewards-currency")}>{t("rewards.home.manage")}</s-link>
            </div>
            <p className="rw-sub">
              {overrides.length
                ? t("rewards.home.custom", { codes: format.and(overrides) })
                : t("rewards.home.convert", { count: shop.otherCurrencies.length })}
            </p>
          </section>
        )}
      </div>
    </div>
  )
}
