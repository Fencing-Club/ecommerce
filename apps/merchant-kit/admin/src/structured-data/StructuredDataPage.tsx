import { useEffect, useState } from "preact/hooks"
import {
  type Closure,
  type Contact,
  type ItemCondition,
  maxReturnCountries,
  type RefundType,
  type ReturnMethod,
  type StoreFacts,
  type Weekday,
  weekdays,
  type Zone
} from "../../../shared/storeFacts"
import { syncStoreFacts } from "../../../shared/storeFactsSync"
import type { StorefrontCheck } from "../../../shared/storefrontCheck"
import type { AdminApi } from "../adminApi"
import {
  type Draft,
  type DayHours,
  draftErrors,
  draftFrom,
  factsFrom,
  type FieldErrors,
  newReturns,
  openingTimes,
  type ReturnsDraft
} from "./factsForm"
import { IssuesCard } from "./issues/IssuesCard"
import { checkStorefront, embedEditorLink, fetchShopDetails, type ShopDetails } from "./structuredDataApi"
import { ClosureDialog, CodeDialog, ContactDialog, CountriesDialog, dialogIds } from "./StructuredDataDialogs"
import { FieldPair, InlineChoices, TimeRange, WeeklyHoursFields } from "./StructuredDataFields"
import {
  countriesLabel,
  dateSpanLabel,
  daysLabel,
  ratesLabel,
  shipsOnLabel,
  shortDayName,
  type StoreSeen,
  summaryLines,
  timeLabel
} from "./summary"

const saveBarId = "structured-data-save-bar"

/** What App Bridge reads from a save bar's main button, which Preact's button type doesn't list. */
const saveBarAttributes = (saving: boolean) => ({ variant: "primary", ...(saving ? { loading: "" } : {}) })

/** The block that turns the embed on, by the theme app extension's block file name. */

type Loaded = { facts: StoreFacts; shop: ShopDetails }
type Translate = (name: string, options?: Record<string, string | number>) => string

/** The store's logo and social profiles as the embed writes them, which the Admin API doesn't give. */
function storeSeen(check: StorefrontCheck | undefined): StoreSeen {
  if (check?.status !== "checked" || !check.embed) {
    return { logo: undefined, socialProfiles: undefined }
  }
  try {
    const store = JSON.parse(check.embed) as { logo?: unknown; sameAs?: unknown }
    return { logo: Boolean(store.logo), socialProfiles: Array.isArray(store.sameAs) ? store.sameAs.length : 0 }
  } catch {
    return { logo: undefined, socialProfiles: undefined }
  }
}

/** Every country the general shipping profile ships to, zone by zone. */
const shippingCountries = (facts: StoreFacts) => [
  ...new Set((facts.shipping?.zones ?? []).flatMap(({ countries }) => countries))
]

export function StructuredDataPage({ api }: { api: AdminApi }) {
  const t: Translate = (name, options) => api.i18n.translate(`structuredData.${name}`, options)
  const [loaded, setLoaded] = useState<Loaded>()
  const [loadFailed, setLoadFailed] = useState(false)
  const [draft, setDraft] = useState<Draft>()
  const [check, setCheck] = useState<StorefrontCheck | "failed">()
  const [attempted, setAttempted] = useState(false)
  const [saving, setSaving] = useState(false)
  const [editingClosure, setEditingClosure] = useState<number>()
  const [editingContact, setEditingContact] = useState<number>()
  const [code, setCode] = useState<{ heading: string; code: string }>()
  /** Bumped as each dialog opens, so it starts again from the row it opens for. */
  const [session, setSession] = useState(0)
  const opened = () => setSession((count) => count + 1)

  const [reloads, setReloads] = useState(0)

  useEffect(() => {
    let current = true
    api.loading(true)
    setLoadFailed(false)
    // Opening the page refreshes the facts from Shopify's shipping settings, as the daily sync does.
    Promise.all([syncStoreFacts(api.query), fetchShopDetails(api.query)])
      .then(([facts, shop]) => {
        if (current) {
          setLoaded({ facts, shop })
          setDraft(draftFrom(facts))
        }
      })
      .catch(() => current && setLoadFailed(true))
      .finally(() => api.loading(false))
    checkStorefront(api).then(
      (found) => current && setCheck(found),
      () => current && setCheck("failed")
    )
    return () => {
      current = false
    }
  }, [api, reloads])

  const dirty = Boolean(loaded && draft && JSON.stringify(draft) !== JSON.stringify(draftFrom(loaded.facts)))
  const { saveBar } = api
  useEffect(() => {
    void (dirty ? saveBar.show(saveBarId) : saveBar.hide(saveBarId))
  }, [saveBar, dirty])

  if (loadFailed) {
    return (
      <s-page heading={t("heading")}>
        <s-banner tone="critical" heading={t("loadFailed.heading")}>
          {t("loadFailed.body")}
          <s-button slot="secondary-actions" onClick={() => setReloads((count) => count + 1)}>
            {api.i18n.translate("tryAgain")}
          </s-button>
        </s-banner>
      </s-page>
    )
  }
  if (!loaded || !draft) {
    return <s-page heading={t("heading")} />
  }

  const { facts, shop } = loaded
  const errors: FieldErrors = attempted ? draftErrors(draft) : {}
  const error = (field: string) => (errors[field] ? t(errors[field]) : undefined)
  const update = (patch: Partial<Draft>) => setDraft({ ...draft, ...patch })
  const checked = typeof check === "object" && check.status === "checked" ? check : undefined
  /** What search engines will see once the form is saved, as Shopify's own listing previews show edits before saving. */
  const preview = factsFrom(draft, facts, shop.currencyCode)

  async function save() {
    if (!draft || !loaded) {
      return
    }
    setAttempted(true)
    if (Object.keys(draftErrors(draft)).length > 0) {
      api.toast.show(t("fixFields"), { isError: true })
      return
    }
    setSaving(true)
    try {
      const stored = await syncStoreFacts(api.query, factsFrom(draft, loaded.facts, loaded.shop.currencyCode))
      setLoaded({ ...loaded, facts: stored })
      setDraft(draftFrom(stored))
      setAttempted(false)
    } catch {
      api.toast.show(t("saveFailed"), { isError: true })
    } finally {
      setSaving(false)
    }
  }

  function discard() {
    if (loaded) {
      setDraft(draftFrom(loaded.facts))
      setAttempted(false)
    }
  }

  const embedLink = embedEditorLink(api.appId)
  const themeName = checked?.theme
  const vacation = shop.vacation
  const closureSpans = [...draft.closures, ...(vacation ? [vacation] : [])]

  return (
    <s-page heading={t("heading")}>
      <ui-save-bar id={saveBarId}>
        <button {...saveBarAttributes(saving)} onClick={() => void save()}>
          {t("save")}
        </button>
        <button onClick={discard}>{t("discard")}</button>
      </ui-save-bar>

      <Banners t={t} check={checked} themeName={themeName} embedLink={embedLink} onShowCode={setCode} />

      <StoreDetails t={t} shop={shop} seen={storeSeen(checked)} visitable={draft.visitable} />

      <ReturnsSection
        api={api}
        t={t}
        returns={draft.returns}
        countries={shippingCountries(facts)}
        error={error}
        onChange={(returns) => update({ returns })}
        onEditCountries={opened}
      />

      <ShippingSection
        api={api}
        t={t}
        draft={draft}
        zones={facts.shipping?.zones ?? []}
        fulfillmentDays={facts.shipping?.fulfillmentDays}
        timeZone={shop.timeZone}
        error={error}
        onChange={update}
      />

      <s-section heading={t("closures.heading")}>
        <s-stack gap="base">
          <s-stack direction="inline" justifyContent="space-between" alignItems="start" gap="base">
            <s-paragraph color="subdued">{t("closures.intro")}</s-paragraph>
            <s-button
              icon="plus"
              commandFor={dialogIds.closure}
              command="--show"
              onClick={() => {
                setEditingClosure(undefined)
                opened()
              }}
            >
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
                  onEdit={() => {
                    setEditingClosure(index)
                    opened()
                  }}
                  onDelete={() => update({ closures: draft.closures.filter((_, other) => other !== index) })}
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
      </s-section>

      <SupportSection
        api={api}
        t={t}
        draft={draft}
        error={error}
        onChange={update}
        onAddContact={() => {
          setEditingContact(undefined)
          opened()
        }}
        onEditContact={(index) => {
          setEditingContact(index)
          opened()
        }}
      />

      <HoursSection api={api} t={t} draft={draft} error={error} onChange={update} />

      <s-stack slot="aside" gap="base">
        <EmbedCard
          t={t}
          check={check}
          themeName={themeName}
          shopUrl={shop.url}
          dirty={dirty}
          embedLink={embedLink}
          onShowCode={setCode}
        />
        <IssuesCard api={api} timeZone={shop.timeZone} />
        <s-section heading={t("summary.heading")}>
          <s-stack gap="base">
            {summaryLines(api.i18n, preview, shop, storeSeen(checked)).map(({ icon, text }) => (
              <s-grid key={icon} gridTemplateColumns="auto 1fr" gap="small-200" alignItems="start">
                <s-icon type={icon as "store"} tone="neutral" />
                <s-text>{text}</s-text>
              </s-grid>
            ))}
            <s-paragraph color="subdued">{t("summary.note")}</s-paragraph>
          </s-stack>
        </s-section>
      </s-stack>

      <CountriesDialog
        api={api}
        session={session}
        zones={facts.shipping?.zones ?? []}
        chosen={draft.returns?.countries ?? []}
        onDone={(countries) => draft.returns && update({ returns: { ...draft.returns, countries } })}
      />
      <ClosureDialog
        api={api}
        session={session}
        closure={editingClosure === undefined ? undefined : draft.closures[editingClosure]}
        shippingDays={draft.shippingDays}
        closures={closureSpans.filter((_, index) => index !== editingClosure)}
        onDone={(closure: Closure) => {
          const closures =
            editingClosure === undefined
              ? [...draft.closures, closure]
              : draft.closures.map((other, index) => (index === editingClosure ? closure : other))
          update({ closures: closures.sort((a, b) => (a.startsOn < b.startsOn ? -1 : 1)) })
        }}
      />
      <ContactDialog
        api={api}
        session={session}
        contact={editingContact === undefined ? undefined : draft.contacts[editingContact]}
        onDone={(contact: Contact) =>
          update({
            contacts:
              editingContact === undefined
                ? [...draft.contacts, contact]
                : draft.contacts.map((other, index) => (index === editingContact ? contact : other))
          })
        }
      />
      <CodeDialog api={api} heading={code?.heading ?? ""} code={code?.code ?? ""} />
    </s-page>
  )
}

function Banners({
  t,
  check,
  themeName,
  embedLink,
  onShowCode
}: {
  t: Translate
  check: Extract<StorefrontCheck, { status: "checked" }> | undefined
  themeName: string | undefined
  embedLink: string
  onShowCode(code: { heading: string; code: string }): void
}) {
  if (!check) {
    return null
  }
  const { home, product } = check
  let conflict: { heading: string; body: string; code: string } | undefined
  if (home && product) {
    conflict = {
      heading: t("banners.both.heading"),
      body: t("banners.both.body"),
      code: `${home.code}\n\n${product.code}`
    }
  } else if (home) {
    conflict = {
      heading: t("banners.home.heading"),
      body:
        home.returnDays === undefined
          ? t("banners.home.body")
          : t("banners.home.bodyWithDays", { count: home.returnDays }),
      code: home.code
    }
  } else if (product) {
    let kind = "shipping"
    if (product.returns) {
      kind = product.shipping ? "both" : "returns"
    }
    conflict = {
      heading: t(`banners.product.${kind}Heading`),
      body:
        kind === "returns" && product.returnDays !== undefined
          ? t("banners.product.returnsBodyWithDays", { count: product.returnDays })
          : t(`banners.product.${kind}Body`),
      code: product.code
    }
  }
  return (
    <>
      {check.embed ? null : (
        <s-banner tone="critical" heading={t("banners.embedOff.heading")}>
          {themeName ? t("banners.embedOff.body", { theme: themeName }) : t("banners.embedOff.bodyNoTheme")}
          <s-button slot="secondary-actions" href={embedLink}>
            {t("embed.turnOn")}
          </s-button>
        </s-banner>
      )}
      {conflict ? (
        <s-banner tone="warning" heading={conflict.heading}>
          {conflict.body}
          <s-button
            slot="secondary-actions"
            commandFor={dialogIds.code}
            command="--show"
            onClick={() => onShowCode({ heading: t("code.conflictHeading"), code: conflict.code })}
          >
            {t("banners.viewCode")}
          </s-button>
        </s-banner>
      ) : null}
    </>
  )
}

function DetailRow({
  icon,
  heading,
  body,
  action,
  first
}: {
  icon: string
  heading: string
  body: string
  action: { href: string; label: string }
  first?: boolean
}) {
  return (
    <s-box padding="small-100 base" borderStyle={first ? "none" : "solid none none none"} border="base">
      {/* Columns, not a wrapping row, so the icon and the link stay beside the text on a phone. */}
      <s-grid gridTemplateColumns="auto 1fr auto" gap="small-200 base" alignItems="center">
        <s-icon type={icon as "store"} tone="neutral" />
        <s-stack gap="none">
          <s-text type="strong">{heading}</s-text>
          <s-text color="subdued">{body}</s-text>
        </s-stack>
        <s-link href={action.href}>{action.label}</s-link>
      </s-grid>
    </s-box>
  )
}

function StoreDetails({
  t,
  shop,
  seen,
  visitable
}: {
  t: Translate
  shop: ShopDetails
  seen: StoreSeen
  visitable: boolean
}) {
  let brandBody = t("store.brand")
  if (seen.logo && seen.socialProfiles) {
    brandBody = t("store.brandLogoSocial", { count: seen.socialProfiles })
  } else if (seen.logo) {
    brandBody = t("store.brandLogo")
  }
  const hasRefundPolicy = shop.policies.includes("REFUND_POLICY")
  return (
    <s-section heading={t("store.heading")}>
      <s-stack gap="base">
        <s-paragraph color="subdued">{t("store.intro")}</s-paragraph>
        <s-box border="base" borderRadius="base">
          <DetailRow
            first
            icon="store"
            heading={shop.name}
            body={brandBody}
            action={{ href: "shopify://admin/settings/brand", label: t("store.brandLink") }}
          />
          <DetailRow
            icon="email"
            heading={shop.email || t("store.noEmail")}
            body={shop.address.phone ? t("store.phone", { phone: shop.address.phone }) : t("store.noPhone")}
            action={{ href: "shopify://admin/settings/general", label: t("store.generalLink") }}
          />
          <DetailRow
            icon="note"
            heading={hasRefundPolicy ? t("store.refundPolicy") : t("store.noRefundPolicy")}
            body={hasRefundPolicy ? t("store.refundPolicyBody") : t("store.noRefundPolicyBody")}
            action={{ href: "shopify://admin/settings/legal", label: t("store.policiesLink") }}
          />
          {shop.address.lines.length > 0 ? (
            <DetailRow
              icon="location"
              heading={shop.address.lines.join(", ")}
              body={visitable ? t("store.addressSeen") : t("store.addressPrivate")}
              action={{ href: "shopify://admin/settings/general", label: t("store.generalLink") }}
            />
          ) : null}
        </s-box>
      </s-stack>
    </s-section>
  )
}

const pick = <T extends string>(values: readonly T[], value: string): T | undefined =>
  values.find((one) => one === value)

function ReturnsSection({
  api,
  t,
  returns,
  countries,
  error,
  onChange,
  onEditCountries
}: {
  api: AdminApi
  t: Translate
  returns: ReturnsDraft | undefined
  countries: string[]
  error(field: string): string | undefined
  onChange(returns: ReturnsDraft): void
  onEditCountries(): void
}) {
  const intro = (
    <s-stack gap="small-200">
      <s-paragraph color="subdued">{t("returns.intro")}</s-paragraph>
      <s-paragraph color="subdued">
        {t("returns.copy")} <s-link href="shopify://admin/settings/legal">{t("returns.rulesLink")}</s-link>
      </s-paragraph>
    </s-stack>
  )
  if (!returns) {
    return (
      <s-section heading={t("returns.heading")}>
        <s-stack gap="base">
          {intro}
          <s-box>
            <s-button onClick={() => onChange(newReturns(countries))}>{t("returns.add")}</s-button>
          </s-box>
        </s-stack>
      </s-section>
    )
  }
  const set = (patch: Partial<ReturnsDraft>) => onChange({ ...returns, ...patch })
  const accepts = returns.window !== "none"
  const manyCountries = countries.length > maxReturnCountries
  return (
    <s-section heading={t("returns.heading")}>
      <s-stack gap="base">
        {intro}
        <FieldPair>
          <s-select
            label={t("returns.accept")}
            value={returns.window}
            onChange={(event) =>
              set({ window: pick(["days", "unlimited", "none"], event.currentTarget.value) ?? "days" })
            }
          >
            <s-option value="days">{t("returns.windows.days")}</s-option>
            <s-option value="unlimited">{t("returns.windows.unlimited")}</s-option>
            <s-option value="none">{t("returns.windows.none")}</s-option>
          </s-select>
          {returns.window === "days" ? (
            <s-number-field
              label={t("returns.window")}
              value={returns.days}
              min={1}
              max={365}
              step={1}
              inputMode="numeric"
              suffix={t("days")}
              details={t("returns.windowDetails")}
              error={error("returns.days")}
              onInput={(event) => set({ days: event.currentTarget.value })}
            />
          ) : null}
        </FieldPair>
        {accepts ? (
          <>
            <s-stack gap="small-200">
              <s-text type="strong">{t("returns.countries")}</s-text>
              <s-stack direction="inline" justifyContent="space-between" alignItems="center" gap="base">
                <s-text>
                  {returns.countries.length > 0
                    ? countriesLabel(api.i18n, returns.countries)
                    : t("returns.noCountries")}
                </s-text>
                <s-button commandFor={dialogIds.countries} command="--show" onClick={onEditCountries}>
                  {t("actions.edit")}
                </s-button>
              </s-stack>
              {error("returns.countries") ? <s-text tone="critical">{error("returns.countries")}</s-text> : null}
              <s-text color="subdued">
                {manyCountries ? t("returns.countriesDetailsMany") : t("returns.countriesDetails")}
              </s-text>
            </s-stack>
            <InlineChoices<ReturnMethod>
              label={t("returns.methods")}
              options={[
                { value: "mail", label: t("returns.methodOptions.mail") },
                { value: "inStore", label: t("returns.methodOptions.inStore") },
                { value: "kiosk", label: t("returns.methodOptions.kiosk") }
              ]}
              values={returns.methods}
              error={error("returns.methods")}
              onChange={(methods) => set({ methods })}
            />
            <FieldPair>
              <s-select
                label={t("returns.shipping")}
                value={returns.fee}
                onChange={(event) =>
                  set({ fee: pick(["free", "flat", "customer"], event.currentTarget.value) ?? "customer" })
                }
              >
                <s-option value="free">{t("returns.fees.free")}</s-option>
                <s-option value="flat">{t("returns.fees.flat")}</s-option>
                <s-option value="customer">{t("returns.fees.customer")}</s-option>
              </s-select>
              <s-select
                label={t("returns.label")}
                value={returns.label}
                onChange={(event) =>
                  set({ label: pick(["print", "inBox", "customer"], event.currentTarget.value) ?? "customer" })
                }
              >
                <s-option value="print">{t("returns.labels.print")}</s-option>
                <s-option value="inBox">{t("returns.labels.inBox")}</s-option>
                <s-option value="customer">{t("returns.labels.customer")}</s-option>
              </s-select>
            </FieldPair>
            {returns.fee === "flat" ? (
              <s-money-field
                label={t("returns.flatFee")}
                value={returns.flatFee}
                min={0}
                error={error("returns.flatFee")}
                onInput={(event) => set({ flatFee: event.currentTarget.value })}
              />
            ) : null}
            <s-checkbox
              label={t("returns.defectsFree")}
              checked={returns.defectsFree}
              onChange={(event) => set({ defectsFree: event.currentTarget.checked })}
            />
            <s-number-field
              label={t("returns.restocking")}
              value={returns.restocking}
              min={1}
              max={100}
              step={1}
              inputMode="numeric"
              suffix="%"
              details={t("returns.restockingDetails")}
              error={error("returns.restocking")}
              onInput={(event) => set({ restocking: event.currentTarget.value })}
            />
            <InlineChoices<RefundType>
              label={t("returns.refunds")}
              options={[
                { value: "full", label: t("returns.refundOptions.full") },
                { value: "exchange", label: t("returns.refundOptions.exchange") },
                { value: "storeCredit", label: t("returns.refundOptions.storeCredit") }
              ]}
              values={returns.refunds}
              error={error("returns.refunds")}
              onChange={(refunds) => set({ refunds })}
            />
            <InlineChoices<ItemCondition>
              label={t("returns.conditions")}
              options={[
                { value: "new", label: t("returns.conditionOptions.new") },
                { value: "used", label: t("returns.conditionOptions.used") },
                { value: "damaged", label: t("returns.conditionOptions.damaged") }
              ]}
              values={returns.conditions}
              details={t("returns.conditionsDetails")}
              onChange={(conditions) => set({ conditions })}
            />
          </>
        ) : null}
      </s-stack>
    </s-section>
  )
}

function ShippingSection({
  api,
  t,
  draft,
  zones,
  fulfillmentDays,
  timeZone,
  error,
  onChange
}: {
  api: AdminApi
  t: Translate
  draft: Draft
  zones: Zone[]
  fulfillmentDays: number | undefined
  timeZone: string
  error(field: string): string | undefined
  onChange(patch: Partial<Draft>): void
}) {
  return (
    <s-section heading={t("shipping.heading")}>
      <s-stack gap="base">
        <s-paragraph color="subdued">{t("shipping.intro")}</s-paragraph>
        <FieldPair>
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
        </FieldPair>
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
        {zones.length > 0 ? (
          <s-stack gap="small-200">
            <s-stack direction="inline" justifyContent="space-between" gap="base">
              <s-text type="strong">{t("shipping.zones")}</s-text>
              <s-text color="subdued">{t("shipping.transit")}</s-text>
            </s-stack>
            <s-query-container>
              <s-box border="base" borderRadius="base">
                {zones.map((zone, index) => {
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
                          <s-text color="subdued">{countriesLabel(api.i18n, zone.countries)}</s-text>
                          <s-text color="subdued">{ratesLabel(api.i18n, zone)}</s-text>
                        </s-stack>
                        <s-stack gap="small-200">
                          <s-stack direction="inline" gap="small-200" alignItems="center">
                            <s-box inlineSize="72px">
                              <s-number-field
                                label={t("shipping.fastest", { zone: zone.name })}
                                labelAccessibilityVisibility="exclusive"
                                value={transit.min}
                                min={0}
                                max={99}
                                step={1}
                                inputMode="numeric"
                                onInput={(event) => setTransit({ min: event.currentTarget.value })}
                              />
                            </s-box>
                            <s-text>{t("to")}</s-text>
                            <s-box inlineSize="112px">
                              <s-number-field
                                label={t("shipping.slowest", { zone: zone.name })}
                                labelAccessibilityVisibility="exclusive"
                                value={transit.max}
                                min={0}
                                max={99}
                                step={1}
                                inputMode="numeric"
                                suffix={t("days")}
                                onInput={(event) => setTransit({ max: event.currentTarget.value })}
                              />
                            </s-box>
                          </s-stack>
                          {error(`transit.${zone.id}`) ? (
                            <s-text tone="critical">{error(`transit.${zone.id}`)}</s-text>
                          ) : null}
                        </s-stack>
                      </s-grid>
                    </s-box>
                  )
                })}
              </s-box>
            </s-query-container>
            <s-text color="subdued">{t("shipping.zonesDetails")}</s-text>
          </s-stack>
        ) : (
          <s-paragraph color="subdued">{t("shipping.noZones")}</s-paragraph>
        )}
      </s-stack>
    </s-section>
  )
}

function ListRow({
  icon,
  heading,
  lines,
  first,
  menuId,
  menuLabel,
  editLabel,
  deleteLabel,
  editDialog,
  onEdit,
  onDelete,
  link
}: {
  icon: string
  heading: string
  lines: (string | undefined)[]
  first: boolean
  menuId?: string
  menuLabel?: string
  editLabel?: string
  deleteLabel?: string
  editDialog?: string
  onEdit?(): void
  onDelete?(): void
  link?: { href: string; label: string }
}) {
  return (
    <s-box padding="small-100 base" border="base" borderStyle={first ? "none" : "solid none none none"}>
      <s-stack direction="inline" justifyContent="space-between" alignItems="start" gap="base">
        <s-stack direction="inline" gap="small-200" alignItems="start">
          <s-icon type={icon as "calendar"} tone="neutral" />
          <s-stack gap="none">
            <s-text type="strong">{heading}</s-text>
            {lines
              .filter((line) => line)
              .map((line) => (
                <s-text key={line} color="subdued">
                  {line}
                </s-text>
              ))}
          </s-stack>
        </s-stack>
        {link ? <s-link href={link.href}>{link.label}</s-link> : null}
        {menuId ? (
          <>
            <s-button variant="tertiary" icon="menu-horizontal" commandFor={menuId} accessibilityLabel={menuLabel} />
            <s-menu id={menuId} accessibilityLabel={menuLabel}>
              <s-button icon="edit" commandFor={editDialog} command="--show" onClick={onEdit}>
                {editLabel}
              </s-button>
              <s-button icon="delete" tone="critical" onClick={onDelete}>
                {deleteLabel}
              </s-button>
            </s-menu>
          </>
        ) : null}
      </s-stack>
    </s-box>
  )
}

function SupportSection({
  api,
  t,
  draft,
  error,
  onChange,
  onAddContact,
  onEditContact
}: {
  api: AdminApi
  t: Translate
  draft: Draft
  error(field: string): string | undefined
  onChange(patch: Partial<Draft>): void
  onAddContact(): void
  onEditContact(index: number): void
}) {
  const hoursLine = (contact: Contact) =>
    contact.hours && contact.hours.length > 0
      ? t("contacts.hours", {
          days: daysLabel(
            api.i18n,
            contact.hours.map(({ day }) => day)
          ),
          opens: timeLabel(api.i18n, contact.hours[0].opens),
          closes: timeLabel(api.i18n, contact.hours[0].closes)
        })
      : t("hours.anyTime")
  return (
    <s-section heading={t("support.heading")}>
      <s-stack gap="base">
        <s-paragraph color="subdued">{t("support.intro")}</s-paragraph>
        <WeeklyHoursFields
          api={api}
          label={t("support.hours")}
          hours={draft.support}
          details={t("support.hoursDetails")}
          error={error("support")}
          onChange={(support) => onChange({ support })}
        />
        <s-stack gap="small-200">
          <s-text type="strong">{t("contacts.heading")}</s-text>
          {draft.contacts.length > 0 ? (
            <s-box border="base" borderRadius="base">
              {draft.contacts.map((contact, index) => {
                const type = t(`contactTypes.${contact.type}`)
                return (
                  <ListRow
                    key={`${contact.type}-${contact.email ?? contact.phone}`}
                    icon="chat"
                    first={index === 0}
                    heading={contact.name ?? type}
                    lines={[[type, contact.email ?? contact.phone].filter(Boolean).join(", "), hoursLine(contact)]}
                    menuId={`contact-${index}`}
                    menuLabel={t("contacts.actions", { name: contact.name ?? type })}
                    editLabel={t("actions.edit")}
                    deleteLabel={t("actions.delete")}
                    editDialog={dialogIds.contact}
                    onEdit={() => onEditContact(index)}
                    onDelete={() => onChange({ contacts: draft.contacts.filter((_, other) => other !== index) })}
                  />
                )
              })}
            </s-box>
          ) : null}
          <s-box>
            <s-button icon="plus" commandFor={dialogIds.contact} command="--show" onClick={onAddContact}>
              {t("contacts.add")}
            </s-button>
          </s-box>
        </s-stack>
      </s-stack>
    </s-section>
  )
}

function HoursSection({
  api,
  t,
  draft,
  error,
  onChange
}: {
  api: AdminApi
  t: Translate
  draft: Draft
  error(field: string): string | undefined
  onChange(patch: Partial<Draft>): void
}) {
  const setDay = (day: Weekday, patch: Partial<DayHours>) =>
    onChange({ hours: draft.hours.map((one) => (one.day === day ? { ...one, ...patch } : one)) })
  return (
    <s-section heading={t("hours.heading")}>
      <s-stack gap="base">
        <s-paragraph color="subdued">{t("hours.intro")}</s-paragraph>
        <s-checkbox
          label={t("hours.visitable")}
          details={t("hours.visitableDetails")}
          checked={draft.visitable}
          onChange={(event) => onChange({ visitable: event.currentTarget.checked })}
        />
        {draft.visitable ? (
          <s-query-container>
            <s-stack gap="small-200">
              {draft.hours.map(({ day, open, opens, closes }) => {
                const name = api.i18n.formatDate(new Date(Date.UTC(2024, 0, 1 + weekdays.indexOf(day))), {
                  weekday: "long",
                  timeZone: "UTC"
                })
                return (
                  <s-grid
                    key={day}
                    gridTemplateColumns="@container (inline-size <= 400px) 1fr, 140px 1fr"
                    gap="small-200 base"
                    alignItems="center"
                  >
                    <s-checkbox
                      label={name}
                      checked={open}
                      onChange={(event) => setDay(day, { open: event.currentTarget.checked })}
                    />
                    {open ? (
                      <s-stack gap="small-200">
                        <TimeRange
                          api={api}
                          label={name}
                          opens={opens}
                          closes={closes}
                          onChange={(times) => setDay(day, times)}
                        />
                        {error(`hours.${day}`) ? <s-text tone="critical">{error(`hours.${day}`)}</s-text> : null}
                      </s-stack>
                    ) : (
                      <s-text color="subdued">{t("hours.closed")}</s-text>
                    )}
                  </s-grid>
                )
              })}
              {error("hours") ? <s-text tone="critical">{error("hours")}</s-text> : null}
            </s-stack>
          </s-query-container>
        ) : null}
      </s-stack>
    </s-section>
  )
}

function EmbedCard({
  t,
  check,
  themeName,
  shopUrl,
  dirty,
  embedLink,
  onShowCode
}: {
  t: Translate
  check: StorefrontCheck | "failed" | undefined
  themeName: string | undefined
  shopUrl: string
  dirty: boolean
  embedLink: string
  onShowCode(code: { heading: string; code: string }): void
}) {
  const checked = typeof check === "object" && check.status === "checked" ? check : undefined
  let badge: { tone: "success" | "neutral"; label: string } | undefined
  let body = t("embed.checking")
  if (checked?.embed) {
    badge = { tone: "success", label: t("embed.on") }
    body = themeName ? t("embed.onBody", { theme: themeName }) : t("embed.onBodyNoTheme")
  } else if (checked) {
    badge = { tone: "neutral", label: t("embed.off") }
    body = t("embed.offBody")
  } else if (check === "failed" || (typeof check === "object" && check.status === "unreachable")) {
    body = t("embed.unreachable")
  } else if (typeof check === "object" && check.status === "password") {
    body = t("embed.password")
  }
  const testUrl = `https://search.google.com/test/rich-results?url=${encodeURIComponent(shopUrl)}`
  let action = (
    <s-button icon="external" href={testUrl} target="_blank">
      {t("embed.test")}
    </s-button>
  )
  if (checked && !checked.embed) {
    action = <s-button href={embedLink}>{t("embed.turnOn")}</s-button>
  } else if (typeof check === "object" && check.status === "password") {
    // Google can't read a store behind a password either, so the theme editor is the place to look.
    action = <s-button href={embedLink}>{t("embed.checkInEditor")}</s-button>
  }
  const embedCode = checked?.embed
  return (
    <s-section>
      <s-stack gap="base">
        <s-stack direction="inline" justifyContent="space-between" alignItems="center">
          <s-heading>{t("embed.heading")}</s-heading>
          {badge ? <s-badge tone={badge.tone}>{badge.label}</s-badge> : null}
        </s-stack>
        <s-paragraph>{body}</s-paragraph>
        <s-stack direction="inline" gap="small-200">
          {action}
          {embedCode ? (
            <s-button
              icon="code"
              commandFor={dialogIds.code}
              command="--show"
              onClick={() => onShowCode({ heading: t("code.embedHeading"), code: embedCode })}
            >
              {t("embed.viewCode")}
            </s-button>
          ) : null}
        </s-stack>
        {dirty && checked?.embed ? <s-text color="subdued">{t("embed.saveFirst")}</s-text> : null}
      </s-stack>
    </s-section>
  )
}
