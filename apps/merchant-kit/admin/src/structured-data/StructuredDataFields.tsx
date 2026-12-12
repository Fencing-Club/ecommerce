// Fields the Structured data page and its dialogs share: checkboxes in a row, and opening and closing times.
import type { ComponentChildren } from "preact"
import { weekdays } from "../../../shared/storeFacts"
import type { AdminApi } from "../adminApi"
import { closingTimes, openingTimes, type WeeklyHours } from "./factsForm"
import { shortDayName, timeLabel } from "./summary"

const translator = (api: AdminApi) => (name: string, options?: Record<string, string | number>) =>
  api.i18n.translate(`structuredData.${name}`, options)

/** Two fields side by side, or one above the other where there's no room for both, as on a phone. */
export function FieldPair({ children }: { children: ComponentChildren }) {
  return (
    <s-query-container>
      <s-grid gridTemplateColumns="@container (inline-size <= 400px) 1fr, 1fr 1fr" gap="base">
        {children}
      </s-grid>
    </s-query-container>
  )
}

/** Checkboxes in a row, such as days of the week, under one label. */
export function InlineChoices<T extends string>({
  label,
  options,
  values,
  onChange,
  details,
  error
}: {
  label: string
  options: readonly { value: T; label: string }[]
  values: readonly T[]
  onChange(values: T[]): void
  details?: string
  error?: string
}) {
  return (
    <fieldset style={{ border: 0, margin: 0, padding: 0, minInlineSize: 0 }}>
      <legend style={{ padding: 0, marginBlockEnd: "8px" }}>
        <s-text type="strong">{label}</s-text>
      </legend>
      <s-stack gap="small-200">
        <s-stack direction="inline" gap="base">
          {options.map((option) => (
            <s-checkbox
              key={option.value}
              label={option.label}
              checked={values.includes(option.value)}
              onChange={(event) => {
                const on = event.currentTarget.checked
                const others = values.filter((value) => value !== option.value)
                onChange(
                  options
                    .map(({ value }) => value)
                    .filter((value) => (value === option.value ? on : others.includes(value)))
                )
              }}
            />
          ))}
        </s-stack>
        {error ? <s-text tone="critical">{error}</s-text> : null}
        {details ? <s-text color="subdued">{details}</s-text> : null}
      </s-stack>
    </fieldset>
  )
}

function TimeSelect({
  api,
  label,
  times,
  value,
  onChange
}: {
  api: AdminApi
  label: string
  times: readonly string[]
  value: string
  onChange(value: string): void
}) {
  return (
    <s-select
      label={label}
      labelAccessibilityVisibility="exclusive"
      value={value}
      onChange={(event) => onChange(event.currentTarget.value)}
    >
      {times.map((time) => (
        <s-option key={time} value={time}>
          {timeLabel(api.i18n, time)}
        </s-option>
      ))}
    </s-select>
  )
}

export function TimeRange({
  api,
  label,
  opens,
  closes,
  onChange
}: {
  api: AdminApi
  label: string
  opens: string
  closes: string
  onChange(times: { opens: string; closes: string }): void
}) {
  const t = translator(api)
  return (
    <s-stack direction="inline" gap="small-200" alignItems="center">
      <TimeSelect
        api={api}
        label={t("hours.opens", { day: label })}
        times={openingTimes}
        value={opens}
        onChange={(value) => onChange({ opens: value, closes })}
      />
      <s-text>{t("to")}</s-text>
      <TimeSelect
        api={api}
        label={t("hours.closes", { day: label })}
        times={closingTimes}
        value={closes}
        onChange={(value) => onChange({ opens, closes: value })}
      />
    </s-stack>
  )
}

export function WeeklyHoursFields({
  api,
  label,
  hours,
  details,
  error,
  onChange
}: {
  api: AdminApi
  label: string
  hours: WeeklyHours
  details?: string
  error?: string
  onChange(hours: WeeklyHours): void
}) {
  const t = translator(api)
  return (
    <s-stack gap="small-200">
      <s-select
        label={label}
        value={hours.set ? "set" : "any"}
        details={hours.set ? undefined : details}
        onChange={(event) => onChange({ ...hours, set: event.currentTarget.value === "set" })}
      >
        <s-option value="any">{t("hours.anyTime")}</s-option>
        <s-option value="set">{t("hours.set")}</s-option>
      </s-select>
      {hours.set ? (
        <>
          <InlineChoices
            label={t("hours.days")}
            options={weekdays.map((day) => ({ value: day, label: shortDayName(api.i18n, day) }))}
            values={hours.days}
            onChange={(days) => onChange({ ...hours, days })}
          />
          <TimeRange
            api={api}
            label={label}
            opens={hours.opens}
            closes={hours.closes}
            onChange={(times) => onChange({ ...hours, ...times })}
          />
          {error ? <s-text tone="critical">{error}</s-text> : null}
          {details ? <s-text color="subdued">{details}</s-text> : null}
        </>
      ) : null}
    </s-stack>
  )
}
