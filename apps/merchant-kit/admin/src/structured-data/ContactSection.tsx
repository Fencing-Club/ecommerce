import { type Contact, type Weekday, weekdays } from "../../../shared/storeFacts"
import type { Translate } from "../../../shared/translate"
import { type AdminApi } from "../adminApi"
import { type Draft, type DayHours } from "./factsForm"
import { dialogIds } from "./StructuredDataDialogs"
import { TimeRange, WeeklyHoursFields, ListRow } from "./StructuredDataFields"
import { daysLabel, timeLabel } from "./summary"

export function SupportSection({
  askRemove,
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
  askRemove(name: string, apply: () => void): void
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
    <section className="sd-card">
      <s-stack gap="base">
        <h2>{t("support.heading")}</h2>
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
                    icon="person"
                    first={index === 0}
                    heading={contact.name ?? type}
                    lines={[[type, contact.email ?? contact.phone].filter(Boolean).join(", "), hoursLine(contact)]}
                    menuId={`contact-${index}`}
                    menuLabel={t("contacts.actions", { name: contact.name ?? type })}
                    editLabel={t("actions.edit")}
                    deleteLabel={t("actions.delete")}
                    editDialog={dialogIds.contact}
                    onEdit={() => onEditContact(index)}
                    onDelete={() =>
                      askRemove(contact.name ?? type, () =>
                        onChange({ contacts: draft.contacts.filter((_, other) => other !== index) })
                      )
                    }
                  />
                )
              })}
            </s-box>
          ) : null}
          <s-box>
            <s-button commandFor={dialogIds.contact} command="--show" onClick={onAddContact} icon="person-add">
              {t("contacts.add")}
            </s-button>
          </s-box>
        </s-stack>
      </s-stack>
    </section>
  )
}

export function HoursSection({
  address,
  api,
  t,
  draft,
  error,
  onChange
}: {
  address: string
  api: AdminApi
  t: Translate
  draft: Draft
  error(field: string): string | undefined
  onChange(patch: Partial<Draft>): void
}) {
  const setDay = (day: Weekday, patch: Partial<DayHours>) =>
    onChange({ hours: draft.hours.map((one) => (one.day === day ? { ...one, ...patch } : one)) })
  return (
    <section className="sd-card">
      <s-stack gap="base">
        <h2>{t("hours.heading")}</h2>
        <s-paragraph color="subdued">{t("hours.intro")}</s-paragraph>
        <s-checkbox
          data-invalid-fact={error("hours") ? "" : undefined}
          label={t("hours.visitable")}
          details={t("hours.visitableDetails", { address })}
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
                          invalid={!!error(`hours.${day}`)}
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
    </section>
  )
}
