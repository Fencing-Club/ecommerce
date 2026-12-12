import { useState } from "preact/hooks"
import { type FoundRate, type Zone, zoneMinimum, zoneNames } from "../../../shared/rewardsShipping"
import type { Format } from "./format"
import { DiscountList, dismiss, isDismissed, ScheduleNote, SectionHeader } from "./parts"
import type { OtherDiscount } from "./rewardsApi"
import { type FreeShippingField, parseAmount, rewardDates, scheduleState, takeOverField } from "./rewardsForm"
import { CustomersFields, DatesFields } from "./RuleFields"

/** Found free rates the page takes over, and the rest it turns off, on first visit. */
export type TakeOver = { found: FoundRate; turnOff: string[] }

export const shippingSettingsUrl = "shopify://admin/settings/shipping"

/** The free shipping discounts banner, which stays dismissed until its discounts change. */
const discountBanner = "free-shipping-discounts"

/**
 * Free shipping: a $0 rate with a minimum in Shipping and delivery, kept in step both ways. Unchecked, the fields hide
 * and the rate stays there, turned off. On first visit it offers to take over a free rate the store already has.
 */
export function FreeShippingSection({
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
  storeTags,
  timeZone,
  format
}: {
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
  storeTags: readonly string[]
  timeZone: string
  format: Format
}) {
  const { t, money } = format
  const [discountsDismissed, setDiscountsDismissed] = useState(() => isDismissed(discountBanner, otherDiscounts))
  const names = zoneNames(zones)
  const managed = rateIds.length > 0 && !rateDeleted
  const offers = !managed && found.length > 0 ? found : []
  const pageMinimum = parseAmount(field.minimum)
  const countriesOf = (name: string) => [
    ...new Set(zones.filter((zone) => zone.name === name).flatMap((zone) => zone.countries))
  ]
  const zonesText = (list: readonly string[]) => format.and(list)
  const schedule = field.on ? scheduleState(rewardDates(field.dates, timeZone)) : null
  const choose = (choice: FoundRate) => {
    onTakeOver({
      found: choice,
      turnOff: offers.filter((each) => each !== choice).flatMap((each) => each.rateIds)
    })
    onChange(takeOverField(field, zones, choice))
  }

  return (
    <s-section>
      <s-stack gap="base">
        <SectionHeader
          heading={t("rewards.freeShipping.heading")}
          schedule={schedule}
          format={format}
          action={<s-link href={shippingSettingsUrl}>{t("rewards.freeShipping.settingsLink")}</s-link>}
        />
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
        <s-checkbox
          id="free-shipping-on"
          label={t("rewards.freeShipping.offer")}
          details={t("rewards.freeShipping.offerHelp")}
          checked={field.on}
          onChange={(event) => {
            const on = event.currentTarget.checked
            if (on && offers.length > 0 && !takeOver) {
              choose(offers[0])
              return
            }
            onChange({ ...field, on })
          }}
        />
        {rateDeleted && !field.on && <s-text color="subdued">{t("rewards.freeShipping.rateDeleted")}</s-text>}
        {!field.on && managed && <s-text color="subdued">{t("rewards.freeShipping.offStays")}</s-text>}
        {field.on && schedule && (
          <ScheduleNote schedule={schedule} dates={rewardDates(field.dates, timeZone)} format={format} />
        )}
        {field.on && offers.length > 1 && takeOver && (
          <s-stack gap="small-200">
            <s-choice-list
              label={t("rewards.freeShipping.rateToManage")}
              values={[String(offers.indexOf(takeOver.found))]}
              onChange={(event) => {
                const choice = offers[Number(event.currentTarget.values[0])]
                if (choice) {
                  choose(choice)
                }
              }}
            >
              {offers.map((offer, index) => (
                <s-choice key={offer.name} value={String(index)}>
                  {offer.name}
                  <s-text slot="details">
                    {t("rewards.freeShipping.foundOption", {
                      amount: money(offer.minimum),
                      zones: zonesText(offer.zones)
                    })}
                  </s-text>
                </s-choice>
              ))}
            </s-choice-list>
            {offers
              .filter((offer) => offer !== takeOver.found)
              .map((offer) => {
                const off = offer.rateIds.every((id) => takeOver.turnOff.includes(id))
                return (
                  <s-stack key={offer.name} gap="small-200">
                    <s-checkbox
                      label={t("rewards.freeShipping.turnOffOther", { name: offer.name })}
                      checked={off}
                      onChange={(event) =>
                        onTakeOver({
                          ...takeOver,
                          turnOff: event.currentTarget.checked
                            ? [...takeOver.turnOff, ...offer.rateIds]
                            : takeOver.turnOff.filter((id) => !offer.rateIds.includes(id))
                        })
                      }
                    />
                    {!off && (
                      <s-banner tone="warning">
                        {t("rewards.freeShipping.otherStillOn", {
                          name: offer.name,
                          amount: money(offer.minimum),
                          zones: zonesText(offer.zones)
                        })}
                      </s-banner>
                    )}
                  </s-stack>
                )
              })}
          </s-stack>
        )}
        {field.on && (
          <>
            <s-grid gridTemplateColumns="@container (inline-size > 500px) 1fr 1fr, 1fr" gap="base">
              <s-money-field
                id="free-shipping-minimum"
                label={t("rewards.freeShipping.minimum")}
                details={t("rewards.freeShipping.minimumHelp")}
                error={errors["freeShipping.minimum"]}
                min={0}
                value={field.minimum}
                onInput={(event) => onChange({ ...field, minimum: event.currentTarget.value })}
              />
              <s-text-field
                id="free-shipping-name"
                label={t("rewards.freeShipping.rateName")}
                details={t("rewards.freeShipping.rateNameHelp")}
                error={errors["freeShipping.name"]}
                value={field.name}
                onInput={(event) => onChange({ ...field, name: event.currentTarget.value })}
              />
            </s-grid>
            {names.length === 0 ? (
              <s-paragraph>
                {t("rewards.freeShipping.noZonesBefore")}{" "}
                <s-link href={shippingSettingsUrl}>{t("rewards.freeShipping.settingsLink")}</s-link>{" "}
                {t("rewards.freeShipping.noZonesAfter")}
              </s-paragraph>
            ) : (
              <s-stack gap="small-200">
                <s-text id="free-shipping-zones" type="strong">
                  {t("rewards.freeShipping.zones")}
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
                            label={name}
                            details={format.countries(countriesOf(name))}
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
                                  zone: name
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
                  <s-text color="subdued">{t("rewards.freeShipping.zonesHelp")}</s-text>
                )}
              </s-stack>
            )}
            <s-divider />
            <CustomersFields
              id="free-shipping"
              value={field.customers}
              onChange={(customers) => onChange({ ...field, customers })}
              storeTags={storeTags}
              tagsError={errors["freeShipping.tags"]}
              format={format}
            />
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
