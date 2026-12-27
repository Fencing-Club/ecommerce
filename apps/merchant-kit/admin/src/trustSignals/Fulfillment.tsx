import { useEffect, useState, useRef } from "preact/hooks"
import { numericId, type AdminQuery } from "../../../shared/adminApi"
import { parseStoreFacts } from "../../../shared/storeFacts"
import type { Translate } from "../../../shared/translate"
import type { Origin } from "../../../shared/trustBindings"
import type { TrustSignal } from "../../../shared/trustSignals"
import { parseVacation } from "../../../shared/vacation"
import type { AdminApi, I18n } from "../adminApi"
import { locations, variants, type VariantSource, type LocationSource } from "./sources"
import type { TrustSignalsData } from "./trustSignalsApi"

type CatalogProps = {
  query: AdminQuery
  t: Translate
  current?: VariantSource
  selected?: string[]
  onSelect?(row: VariantSource): void
  onChange?(ids: string[]): void
  id: string
}
export function Catalog({ query, t, current, selected, onSelect, onChange, id }: CatalogProps) {
  const [search, change] = useState("")
  const [open, setOpen] = useState(false)
  const [pages, move] = useState<(string | null)[]>([null])
  const [failed, fail] = useState(false)
  const [chosen, choose] = useState<string[]>([])
  const [page, load] = useState<Awaited<ReturnType<typeof variants>>>()
  const [row, pick] = useState<VariantSource>()
  const modal = useRef<HTMLElementTagNameMap["s-modal"]>(null)
  useEffect(() => {
    if (!open) {
      return
    }
    let live = true
    fail(false)
    load(undefined)
    const timer = setTimeout(() => {
      void variants(query, search, pages.at(-1) ?? null)
        .then((result) => {
          if (live) {
            load(result)
          }
        })
        .catch(() => {
          if (live) {
            fail(true)
          }
        })
    }, 200)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [query, open, search, pages])
  return (
    <>
      <s-button
        onClick={() => {
          choose(selected ?? [])
          pick(current)
          setOpen(true)
          modal.current?.showOverlay()
        }}
      >
        {selected?.length
          ? t("dynamic.review", { count: selected.length })
          : t(selected ? "dynamic.assign" : "dynamic.change")}
      </s-button>
      <s-modal
        ref={modal}
        id={id}
        heading={t(selected ? "dynamic.assign" : "dynamic.chooseVariant")}
        onHide={() => setOpen(false)}
      >
        <s-stack gap="base">
          <s-search-field
            label={t("dynamic.findVariant")}
            value={search}
            onInput={(e) => {
              change(e.currentTarget.value)
              move([null])
              pick(undefined)
            }}
          />
          {failed ? (
            <s-banner tone="critical" heading={t("dynamic.catalogFailed")}>
              <s-button slot="secondary-actions" onClick={() => move([...pages])}>
                {t("dynamic.retry")}
              </s-button>
            </s-banner>
          ) : null}
          {!failed && !page ? <s-spinner accessibilityLabel={t("dynamic.loading")} /> : null}
          {selected ? (
            <div className="trust-toolbar">
              {t("dynamic.chosen", { count: chosen.length })}
              <s-button variant="tertiary" onClick={() => choose([])}>
                {t("dynamic.clear")}
              </s-button>
            </div>
          ) : null}
          {page && !page.nodes.length ? <s-paragraph>{t("dynamic.none")}</s-paragraph> : null}
          {page?.nodes.map((item) => {
            const key = numericId(item.id)
            const checked = selected ? chosen.includes(key) : row?.id === item.id
            const eligible = item.deliveryProfile?.default === true
            let status = "dynamic.available"
            if (!eligible) {
              status = "dynamic.profile"
            } else if (!item.availableForSale) {
              status = "dynamic.sold"
            } else if (item.inventoryQuantity !== null && item.inventoryQuantity <= 0) {
              status = "dynamic.backorder"
            }
            return (
              <label className="trust-choice" key={item.id}>
                <input
                  type={selected ? "checkbox" : "radio"}
                  checked={checked}
                  disabled={!!selected && !checked && (!eligible || chosen.length >= 1000)}
                  name={id}
                  onChange={() =>
                    selected ? choose(checked ? chosen.filter((value) => value !== key) : [...chosen, key]) : pick(item)
                  }
                />
                <span>
                  {item.product.title}
                  <br />
                  {item.title}
                </span>
                <span className="trust-detail">{t(status)}</span>
              </label>
            )
          })}
          <div className="trust-toolbar">
            <s-button disabled={pages.length === 1} onClick={() => move(pages.slice(0, -1))}>
              {t("dynamic.previous")}
            </s-button>
            <s-button
              disabled={!page?.pageInfo.hasNextPage}
              onClick={() => page && move([...pages, page.pageInfo.endCursor])}
            >
              {t("dynamic.next")}
            </s-button>
          </div>
        </s-stack>
        <s-button slot="secondary-actions" commandFor={id} command="--hide">
          {t("edit.cancel")}
        </s-button>
        <s-button
          slot="primary-action"
          variant="primary"
          disabled={!selected && !row}
          onClick={() => {
            if (row) {
              onSelect?.(row)
            } else {
              onChange?.(chosen)
            }
            modal.current?.hideOverlay()
          }}
        >
          {t(selected ? "dynamic.apply" : "dynamic.useVariant")}
        </s-button>
      </s-modal>
    </>
  )
}

type Props = {
  i18n: I18n
  scopes?: AdminApi["scopes"]
  t: Translate
  data: TrustSignalsData
  draft: TrustSignal
  update(changes: Partial<TrustSignal>): void
  query: AdminQuery
  setup?: boolean
}
const settings = "shopify://admin/settings/"
const factsUrl = "/structured-data"
export function Fulfillment({ i18n, scopes, draft, t, data, query, update, setup }: Props) {
  const [places, setPlaces] = useState<LocationSource[] | null>()
  const [attempt, retry] = useState(0)
  const [slow, setSlow] = useState(false)
  const [denied, setDenied] = useState(false)
  const [calendarOpen, toggleCalendar] = useState(Boolean(setup))
  const [adding, add] = useState(false)
  const [expanded, expand] = useState(setup || !draft.origins?.length || draft.kind === "ship-from")
  const local = draft.kind === "local-delivery"
  const pickup = draft.kind === "pickup" || /mk\.pickup_/.test(draft.text + draft.detail)
  const shipping =
    draft.kind === "shipping-and-arrival" ||
    draft.kind === "ship-from" ||
    /mk\.(origin|ship_day|arrival_range|cutoff_countdown)/.test(draft.text + draft.detail)
  useEffect(() => {
    if (!shipping && !pickup) {
      return
    }
    let live = true
    setSlow(false)
    setPlaces(undefined)
    const timer = setTimeout(() => {
      if (live) {
        setSlow(true)
      }
    }, 3000)
    locations(query)
      .then((rows) => {
        if (live) {
          setPlaces(rows)
        }
      })
      .catch((cause: unknown) => {
        if (live) {
          setDenied(cause instanceof Error && /permission|access|denied/i.test(cause.message))
          setPlaces(null)
        }
      })
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [shipping, pickup, query, attempt])
  const facts = parseStoreFacts(data.facts)
  const dates = facts?.shipping
  const vacation = parseVacation(data.vacation)
  const origins = draft.origins ?? []
  const row = (key: string, value: string | number | undefined, source: string, url: string) => (
    <div className="trust-source" key={key}>
      <span className="trust-detail">{t("dynamic." + key)}</span>
      <span>{value ?? t("dynamic.unavailable")}</span>
      <s-link href={url}>{t("dynamic." + source)}</s-link>
    </div>
  )
  const formatDay = (iso: string) =>
    new Date(iso + "T12:00:00Z").toLocaleDateString(i18n.locale, {
      month: "short",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC"
    })
  const period = (start: string, end: string) =>
    start === end ? formatDay(start) : formatDay(start) + " – " + formatDay(end)
  const calendarRow = (label: string, value?: string, link?: string, source?: string) => (
    <div className="trust-calendar-row">
      <span className="trust-detail">{label}</span>
      <span>{value || t("dynamic.unavailable")}</span>
      {link && source ? <s-link href={link}>{t("dynamic." + source)}</s-link> : null}
    </div>
  )
  const issue = denied ? "dynamic.denied" : "dynamic.locationsFailed"
  const handling = dates?.fulfillmentDays === undefined ? undefined : t("dynamic.days", { days: dates.fulfillmentDays })
  const feedback =
    !places &&
    (places === undefined && !slow ? (
      <s-spinner accessibilityLabel={t("dynamic.loading")} />
    ) : (
      <s-banner tone={places === null ? "warning" : "info"} heading={t(places === null ? issue : "dynamic.slow")}>
        {t(places === null && denied ? "dynamic.access" : "dynamic.wait")}
        {denied && scopes ? (
          <s-button
            slot="secondary-actions"
            onClick={async () => {
              try {
                await scopes.request(["read_locations"])
              } catch {
                setDenied(true)
              }
              retry(attempt + 1)
            }}
          >
            {t("dynamic.requestAccess")}
          </s-button>
        ) : null}
        <s-button slot="secondary-actions" onClick={() => retry(attempt + 1)}>
          {t("dynamic.retry")}
        </s-button>
      </s-banner>
    ))
  if (!shipping && !pickup && !local) {
    return null
  }
  const blocks = origins.length + (adding || !origins.length ? 1 : 0)
  function change(index: number, origin: Origin) {
    const next = origins.slice()
    next[index] = origin
    update({ origins: next })
    add(false)
  }
  return (
    <>
      {local ? (
        <section className="trust-card">
          <h2>{t("dynamic.sources")}</h2>
          {row(
            "policy",
            data.policies?.some((p) => p.type === "SHIPPING_POLICY") ? t("dynamic.present") : undefined,
            "policiesLink",
            settings + "legal"
          )}
          {row("local", t("dynamic.atCheckout"), "shippingSettings", settings + "shipping")}
          <s-banner tone="info" heading={t("dynamic.eligibility")}>
            {t("dynamic.limits")}
          </s-banner>
        </section>
      ) : null}
      {pickup ? (
        <section className="trust-card">
          <div className="trust-toolbar">
            <h2>{t("dynamic.pickup")}</h2>
            <s-link href={settings + "shipping"}>{t("dynamic.manage")}</s-link>
          </div>
          <s-text color="subdued">{t("dynamic.pickupHelp")}</s-text>
          {feedback}
          <s-select
            label={t("dynamic.showLocations")}
            value={draft.pickupLocation ?? ""}
            onChange={(e) => update({ pickupLocation: e.currentTarget.value || undefined })}
          >
            <s-option value="">{t("dynamic.allPickup")}</s-option>
            {places?.map((place) => (
              <s-option key={place.id} value={numericId(place.id)}>
                {place.name}
              </s-option>
            ))}
          </s-select>
          <s-checkbox
            label={t("dynamic.storeDetails")}
            checked={!!draft.pickupDetails}
            onChange={(e) => update({ pickupDetails: e.currentTarget.checked })}
          />
          <s-checkbox
            label={t("dynamic.unavailableSize")}
            checked={!!draft.pickupUnavailable}
            onChange={(e) => update({ pickupUnavailable: e.currentTarget.checked })}
          />
        </section>
      ) : null}
      {shipping ? (
        <>
          {expanded ? (
            <section className="trust-card">
              <div className="trust-toolbar">
                <h2>{t("dynamic.origin")}</h2>
                <s-link href={settings + "locations"}>{t("dynamic.manage")}</s-link>
              </div>
              <s-text color="subdued">{t("dynamic.routing")}</s-text>
              {feedback}
              {Array.from({ length: blocks }, (_, index) => {
                const origin = origins[index] ?? { location: "", display: "city", variants: [] }
                return (
                  <div key={index} className="trust-origin">
                    <div className="trust-pair">
                      <s-select
                        disabled={!places}
                        label={t("dynamic.location")}
                        value={origin.location}
                        onChange={(e) => change(index, { ...origin, location: e.currentTarget.value })}
                      >
                        <s-option disabled value="">
                          {t("dynamic.select")}
                        </s-option>
                        {places
                          ?.filter((item) => item.fulfillsOnlineOrders)
                          .map((item) => (
                            <s-option key={item.id} value={numericId(item.id)}>
                              {item.name}
                            </s-option>
                          ))}
                      </s-select>
                      <s-select
                        label={t("dynamic.display")}
                        disabled={!origin.location}
                        value={origin.display}
                        onChange={(e) => {
                          const display = e.currentTarget.value
                          if (display === "city" || display === "region" || display === "name") {
                            change(index, { ...origin, display })
                          }
                        }}
                      >
                        {["city", "region", "name"].map((type) => (
                          <s-option key={type} value={type}>
                            {t("dynamic." + type)}
                          </s-option>
                        ))}
                      </s-select>
                    </div>
                    {origin.location ? (
                      <div className="trust-toolbar">
                        <div className="trust-inline">
                          <Catalog
                            query={query}
                            t={t}
                            id={"trust-assign-" + index}
                            selected={origin.variants}
                            onChange={(ids) => change(index, { ...origin, variants: ids })}
                          />
                          {!origin.variants.length ? <s-text color="subdued">{t("dynamic.assignHelp")}</s-text> : null}
                        </div>
                        <s-button
                          variant="tertiary"
                          icon="delete"
                          accessibilityLabel={t("dynamic.removeLocation", {
                            name:
                              places?.find((item) => numericId(item.id) === origin.location)?.name ??
                              t("dynamic.origin")
                          })}
                          onClick={() => update({ origins: origins.filter((_, i) => i !== index) })}
                        />
                      </div>
                    ) : null}
                    {!origin.location && adding ? (
                      <s-button variant="tertiary" onClick={() => add(false)}>
                        {t("edit.cancel")}
                      </s-button>
                    ) : null}
                  </div>
                )
              })}
              {origins.length > 0 && !adding && origins.length < 20 ? (
                <s-button variant="tertiary" icon="plus" onClick={() => add(true)}>
                  {t("dynamic.addOrigin")}
                </s-button>
              ) : null}
              <s-text color="subdued">{t("dynamic.uncertain")}</s-text>
            </section>
          ) : null}
          {draft.kind !== "ship-from" ? (
            <section className="trust-card">
              <div className="trust-toolbar">
                <h2>{t("dynamic.rules")}</h2>
                <s-button variant="tertiary" onClick={() => expand(!expanded)}>
                  {t(expanded ? "dynamic.collapse" : "dynamic.setup")}
                </s-button>
              </div>
              {!expanded ? feedback : null}
              <s-checkbox
                label={t("dynamic.auto")}
                checked={!!draft.autoCountdown}
                disabled={(draft.text + draft.detail).includes("mk.cutoff_countdown")}
                onChange={(e) => update({ autoCountdown: e.currentTarget.checked })}
              />
              <s-checkbox
                label={t("dynamic.showOrigin")}
                checked={!!draft.showOrigin}
                onChange={(e) => update({ showOrigin: e.currentTarget.checked })}
              />
              <s-checkbox
                label={t("dynamic.dispatch")}
                checked={!!draft.dispatchOnly}
                onChange={(e) => update({ dispatchOnly: e.currentTarget.checked })}
              />
            </section>
          ) : null}
          {expanded ? (
            <section className="trust-card">
              <s-clickable
                aria-expanded={calendarOpen}
                accessibilityLabel={t(calendarOpen ? "dynamic.hideCalendar" : "dynamic.showCalendar")}
                onClick={() => toggleCalendar(!calendarOpen)}
              >
                <div className="trust-toolbar">
                  <h2>{t("dynamic.calendar")}</h2>
                  <s-icon type={calendarOpen ? "chevron-up" : "chevron-down"} tone="neutral" />
                </div>
              </s-clickable>
              {calendarOpen ? (
                <>
                  <div className="trust-calendar">
                    {calendarRow(
                      t("dynamic.zone"),
                      i18n.formatTimeZone(data.timeZone),
                      settings + "general",
                      "general"
                    )}
                    {calendarRow(
                      t("dynamic.handling"),
                      dates?.fulfillmentDays === 0 ? t("dynamic.sameDay") : handling,
                      settings + "shipping",
                      "shippingSettings"
                    )}
                    {calendarRow(
                      t("dynamic.pauses"),
                      vacation ? period(vacation.startsOn, vacation.endsOn) : t("dynamic.noDates"),
                      "/vacation",
                      "vacation"
                    )}
                  </div>
                  <s-divider />
                  <div className="trust-toolbar">
                    <strong>{t("dynamic.schedule")}</strong>
                    <s-link href={factsUrl}>{t("dynamic.openFacts")}</s-link>
                  </div>
                  <div className="trust-calendar">
                    {calendarRow(
                      t("dynamic.cutoff"),
                      dates?.cutoff
                        ? new Date("2000-01-01T" + dates.cutoff + ":00Z").toLocaleTimeString(i18n.locale, {
                            hour: "numeric",
                            minute: "2-digit",
                            timeZone: "UTC"
                          })
                        : undefined
                    )}
                    {calendarRow(t("dynamic.weekdays"), dates?.days?.map((day) => day.slice(0, 3)).join(", "))}
                    {calendarRow(
                      t("dynamic.closures"),
                      facts?.closures.map((c) => period(c.startsOn, c.endsOn)).join(", ") || t("dynamic.noDates")
                    )}
                  </div>
                  <strong>{t("dynamic.transit")}</strong>
                  <div className="trust-calendar">
                    {dates?.zones.length ? (
                      dates.zones.map((z) => (
                        <div key={z.id}>
                          {calendarRow(
                            z.name,
                            z.transit ? t("dynamic.range", { min: z.transit.min, max: z.transit.max }) : undefined
                          )}
                        </div>
                      ))
                    ) : (
                      <s-text color="subdued">{t("dynamic.unavailable")}</s-text>
                    )}
                  </div>
                </>
              ) : null}
            </section>
          ) : null}
        </>
      ) : null}
    </>
  )
}
