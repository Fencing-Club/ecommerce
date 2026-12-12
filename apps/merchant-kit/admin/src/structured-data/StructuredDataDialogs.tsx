// The Structured data page's dialogs: return countries, a closure, a contact, and markup to read. Each takes a
// `session` number, which the page bumps as it opens the dialog, so the form inside starts again from what it was given.
import { useRef, useState } from "preact/hooks"
import {
  type Closure,
  type Contact,
  contactTypes,
  maxReturnCountries,
  type Weekday,
  type Zone
} from "../../../shared/storeFacts"
import type { AdminApi } from "../adminApi"
import {
  closureErrors,
  contactDraft,
  contactErrors,
  contactFrom,
  type ContactDraft,
  type FieldErrors,
  nextShipDay
} from "./factsForm"
import { WeeklyHoursFields } from "./StructuredDataFields"
import { dateLabel } from "./summary"

export const dialogIds = {
  countries: "return-countries",
  closure: "closure",
  contact: "contact",
  code: "markup-code"
} as const

type Translate = (name: string, options?: Record<string, string | number>) => string
type Modal = HTMLElementTagNameMap["s-modal"]

const translator =
  (api: AdminApi): Translate =>
  (name, options) =>
    api.i18n.translate(`structuredData.${name}`, options)

/** Codes that name a region of the world rather than a country customers ship from. */
const notCountries = new Set(["EU", "EZ", "UN", "QO", "XA", "XB", "ZZ", "CP", "DG", "EA", "IC"])

/** Every country and region the admin user's language names, by its ISO 3166-1 alpha-2 code. */
function allCountries(api: AdminApi) {
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
  const codes = [...letters].flatMap((first) => [...letters].map((second) => `${first}${second}`))
  const names = new Intl.DisplayNames(undefined, { type: "region", fallback: "none" })
  return codes
    .filter((code) => !notCountries.has(code) && names.of(code) !== undefined)
    .map((code) => ({ code, name: api.i18n.formatCountry(code) }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

function CountriesForm({
  api,
  zones,
  chosen,
  onDone,
  hide
}: {
  api: AdminApi
  zones: readonly Zone[]
  chosen: readonly string[]
  onDone(countries: string[]): void
  hide(): void
}) {
  const t = translator(api)
  const [picked, setPicked] = useState<string[]>([...chosen])
  const [search, setSearch] = useState("")
  const [countries] = useState(() => allCountries(api))

  const toggle = (codes: readonly string[], on: boolean) =>
    setPicked((current) =>
      on ? [...new Set([...current, ...codes])] : current.filter((code) => !codes.includes(code))
    )
  const shipped = new Set(zones.flatMap((zone) => zone.countries))
  const others = picked.filter((code) => !shipped.has(code))
  const query = search.trim().toLocaleLowerCase()
  const matches = query
    ? countries.filter(
        ({ name, code }) => name.toLocaleLowerCase().includes(query) || code.toLocaleLowerCase() === query
      )
    : []
  const tooMany = picked.length > maxReturnCountries

  const countryBox = (code: string) => (
    <s-checkbox
      key={code}
      label={api.i18n.formatCountry(code)}
      checked={picked.includes(code)}
      onChange={(event) => toggle([code], event.currentTarget.checked)}
    />
  )

  return (
    <>
      <s-stack gap="base">
        <s-search-field
          label={t("countries.search")}
          labelAccessibilityVisibility="exclusive"
          placeholder={t("countries.search")}
          value={search}
          onInput={(event) => setSearch(event.currentTarget.value)}
        />
        {query ? (
          <s-stack gap="small-200">
            {matches.length > 0 ? (
              matches.slice(0, 50).map(({ code }) => countryBox(code))
            ) : (
              <s-text color="subdued">{t("countries.noMatches")}</s-text>
            )}
          </s-stack>
        ) : (
          <>
            {zones.length > 0 ? (
              <s-stack gap="small-200">
                <s-text type="strong">{t("countries.shipped")}</s-text>
                {zones.map((zone) => {
                  const count = zone.countries.filter((code) => picked.includes(code)).length
                  return (
                    <s-stack key={zone.id} gap="small-200">
                      <s-checkbox
                        label={zone.name}
                        checked={count === zone.countries.length}
                        indeterminate={count > 0 && count < zone.countries.length}
                        details={
                          zone.countries.length <= 2
                            ? api.i18n.formatList(zone.countries.map((code) => api.i18n.formatCountry(code)))
                            : t("countries.zoneChosen", { count: zone.countries.length, chosen: count })
                        }
                        onChange={(event) => toggle(zone.countries, event.currentTarget.checked)}
                      />
                      {zone.countries.length > 1 ? (
                        <s-box paddingInlineStart="large-100">
                          <s-stack gap="small-200">{zone.countries.map(countryBox)}</s-stack>
                        </s-box>
                      ) : null}
                    </s-stack>
                  )
                })}
              </s-stack>
            ) : null}
            {others.length > 0 ? (
              <s-stack gap="small-200">
                <s-text type="strong">{t("countries.others")}</s-text>
                {others.map(countryBox)}
              </s-stack>
            ) : null}
          </>
        )}
        <s-text tone={tooMany ? "critical" : undefined} color={tooMany ? undefined : "subdued"}>
          {tooMany
            ? t("countries.tooMany", { max: maxReturnCountries })
            : t("countries.limit", { max: maxReturnCountries, count: picked.length })}
        </s-text>
      </s-stack>
      <s-button
        slot="primary-action"
        variant="primary"
        disabled={tooMany}
        onClick={() => {
          onDone(picked)
          hide()
        }}
      >
        {t("actions.done")}
      </s-button>
      <s-button slot="secondary-actions" commandFor={dialogIds.countries} command="--hide">
        {t("actions.cancel")}
      </s-button>
    </>
  )
}

const blankClosure: Closure = { name: "", startsOn: "", endsOn: "" }

function ClosureForm({
  api,
  closure,
  shippingDays,
  closures,
  onDone,
  hide
}: {
  api: AdminApi
  /** The closure to edit, or undefined to add one. */
  closure: Closure | undefined
  shippingDays: readonly Weekday[]
  /** The other closures, which the next dispatch day skips. */
  closures: readonly Pick<Closure, "startsOn" | "endsOn">[]
  onDone(closure: Closure): void
  hide(): void
}) {
  const t = translator(api)
  const [draft, setDraft] = useState<Closure>(closure ?? blankClosure)
  const [errors, setErrors] = useState<FieldErrors>({})

  const error = (field: string) => (errors[field] ? t(errors[field]) : undefined)
  const next = draft.endsOn
    ? nextShipDay(
        draft.endsOn,
        shippingDays,
        closures.filter((other) => other.startsOn !== closure?.startsOn)
      )
    : undefined
  const setDate = draft.shipsOn !== undefined

  function done() {
    const found = closureErrors(draft)
    setErrors(found)
    if (Object.keys(found).length === 0) {
      onDone({ ...draft, name: draft.name.trim() })
      hide()
    }
  }

  return (
    <>
      <s-stack gap="base">
        <s-text-field
          label={t("closureDialog.name")}
          value={draft.name}
          error={error("name")}
          onInput={(event) => setDraft({ ...draft, name: event.currentTarget.value })}
        />
        <s-grid gridTemplateColumns="1fr 1fr" gap="base">
          <s-date-field
            label={t("closureDialog.starts")}
            value={draft.startsOn}
            error={error("startsOn")}
            onChange={(event) => {
              const startsOn = event.currentTarget.value
              setDraft({
                ...draft,
                startsOn,
                endsOn: draft.endsOn && draft.endsOn >= startsOn ? draft.endsOn : startsOn
              })
            }}
          />
          <s-date-field
            label={t("closureDialog.ends")}
            value={draft.endsOn}
            allow={draft.startsOn ? `${draft.startsOn}--` : undefined}
            error={error("endsOn")}
            onChange={(event) => setDraft({ ...draft, endsOn: event.currentTarget.value })}
          />
        </s-grid>
        <s-choice-list
          label={t("closureDialog.ships")}
          values={[setDate ? "set" : "next"]}
          onChange={(event) => {
            const [value] = event.currentTarget.values
            setDraft(value === "set" ? { ...draft, shipsOn: next ?? "" } : { ...draft, shipsOn: undefined })
          }}
        >
          <s-choice value="next">
            {next ? t("closureDialog.nextDay", { date: dateLabel(api.i18n, next) }) : t("closureDialog.nextDayUnknown")}
          </s-choice>
          <s-choice value="set">{t("closureDialog.setDate")}</s-choice>
        </s-choice-list>
        {setDate ? (
          <s-date-field
            label={t("closureDialog.shipsOn")}
            value={draft.shipsOn}
            allow={draft.endsOn ? `${draft.endsOn}--` : undefined}
            error={error("shipsOn")}
            onChange={(event) => setDraft({ ...draft, shipsOn: event.currentTarget.value })}
          />
        ) : null}
      </s-stack>
      <s-button slot="primary-action" variant="primary" onClick={done}>
        {closure ? t("actions.done") : t("closures.add")}
      </s-button>
      <s-button slot="secondary-actions" commandFor={dialogIds.closure} command="--hide">
        {t("actions.cancel")}
      </s-button>
    </>
  )
}

function ContactForm({
  api,
  contact,
  onDone,
  hide
}: {
  api: AdminApi
  /** The contact to edit, or undefined to add one. */
  contact: Contact | undefined
  onDone(contact: Contact): void
  hide(): void
}) {
  const t = translator(api)
  const [draft, setDraft] = useState<ContactDraft>(contactDraft(contact))
  const [errors, setErrors] = useState<FieldErrors>({})

  const error = (field: string) => (errors[field] ? t(errors[field]) : undefined)

  function done() {
    const found = contactErrors(draft)
    setErrors(found)
    if (Object.keys(found).length === 0) {
      onDone(contactFrom(draft))
      hide()
    }
  }

  return (
    <>
      <s-stack gap="base">
        <s-grid gridTemplateColumns="1fr 1fr" gap="base">
          <s-select
            label={t("contactDialog.type")}
            value={draft.type}
            onChange={(event) => {
              const type = contactTypes.find((one) => one === event.currentTarget.value)
              if (type) {
                setDraft({ ...draft, type })
              }
            }}
          >
            {contactTypes.map((type) => (
              <s-option key={type} value={type}>
                {t(`contactTypes.${type}`)}
              </s-option>
            ))}
          </s-select>
          <s-text-field
            label={t("contactDialog.name")}
            value={draft.name}
            details={t("contactDialog.nameDetails")}
            onInput={(event) => setDraft({ ...draft, name: event.currentTarget.value })}
          />
        </s-grid>
        <s-grid gridTemplateColumns="1fr 1fr" gap="base">
          <s-email-field
            label={t("contactDialog.email")}
            value={draft.email}
            error={error("email")}
            onInput={(event) => setDraft({ ...draft, email: event.currentTarget.value })}
          />
          <s-text-field
            label={t("contactDialog.phone")}
            value={draft.phone}
            details={t("contactDialog.phoneDetails")}
            error={error("phone")}
            onInput={(event) => setDraft({ ...draft, phone: event.currentTarget.value })}
          />
        </s-grid>
        <WeeklyHoursFields
          api={api}
          label={t("contactDialog.hours")}
          hours={draft.hours}
          error={error("hours")}
          onChange={(hours) => setDraft({ ...draft, hours })}
        />
      </s-stack>
      <s-button slot="primary-action" variant="primary" onClick={done}>
        {contact ? t("actions.done") : t("contacts.add")}
      </s-button>
      <s-button slot="secondary-actions" commandFor={dialogIds.contact} command="--hide">
        {t("actions.cancel")}
      </s-button>
    </>
  )
}

type DialogProps<Form extends (props: never) => unknown> = Omit<Parameters<Form>[0], "hide"> & { session: number }

export function CountriesDialog({ session, ...props }: DialogProps<typeof CountriesForm>) {
  const ref = useRef<Modal>(null)
  return (
    <s-modal id={dialogIds.countries} ref={ref} heading={translator(props.api)("countries.heading")}>
      <CountriesForm key={session} {...props} hide={() => ref.current?.hideOverlay()} />
    </s-modal>
  )
}

export function ClosureDialog({ session, ...props }: DialogProps<typeof ClosureForm>) {
  const t = translator(props.api)
  const ref = useRef<Modal>(null)
  return (
    <s-modal
      id={dialogIds.closure}
      ref={ref}
      heading={props.closure ? t("closureDialog.editHeading") : t("closureDialog.addHeading")}
    >
      <ClosureForm key={session} {...props} hide={() => ref.current?.hideOverlay()} />
    </s-modal>
  )
}

export function ContactDialog({ session, ...props }: DialogProps<typeof ContactForm>) {
  const t = translator(props.api)
  const ref = useRef<Modal>(null)
  return (
    <s-modal
      id={dialogIds.contact}
      ref={ref}
      heading={props.contact ? t("contactDialog.editHeading") : t("contactDialog.addHeading")}
    >
      <ContactForm key={session} {...props} hide={() => ref.current?.hideOverlay()} />
    </s-modal>
  )
}

/** Markup to read: what the embed adds, or other markup that describes the store too. */
export function CodeDialog({ api, heading, code }: { api: AdminApi; heading: string; code: string }) {
  const t = translator(api)
  return (
    <s-modal id={dialogIds.code} heading={heading} size="large">
      <s-box background="subdued" borderRadius="base" padding="base">
        <pre style={{ margin: 0, whiteSpace: "pre-wrap", overflowWrap: "anywhere", fontSize: "12px" }}>
          <code>{code}</code>
        </pre>
      </s-box>
      <s-button
        slot="primary-action"
        onClick={() => {
          void navigator.clipboard.writeText(code).then(() => api.toast.show(t("code.copied")))
        }}
      >
        {t("code.copy")}
      </s-button>
    </s-modal>
  )
}
