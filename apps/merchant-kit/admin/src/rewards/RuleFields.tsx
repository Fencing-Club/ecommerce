import { useLayoutEffect, useRef, useState } from "preact/hooks"
import { maxRuleTags } from "../../../shared/rewardsCheckout"
import { halfHours, type Format } from "./format"
import {
  type CountingField,
  type CustomersField,
  type DatesField,
  maxCountingCollections,
  tagEntryError
} from "./rewardsForm"

const matches = ["everyone", "any", "none"] as const

/** A tag only affects eligibility once the merchant adds it. */
export function TagPicker({
  id,
  details,
  tags,
  draft = "",
  savedTags,
  onChange,
  error,
  format: { t, list }
}: {
  id: string
  details: string
  tags: string[]
  draft?: string
  savedTags?: readonly string[]
  onChange: (tags: string[], draft?: string) => void
  error?: string
  format: Format
}) {
  const input = useRef<HTMLElementTagNameMap["s-text-field"]>(null)
  const selected = new Set(tags.map((tag) => tag.toLowerCase()))
  const removed = (savedTags ?? []).filter((tag) => !selected.has(tag.toLowerCase()))
  const typed = draft.trim()
  const issue = tagEntryError(tags, typed)
  const canAdd = typed !== "" && !issue
  const add = () => {
    if (!canAdd) {
      return
    }
    onChange([...tags, typed])
    input.current?.focus()
  }
  // Enter can follow an input event before the next paint, especially after a paste.
  useLayoutEffect(() => {
    const field = input.current
    const onKey = (event: KeyboardEvent) => {
      if ((event.key === "Enter" || (event.key === "," && !savedTags)) && !event.isComposing) {
        event.preventDefault()
        add()
      }
    }
    field?.addEventListener("keydown", onKey)
    return () => field?.removeEventListener("keydown", onKey)
  })
  return (
    <s-stack gap="small-200">
      <s-text-field
        ref={input}
        id={id}
        label={t(savedTags ? "rewards.gifts.exclusionTags" : "rewards.customers.tags")}
        placeholder={t("rewards.gifts.enterTag")}
        error={issue ? t(`rewards.checks.${issue}`) : error}
        value={draft}
        onInput={(event) => onChange(tags, event.currentTarget.value || undefined)}
      />
      {tags.length > 0 && (
        <s-stack direction="inline" gap="small-200">
          {tags.map((tag) => (
            <s-chip
              key={tag}
              removable
              accessibilityLabel={t("rewards.customers.removeTag", { tag })}
              onRemove={() => {
                onChange(
                  tags.filter((value) => value !== tag),
                  draft || undefined
                )
                input.current?.focus()
              }}
            >
              {tag}
            </s-chip>
          ))}
        </s-stack>
      )}
      {canAdd && (
        <s-button variant="tertiary" onClick={add}>
          {t("rewards.customers.addTag", { tag: typed })}
        </s-button>
      )}
      {tags.length >= maxRuleTags && <s-text color="subdued">{t("rewards.checks.tooManyTags")}</s-text>}
      <span className="rw-sub">{details}</span>
      <output>
        {removed.length > 0 && <s-text tone="caution">{t("rewards.gifts.tagChanged", { tags: list(removed) })}</s-text>}
      </output>
    </s-stack>
  )
}

/** Who a reward is for, based on the tags a merchant enters. */
export function CustomersFields({
  id,
  value,
  onChange,
  tagsError,
  everyoneLabel,
  format
}: {
  id: string
  value: CustomersField
  onChange: (value: CustomersField) => void
  tagsError?: string
  /** The first item's words in place of Everyone, such as a tier's "Same as all gifts". */
  everyoneLabel?: string
  format: Format
}) {
  const { t } = format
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
              {match === "everyone" && everyoneLabel ? everyoneLabel : t(`rewards.customers.${match}`)}
            </s-option>
          ))}
        </s-select>
        {value.match !== "everyone" && (
          <TagPicker
            id={`${id}-tags`}
            tags={value.tags}
            details={t(value.match === "any" ? "rewards.customers.guestsOut" : "rewards.customers.guestsIn")}
            error={tagsError}
            draft={value.pendingTag}
            onChange={(tags, pendingTag) => onChange({ ...value, tags, pendingTag })}
            format={format}
          />
        )}
      </s-grid>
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
        <div className="rw-time">
          <s-icon type="clock" />
          <s-select
            label={t(part === "start" ? "rewards.dates.startTime" : "rewards.dates.endTime")}
            labelAccessibilityVisibility="exclusive"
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
        </div>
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

const countingModes = ["all", "except", "only"] as const

/**
 * What counts toward gift tiers: all products, all but those in some collections, or only those in some. Browse opens
 * the admin's collection picker, and each chosen collection is a chip that removes it.
 */
export function CountingFields({
  value,
  onChange,
  error,
  onBrowse,
  format: { t }
}: {
  value: CountingField
  onChange: (value: CountingField) => void
  error?: string
  /** Opens the collection picker with the chosen collections, and gives the new choice, or null if it was closed. */
  onBrowse: (chosen: readonly string[], most: number) => Promise<CountingField["collections"] | null>
  format: Format
}) {
  const [browsing, setBrowsing] = useState(false)
  const browse = async () => {
    setBrowsing(true)
    try {
      const collections = await onBrowse(
        value.collections.map(({ id }) => id),
        maxCountingCollections
      )
      if (collections) {
        onChange({ ...value, collections })
      }
    } finally {
      setBrowsing(false)
    }
  }
  return (
    <s-grid gridTemplateColumns="@container (inline-size > 500px) 1fr 1fr, 1fr" gap="base">
      <s-select
        id="gifts-counting"
        label={t("rewards.counting.label")}
        value={value.mode}
        onChange={(event) => {
          const mode = countingModes.find((each) => each === event.currentTarget.value) ?? "all"
          onChange({ ...value, mode })
        }}
      >
        {countingModes.map((mode) => (
          <s-option key={mode} value={mode}>
            {t(`rewards.counting.${mode}`)}
          </s-option>
        ))}
      </s-select>
      {value.mode !== "all" && (
        <s-stack gap="small-200">
          <s-text id="gifts-collections-label">{t("rewards.counting.collections")}</s-text>
          {/* A fieldset, so a screen reader names the chips and Browse together. It draws nothing of its own. */}
          <fieldset
            aria-labelledby="gifts-collections-label"
            aria-describedby={error ? "gifts-collections-error" : "gifts-collections-help"}
            style={{ border: 0, margin: 0, padding: 0, minInlineSize: 0 }}
          >
            <s-box border="base" borderRadius="base" padding="small-200">
              <s-grid gridTemplateColumns="1fr auto" gap="small-200" alignItems="center">
                <s-stack direction="inline" gap="small-200">
                  {value.collections.map((collection) => (
                    <s-clickable-chip
                      key={collection.id}
                      removable
                      accessibilityLabel={t("rewards.counting.remove", { collection: collection.title })}
                      onRemove={() =>
                        onChange({ ...value, collections: value.collections.filter((each) => each !== collection) })
                      }
                    >
                      {collection.title}
                    </s-clickable-chip>
                  ))}
                </s-stack>
                <s-button
                  id="gifts-collections"
                  loading={browsing}
                  accessibilityLabel={t("rewards.counting.browseLabel")}
                  onClick={() => void browse()}
                >
                  {t("rewards.counting.browse")}
                </s-button>
              </s-grid>
            </s-box>
          </fieldset>
          {error ? (
            <s-text id="gifts-collections-error" tone="critical">
              {error}
            </s-text>
          ) : (
            <s-text id="gifts-collections-help" color="subdued">
              {t("rewards.counting.help")}
            </s-text>
          )}
        </s-stack>
      )}
    </s-grid>
  )
}
