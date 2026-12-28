import { type Weekday, weekdays, type Zone, type ShippingReason, type ProductRates } from "../../../shared/storeFacts"
import type { Translate } from "../../../shared/translate"
import { type AdminApi } from "../adminApi"
import { type Draft, openingTimes } from "./factsForm"
import { type ShopDetails } from "./structuredDataApi"
import { dialogIds } from "./StructuredDataDialogs"
import { InlineChoices, ListRow } from "./StructuredDataFields"
import {
  countriesLabel,
  dateSpanLabel,
  ratesLabel,
  shipsOnLabel,
  shortDayName,
  timeLabel,
  productRateDetails
} from "./summary"

export function ShippingSection({
  api,
  t,
  draft,
  zones,
  productRates,
  issue,
  dirty,
  reload,
  fulfillmentDays,
  timeZone,
  error,
  onChange
}: {
  api: AdminApi
  t: Translate
  draft: Draft
  zones: Zone[]
  productRates?: ProductRates
  issue: ShippingReason | undefined
  dirty: boolean
  reload(): void
  fulfillmentDays: number | undefined
  timeZone: string
  error(field: string): string | undefined
  onChange(patch: Partial<Draft>): void
}) {
  const scope = issue === "markets" || issue === "locations" ? `read_${issue}` : undefined
  const requestAccess = async () => {
    if (!scope || dirty || !api.scopes) {
      return
    }
    try {
      const access = await api.scopes.query()
      if (!access.granted.includes(scope) && access.optional.includes(scope)) {
        await api.scopes.request([scope])
      }
      if ((await api.scopes.query()).granted.includes(scope)) {
        reload()
        return
      }
    } catch {
      // Permission changes can also fail when the staff member cannot approve them.
    }
    api.toast.show(t("shipping.accessFailed"), { isError: true })
  }
  return (
    <section className="sd-card">
      <s-stack gap="base">
        <h2>{t("shipping.heading")}</h2>
        <s-paragraph color="subdued">{t("shipping.intro")}</s-paragraph>
        <s-box maxInlineSize="180px">
          <s-select
            label={t("shipping.cutoff")}
            value={draft.cutoff}
            details={t("shipping.timeZone", { zone: api.i18n.formatTimeZone(timeZone) })}
            onChange={(event) => onChange({ cutoff: event.currentTarget.value })}
          >
            <s-option value="">{t("shipping.noCutoff")}</s-option>
            {openingTimes.map((time) => (
              <s-option key={time} value={time}>
                {timeLabel(api.i18n, time)}
              </s-option>
            ))}
          </s-select>
        </s-box>
        <InlineChoices<Weekday>
          label={t("shipping.days")}
          options={weekdays.map((day) => ({ value: day, label: shortDayName(api.i18n, day) }))}
          values={draft.shippingDays}
          details={draft.shippingDays.length > 0 ? t("shipping.daysDetails") : t("shipping.noDays")}
          onChange={(shippingDays) => onChange({ shippingDays })}
        />
        <s-box border="base" borderRadius="base" padding="small-100 base">
          <s-stack direction="inline" justifyContent="space-between" alignItems="center" gap="base">
            <s-stack gap="none">
              <s-text type="strong">{t("shipping.fulfillment")}</s-text>
              <s-text color="subdued">
                {fulfillmentDays === undefined
                  ? t("shipping.fulfillmentUnset")
                  : t("shipping.fulfillmentDays", { count: fulfillmentDays })}
              </s-text>
            </s-stack>
            <s-link href="shopify://admin/settings/shipping">{t("shipping.settingsLink")}</s-link>
          </s-stack>
        </s-box>
        {issue ? (
          <s-stack gap="small-200">
            <s-paragraph>{t(`shipping.reason.${issue}`)}</s-paragraph>
            {scope && api.scopes && dirty ? <s-text color="subdued">{t("shipping.saveFirst")}</s-text> : null}
            {scope && api.scopes && !dirty ? (
              <s-button onClick={() => void requestAccess()}>
                {t(scope === "read_markets" ? "shipping.allowMarkets" : "shipping.allowLocations")}
              </s-button>
            ) : null}
          </s-stack>
        ) : null}
        {zones.length > 0 ? (
          <s-stack gap="small-200">
            <s-stack direction="inline" justifyContent="space-between" gap="base">
              <s-text type="strong">{t("shipping.zones")}</s-text>
              <s-text color="subdued">{t("shipping.transit")}</s-text>
            </s-stack>
            <s-query-container>
              <s-box border="base" borderRadius="base">
                {zones.map((zone, index) => {
                  const destinations = zone.regions?.length
                    ? zone.regions.join(", ")
                    : countriesLabel(api.i18n, zone.countries)
                  const transit = draft.transit[zone.id] ?? { min: "", max: "" }
                  const setTransit = (patch: Partial<typeof transit>) =>
                    onChange({ transit: { ...draft.transit, [zone.id]: { ...transit, ...patch } } })
                  return (
                    <s-box
                      key={zone.id}
                      padding="small-100 base"
                      border="base"
                      borderStyle={index === 0 ? "none" : "solid none none none"}
                    >
                      {/* On a phone the days go under the zone, which has no room beside them. */}
                      <s-grid
                        gridTemplateColumns="@container (inline-size <= 500px) 1fr, 1fr auto"
                        gap="small-200 base"
                        alignItems="center"
                      >
                        <s-stack gap="none">
                          <s-text type="strong">{zone.name}</s-text>
                          {destinations !== zone.name ? <s-text color="subdued">{destinations}</s-text> : null}
                          {zone.withheld ? (
                            <s-text color="subdued">
                              {zone.reason ? t(`shipping.reason.${zone.reason}`) : t("shipping.withheld")}
                            </s-text>
                          ) : (
                            <>
                              {zone.rates.map((rate) => (
                                <s-text key={JSON.stringify(rate)}>
                                  {ratesLabel(api.i18n, { rates: [rate], checkoutRates: false })}
                                </s-text>
                              ))}
                              {zone.checkoutRates ? (
                                <s-text color="subdued">
                                  {t(zone.rates.length ? "rates.checkoutToo" : "rates.checkoutOnly")}
                                </s-text>
                              ) : null}
                            </>
                          )}
                        </s-stack>
                        {!zone.withheld && zone.rates.length > 0 && zone.rates.every((rate) => rate.transit) ? (
                          <s-text color="subdued">{t("shipping.fromShopify")}</s-text>
                        ) : null}
                        {!zone.withheld && (!zone.rates.length || zone.rates.some((rate) => !rate.transit)) && (
                          <s-stack gap="small-200">
                            <div className="sd-transit">
                              <input
                                type="text"
                                autoComplete="off"
                                aria-label={t("shipping.fastest", { zone: zone.name })}
                                aria-invalid={Boolean(error(`transit.${zone.id}`))}
                                aria-describedby={error(`transit.${zone.id}`) ? `transit-error-${index}` : undefined}
                                data-invalid-fact={error(`transit.${zone.id}`) ? "" : undefined}
                                value={transit.min}
                                inputMode="numeric"
                                onInput={(event) => setTransit({ min: event.currentTarget.value })}
                              />
                              <s-text>{t("to")}</s-text>
                              <input
                                type="text"
                                autoComplete="off"
                                aria-label={t("shipping.slowest", { zone: zone.name })}
                                aria-invalid={Boolean(error(`transit.${zone.id}`))}
                                aria-describedby={error(`transit.${zone.id}`) ? `transit-error-${index}` : undefined}
                                value={transit.max}
                                inputMode="numeric"
                                onInput={(event) => setTransit({ max: event.currentTarget.value })}
                              />
                              <s-text>{t("days")}</s-text>
                            </div>
                            {error(`transit.${zone.id}`) ? (
                              <span id={`transit-error-${index}`}>
                                <s-text tone="critical">{error(`transit.${zone.id}`)}</s-text>
                              </span>
                            ) : null}
                          </s-stack>
                        )}
                      </s-grid>
                    </s-box>
                  )
                })}
              </s-box>
            </s-query-container>
            <s-text color="subdued">{t("shipping.zonesDetails")}</s-text>
          </s-stack>
        ) : null}
        {productRates && (
          <s-stack gap="small">
            <s-text type="strong">{t("shipping.productRates")}</s-text>
            <s-paragraph color="subdued">{t("shipping.productRateInfo")}</s-paragraph>
            {productRateDetails(api.i18n, productRates).map(({ id, label, value }) => (
              <s-stack key={id} gap="none">
                <s-text type="strong">{label}</s-text>
                <s-text>{value}</s-text>
              </s-stack>
            ))}
          </s-stack>
        )}
        {!issue && !zones.length && !productRates && <s-paragraph color="subdued">{t("shipping.noZones")}</s-paragraph>}
      </s-stack>
    </section>
  )
}

export function ClosuresSection({
  api,
  t,
  draft,
  vacation,
  onEdit,
  onChange,
  askRemove
}: {
  api: AdminApi
  t: Translate
  draft: Draft
  vacation: ShopDetails["vacation"]
  onEdit(index?: number): void
  onChange(patch: Partial<Draft>): void
  askRemove(name: string, apply: () => void): void
}) {
  const closureSpans = closureDates(draft, vacation)
  return (
    <section className="sd-card">
      <s-stack gap="base">
        <h2>{t("closures.heading")}</h2>
        <s-stack direction="inline" justifyContent="space-between" alignItems="start" gap="base">
          <s-paragraph color="subdued">{t("closures.intro")}</s-paragraph>
          <s-button commandFor={dialogIds.closure} command="--show" onClick={() => onEdit()} icon="plus">
            {t("closures.add")}
          </s-button>
        </s-stack>
        {draft.closures.length > 0 || vacation ? (
          <s-box border="base" borderRadius="base">
            {draft.closures.map((closure, index) => (
              <ListRow
                key={`${closure.name}-${closure.startsOn}`}
                icon="calendar"
                first={index === 0}
                heading={closure.name}
                lines={[
                  dateSpanLabel(api.i18n, closure.startsOn, closure.endsOn),
                  shipsOnLabel(api.i18n, closure, draft.shippingDays, closureSpans)
                ]}
                menuId={`closure-${index}`}
                menuLabel={t("closures.actions", { name: closure.name })}
                editLabel={t("actions.edit")}
                deleteLabel={t("actions.delete")}
                editDialog={dialogIds.closure}
                onEdit={() => onEdit(index)}
                onDelete={() =>
                  askRemove(closure.name, () =>
                    onChange({ closures: draft.closures.filter((_, other) => other !== index) })
                  )
                }
              />
            ))}
            {vacation ? (
              <ListRow
                icon="airplane"
                first={draft.closures.length === 0}
                heading={t("closures.vacation")}
                lines={[
                  dateSpanLabel(api.i18n, vacation.startsOn, vacation.endsOn),
                  t("closures.vacationShips", {
                    date: dateSpanLabel(api.i18n, vacation.shipsOn, vacation.shipsOn)
                  })
                ]}
                link={{ href: "/vacation", label: t("closures.vacationLink") }}
              />
            ) : null}
          </s-box>
        ) : null}
      </s-stack>
    </section>
  )
}

export const closureDates = (draft: Draft, vacation: ShopDetails["vacation"]) => [
  ...draft.closures,
  ...(vacation ? [vacation] : [])
]
