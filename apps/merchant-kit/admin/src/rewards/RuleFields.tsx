import { useEffect, useRef, useState } from "preact/hooks"
import { halfHours, type Format } from "./format"
import type { CustomersField, DatesField } from "./rewardsForm"

const matches = ["everyone", "any", "none"] as const

/** How many store tags the tags field suggests at once. */
const suggestionCount = 5

/**
 * Who a reward is for: Everyone, or customers with any or none of a list of tags. The tags field suggests the store's
 * customer tags and warns about a tag no customer has, since a typo would quietly change who gets the reward.
 */
export function CustomersFields({
  id,
  value,
  onChange,
  storeTags,
  tagsError,
  format: { t }
}: {
  id: string
  value: CustomersField
  onChange: (value: CustomersField) => void
  storeTags: readonly string[]
  tagsError?: string
  format: Format
}) {
  const [draft, setDraft] = useState("")
  const tagsField = useRef<HTMLElementTagNameMap["s-text-field"]>(null)
  const known = new Set(storeTags.map((tag) => tag.toLowerCase()))
  const typed = draft.trim().toLowerCase()
  const suggestions = storeTags
    .filter((tag) => !value.tags.includes(tag) && (typed === "" || tag.toLowerCase().includes(typed)))
    .slice(0, suggestionCount)
  const addTag = (tag: string) => {
    const clean = tag.trim()
    if (clean && !value.tags.some((each) => each.toLowerCase() === clean.toLowerCase())) {
      onChange({ ...value, tags: [...value.tags, clean] })
    }
    setDraft("")
  }
  // Enter or a comma adds the typed tag. The field takes no key handler of its own, so its key presses are read here.
  useEffect(() => {
    const field = tagsField.current
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Enter" || event.key === ",") {
        event.preventDefault()
        addTag(draft)
      }
    }
    field?.addEventListener("keydown", onKey)
    return () => field?.removeEventListener("keydown", onKey)
  })
  return (
    <s-stack gap="small-200">
      <s-grid gridTemplateColumns="@container (inline-size > 500px) 1fr 1fr, 1fr" gap="base">
        <s-select
          id={`${id}-customers`}
          label={t("rewards.customers.label")}
          value={value.match}
          onChange={(event) => {
            const match = matches.find((each) => each === event.currentTarget.value) ?? "everyone"
            onChange({ match, tags: match === "everyone" ? [] : value.tags })
          }}
        >
          {matches.map((match) => (
            <s-option key={match} value={match}>
              {t(`rewards.customers.${match}`)}
            </s-option>
          ))}
        </s-select>
        {value.match !== "everyone" && (
          <s-text-field
            ref={tagsField}
            id={`${id}-tags`}
            label={t("rewards.customers.tags")}
            details={t(value.match === "any" ? "rewards.customers.guestsOut" : "rewards.customers.guestsIn")}
            error={tagsError}
            value={draft}
            onInput={(event) => setDraft(event.currentTarget.value)}
            onBlur={() => addTag(draft)}
          />
        )}
      </s-grid>
      {value.match !== "everyone" && (
        <s-stack gap="small-200">
          {value.tags.length > 0 && (
            <s-stack direction="inline" gap="small-200">
              {value.tags.map((tag) => (
                <s-clickable-chip
                  key={tag}
                  removable
                  accessibilityLabel={t("rewards.customers.removeTag", { tag })}
                  onRemove={() => onChange({ ...value, tags: value.tags.filter((each) => each !== tag) })}
                >
                  {tag}
                </s-clickable-chip>
              ))}
            </s-stack>
          )}
          {value.tags
            .filter((tag) => !known.has(tag.toLowerCase()))
            .map((tag) => (
              <s-text key={tag} tone="caution">
                {t("rewards.customers.noSuchTag", { tag })}
              </s-text>
            ))}
          {suggestions.length > 0 && (
            <s-stack direction="inline" gap="small-200" alignItems="center">
              <s-text color="subdued">{t("rewards.customers.suggested")}</s-text>
              {suggestions.map((tag) => (
                <s-clickable-chip
                  key={tag}
                  accessibilityLabel={t("rewards.customers.addTag", { tag })}
                  onClick={() => addTag(tag)}
                >
                  {tag}
                </s-clickable-chip>
              ))}
            </s-stack>
          )}
        </s-stack>
      )}
    </s-stack>
  )
}

/** A reward's start and end, each a date and a time in the store's time zone, behind Set dates. */
export function DatesFields({
  id,
  value,
  onChange,
  error,
  format
}: {
  id: string
  value: DatesField
  onChange: (value: DatesField) => void
  error?: string
  format: Format
}) {
  const { t } = format
  const field = (part: "start" | "end") => (
    <s-stack gap="small-200">
      <s-text>{t(part === "start" ? "rewards.dates.starts" : "rewards.dates.ends")}</s-text>
      <s-grid gridTemplateColumns="1fr 1fr" gap="small-200">
        <s-date-field
          id={`${id}-${part}-date`}
          label={t(part === "start" ? "rewards.dates.startDate" : "rewards.dates.endDate")}
          labelAccessibilityVisibility="exclusive"
          value={part === "start" ? value.startDate : value.endDate}
          error={part === "end" ? error : undefined}
          onChange={(event) =>
            onChange({ ...value, [part === "start" ? "startDate" : "endDate"]: event.currentTarget.value })
          }
        />
        <s-select
          label={t(part === "start" ? "rewards.dates.startTime" : "rewards.dates.endTime")}
          labelAccessibilityVisibility="exclusive"
          icon="clock"
          value={part === "start" ? value.startTime : value.endTime}
          onChange={(event) =>
            onChange({ ...value, [part === "start" ? "startTime" : "endTime"]: event.currentTarget.value })
          }
        >
          {halfHours.map((time) => (
            <s-option key={time} value={time}>
              {format.timeOfDay(time)}
            </s-option>
          ))}
        </s-select>
      </s-grid>
    </s-stack>
  )
  return (
    <s-stack gap="small-200">
      <s-checkbox
        id={`${id}-set-dates`}
        label={t("rewards.dates.set")}
        checked={value.set}
        onChange={(event) => onChange({ ...value, set: event.currentTarget.checked })}
      />
      {value.set && (
        <s-box paddingInlineStart="large-100">
          <s-stack gap="small-200">
            <s-grid gridTemplateColumns="@container (inline-size > 500px) 1fr 1fr, 1fr" gap="base">
              {field("start")}
              {field("end")}
            </s-grid>
            <s-text color="subdued">{t("rewards.dates.timeZone", { zone: format.timeZoneName })}</s-text>
          </s-stack>
        </s-box>
      )}
    </s-stack>
  )
}
