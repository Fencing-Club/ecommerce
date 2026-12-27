import { useState } from "preact/hooks"
import { type FoundRate, type Zone, zoneMinimum, zoneNames, zoneKey, zoneLabel } from "../../../shared/rewardsShipping"
import type { ShippingIssue, ShippingModel } from "../../../shared/shippingModel"
import type { Format } from "./format"
import { DiscountList, dismiss, isDismissed, ScheduleNote, SectionHeader } from "./parts"
import type { OtherDiscount } from "./rewardsApi"
import {
  type FreeShippingField,
  type TakeOver,
  parseAmount,
  rewardDates,
  scheduleState,
  takeOverField
} from "./rewardsForm"
import { DatesFields } from "./RuleFields"

export const shippingSettingsUrl = "shopify://admin/settings/shipping"

/** The free shipping discounts banner, which stays dismissed until its discounts change. */
const discountBanner = "free-shipping-discounts"

/**
 * Free shipping: a $0 rate with a minimum in Shipping and delivery, kept in step both ways. Unchecked, the fields hide
 * and the rate stays there, turned off. On first visit it offers to take over a free rate the store already has.
 */
export function FreeShippingSection({
  model,
  access,
  issue,
  onAccess,
  recovery,
  onReconcile,
  busy,
  blocked,
  restricted,
  field,
  onChange,
  zones,
  rateIds,
  found,
  takeOver,
  onTakeOver,
  rateDeleted,
  otherDiscounts,
  errors,
  timeZone,
  format
}: {
  model?: ShippingModel
  issue?: ShippingIssue
  access?: { read: boolean; write: boolean }
  onAccess?: () => Promise<void>
  recovery?: "finish" | "review" | "retry" | "restricted"
  onReconcile?: () => void
  busy?: boolean
  blocked?: boolean
  restricted?: boolean
  field: FreeShippingField
  onChange: (field: FreeShippingField) => void
  zones: readonly Zone[]
  /** The rates the page manages, as saved. */
  rateIds: readonly string[]
  /** Free rates in Shipping and delivery the page doesn't manage. */
  found: readonly FoundRate[]
  takeOver: TakeOver | null
  onTakeOver: (takeOver: TakeOver | null) => void
  rateDeleted: boolean
  otherDiscounts: readonly OtherDiscount[]
  errors: Record<string, string | undefined>
  timeZone: string
  format: Format
}) {
  const { t, money } = format
  const [reviewed, setReviewed] = useState(false)
  const [discountsDismissed, setDiscountsDismissed] = useState(() => isDismissed(discountBanner, otherDiscounts))
  const names = zoneNames(zones)
  const market = model === "markets"
  const blockedMessage = market ? "rewards.freeShipping.marketBlocked" : "rewards.freeShipping.blocked"
  const blockedReason = model === "unknown" ? "rewards.freeShipping.unknown" : blockedMessage
  const permission =
    market &&
    (!issue || (issue.operation === "access" && issue.reason === "access")) &&
    access &&
    (!access.read || !access.write)
  const managed = !blocked && !market && rateIds.length > 0 && !rateDeleted
  const offers = !blocked && !managed && found.length > 0 ? found : []
  const pageMinimum = parseAmount(field.minimum)
  const countriesOf = (name: string) => [
    ...new Set(zones.filter((zone) => zoneKey(zone) === name).flatMap((zone) => zone.countries))
  ]
  const zonesText = (list: readonly string[]) => format.and(list.map((key) => zoneLabel(zones, key)))
  const schedule = field.on ? scheduleState(rewardDates(field.dates, timeZone)) : null
  const choose = (choice: FoundRate) => {
    onTakeOver({
      found: choice,
      turnOff: []
    })
    onChange(takeOverField(field, zones, choice))
  }

  const marketDetails = (index: number) => {
    const zone = zones[index]
    const current = zone.rates[0].minimum
    const inherited = zone.market?.inherited ?? []
    return [
      current === null
        ? t("rewards.freeShipping.noMinimum")
        : t("rewards.freeShipping.currentMinimum", { amount: money(current) }),
      inherited.length ? t("rewards.freeShipping.inherited", { markets: format.and(inherited) }) : "",
      zone.market?.universal ? "" : t("rewards.freeShipping.limited")
    ]
      .filter(Boolean)
      .join(" ")
  }
  return (
    <s-section>
      <s-stack gap="base">
        <SectionHeader
          heading={t("rewards.freeShipping.heading")}
          schedule={schedule}
          format={format}
          action={
            <s-link href={market ? "shopify://admin/markets" : shippingSettingsUrl}>
              {t(market ? "rewards.freeShipping.markets" : "rewards.freeShipping.settingsLink")}
            </s-link>
          }
        />
        {recovery && (
          <s-banner tone="warning">
            <s-stack gap="small">
              {t(
                market && recovery === "review"
                  ? "rewards.freeShipping.marketReview"
                  : `rewards.freeShipping.recovery.${recovery}`
              )}
              {recovery !== "retry" &&
                zones.flatMap((zone) =>
                  zone.rates
                    .filter((rate) => rate.price === 0)
                    .map((rate) => (
                      <s-text key={rate.id}>
                        {zoneLabel(zones, zoneKey(zone))} {rate.name} #{rate.id.split("/").at(-1)}{" "}
                        {rate.minimum === null ? "" : money(rate.minimum)}{" "}
                        {t(rate.active ? "rewards.freeShipping.active" : "rewards.freeShipping.inactive")}
                      </s-text>
                    ))
                )}
              {recovery === "review" && (
                <s-checkbox
                  label={t("rewards.freeShipping.confirmReview")}
                  checked={reviewed}
                  onChange={(event) => setReviewed(event.currentTarget.checked)}
                />
              )}
              {recovery !== "restricted" && (
                <s-button disabled={busy || (recovery === "review" && !reviewed)} onClick={onReconcile}>
                  {t(recovery === "review" ? "rewards.freeShipping.release" : "rewards.freeShipping.reconcile")}
                </s-button>
              )}
            </s-stack>
          </s-banner>
        )}
        {permission && (
          <s-stack gap="small">
            <s-paragraph>
              {t(access.read ? "rewards.freeShipping.writeHelp" : "rewards.freeShipping.readHelp")}
            </s-paragraph>
            {access.read &&
              zones.map((zone, index) => (
                <s-stack key={zone.id} gap="small-100">
                  <s-text type="strong">{zoneLabel(zones, zoneKey(zone))}</s-text>
                  <s-text color="subdued">{marketDetails(index)}</s-text>
                </s-stack>
              ))}
            {onAccess ? (
              <s-stack direction="inline">
                <s-button disabled={busy} onClick={() => void onAccess()}>
                  {t(access.read ? "rewards.freeShipping.writeAccess" : "rewards.freeShipping.readAccess")}
                </s-button>
              </s-stack>
            ) : (
              <s-text>{t("rewards.freeShipping.permissionError")}</s-text>
            )}
          </s-stack>
        )}
        {blocked && !permission && !recovery && (
          <s-banner tone="warning">
            {t(issue ? `rewards.freeShipping.readIssue.${issue.reason}` : blockedReason)}
          </s-banner>
        )}
        {market && !blocked && !names.length && <s-paragraph>{t("rewards.freeShipping.emptyMarkets")}</s-paragraph>}
        {restricted && <s-banner tone="warning">{t("rewards.freeShipping.restricted")}</s-banner>}
        {offers.length === 1 && !field.on && (
          <s-banner tone="info" heading={t("rewards.freeShipping.found.heading")}>
            {t("rewards.freeShipping.found.body", {
              name: offers[0].name,
              amount: money(offers[0].minimum),
              zones: zonesText(offers[0].zones)
            })}
          </s-banner>
        )}
        {offers.length > 1 && (
          <s-banner tone="info" heading={t("rewards.freeShipping.foundSeveral.heading", { count: offers.length })}>
            {t("rewards.freeShipping.foundSeveral.body")}
          </s-banner>
        )}
        {otherDiscounts.length > 0 && field.on && pageMinimum !== null && !discountsDismissed && (
          <s-banner
            tone="warning"
            dismissible
            onDismiss={() => {
              dismiss(discountBanner, otherDiscounts)
              setDiscountsDismissed(true)
            }}
            heading={t("rewards.freeShipping.otherDiscount.heading", { count: otherDiscounts.length })}
          >
            <DiscountList discounts={otherDiscounts} join="conjunction" format={format} />{" "}
            {t("rewards.freeShipping.otherDiscount.after", { amount: money(pageMinimum) })}
          </s-banner>
        )}
        {!blocked && (!market || names.length > 0) && (
          <s-checkbox
            id="free-shipping-on"
            label={t("rewards.freeShipping.offer")}
            details={t(market ? "rewards.freeShipping.marketHelp" : "rewards.freeShipping.offerHelp")}
            disabled={blocked || (restricted && !field.on)}
            checked={field.on}
            onChange={(event) => {
              const on = event.currentTarget.checked
              onChange({ ...field, on })
            }}
          />
        )}
        {rateDeleted && !field.on && <s-text color="subdued">{t("rewards.freeShipping.rateDeleted")}</s-text>}
        {!field.on && managed && <s-text color="subdued">{t("rewards.freeShipping.offStays")}</s-text>}
        {field.on && schedule && (
          <ScheduleNote schedule={schedule} dates={rewardDates(field.dates, timeZone)} format={format} />
        )}
        {field.on && offers.length > 0 && (
          <s-stack gap="small-200">
            <s-choice-list
              name="reward-shipping-rate"
              label={t("rewards.freeShipping.rateToManage")}
              values={takeOver ? takeOver.found.rateIds : []}
              onChange={(event) => {
                const choice = offers.find((offer) => offer.rateIds[0] === event.currentTarget.values[0])
                if (choice) {
                  choose(choice)
                }
              }}
            >
              {offers.map((offer) => (
                <s-choice key={offer.rateIds[0]} value={offer.rateIds[0]}>
                  {offer.name} #{offer.rateIds[0].split("/").at(-1)}
                  <s-text slot="details">
                    {t("rewards.freeShipping.foundOption", {
                      amount: money(offer.minimum),
                      zones: zonesText(offer.zones)
                    })}
                  </s-text>
                </s-choice>
              ))}
            </s-choice-list>
          </s-stack>
        )}
        {field.on && !blocked && (
          <>
            <div className="rw-shipping-inputs">
              <s-money-field
                currencyCode={format.currency}
                id="free-shipping-minimum"
                label={t("rewards.freeShipping.minimum")}
                details={t("rewards.freeShipping.minimumHelp")}
                error={errors["freeShipping.minimum"]}
                min={0}
                value={field.minimum}
                onInput={(event) => onChange({ ...field, minimum: event.currentTarget.value })}
              />
              {!market && (
                <s-text-field
                  id="free-shipping-name"
                  label={t("rewards.freeShipping.rateName")}
                  details={t("rewards.freeShipping.rateNameHelp")}
                  error={errors["freeShipping.name"]}
                  value={field.name}
                  onInput={(event) => onChange({ ...field, name: event.currentTarget.value })}
                />
              )}
            </div>
            {names.length === 0 ? (
              <s-paragraph>
                {t("rewards.freeShipping.noZonesBefore")}{" "}
                <s-link href={shippingSettingsUrl}>{t("rewards.freeShipping.settingsLink")}</s-link>{" "}
                {t("rewards.freeShipping.noZonesAfter")}
              </s-paragraph>
            ) : (
              <s-stack gap="small-200">
                <s-text type="strong">
                  {t(market ? "rewards.freeShipping.options" : "rewards.freeShipping.zones")}
                </s-text>
                <s-box border="base" borderRadius="base">
                  {names.map((name, index) => {
                    const own = field.ownMinimums.includes(name)
                      ? zoneMinimum(zones, takeOver?.found.rateIds ?? rateIds, name, pageMinimum)
                      : undefined
                    return (
                      <s-box key={name} padding="small-200" borderStyle="none">
                        {index > 0 && <s-divider />}
                        <s-grid gridTemplateColumns="1fr auto" gap="base" alignItems="center">
                          <s-checkbox
                            id={index === 0 ? "free-shipping-zones" : undefined}
                            label={zoneLabel(zones, name)}
                            details={market ? marketDetails(index) : format.countries(countriesOf(name))}
                            checked={field.zones.includes(name)}
                            onChange={(event) =>
                              onChange({
                                ...field,
                                zones: event.currentTarget.checked
                                  ? [...field.zones, name]
                                  : field.zones.filter((each) => each !== name)
                              })
                            }
                          />
                          {typeof own === "number" && field.zones.includes(name) && pageMinimum !== null && (
                            <s-stack direction="inline" gap="small-200" alignItems="center">
                              <s-text tone="caution">
                                {t("rewards.freeShipping.zoneMinimum", { amount: money(own) })}
                              </s-text>
                              <s-button
                                accessibilityLabel={t("rewards.freeShipping.useMinimumLabel", {
                                  amount: money(pageMinimum),
                                  zone: zoneLabel(zones, name)
                                })}
                                onClick={() =>
                                  onChange({ ...field, ownMinimums: field.ownMinimums.filter((each) => each !== name) })
                                }
                              >
                                {t("rewards.freeShipping.useMinimum", { amount: money(pageMinimum) })}
                              </s-button>
                            </s-stack>
                          )}
                        </s-grid>
                      </s-box>
                    )
                  })}
                </s-box>
                {errors["freeShipping.zones"] ? (
                  <s-text tone="critical">{errors["freeShipping.zones"]}</s-text>
                ) : (
                  <s-text color="subdued">
                    {t(market ? "rewards.freeShipping.optionsHelp" : "rewards.freeShipping.zonesHelp")}
                  </s-text>
                )}
              </s-stack>
            )}
            <s-divider />
            <DatesFields
              id="free-shipping"
              value={field.dates}
              onChange={(dates) => onChange({ ...field, dates })}
              error={errors["freeShipping.dates"]}
              format={format}
            />
          </>
        )}
      </s-stack>
    </s-section>
  )
}
