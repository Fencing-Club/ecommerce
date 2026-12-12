// The edit and Add signal page: one signal's words, places, shoppers, dates and translations, with a preview of each
// place it shows on. Changes wait for the save bar. See docs/trust-signals-page.md#editing-a-signal.
import { useEffect, useRef, useState } from "preact/hooks"
import {
  fillValues,
  isTrustSignalValue,
  maxDetailLength,
  maxTextLength,
  type SignalProblem,
  type StoreValues,
  signalProblems,
  type TrustSignal,
  type TrustSignalPlace,
  type TrustSignalValue,
  trustSignalIcons,
  trustSignalPlaces,
  trustSignalValues,
  type TrustSignalTranslation,
  translationProblems,
  translationState,
  valueNames
} from "../../../shared/trustSignals"
import type { AdminApi } from "../adminApi"
import { plainSentence, type T } from "./copy"
import { addBlockUrl, BlockedPlace, checkoutEditorUrl, placeBlocked, valueLink } from "./ListSections"
import { IconTile, SaveFailedBanner, ShownSignals, SignalIcon } from "./SignalParts"
import {
  checkoutLacks,
  dayOf,
  dayStart,
  insertValue,
  nextDay,
  previousDay,
  typedValues,
  type ValuesSet
} from "./signalRules"
import { countryName, joinNames } from "./storeValues"
import { isThemePlace, type ThemeStatus } from "./themeStatus"
import type { ShopLocale } from "./trustSignalsApi"

type Props = {
  api: AdminApi
  t: T
  locale: string
  /** The signal as saved, or as Add signal starts it. */
  signal: TrustSignal
  isNew: boolean
  set: ValuesSet
  /** Store values for the preview's shopper, and some shopper's where theirs is missing. */
  valuesFor(country: string): StoreValues
  sample: StoreValues
  countries: readonly string[]
  previewCountry: string
  onPreviewCountry(country: string): void
  locales: readonly ShopLocale[]
  timeZone: string
  now: Date
  theme: ThemeStatus | "checking" | "failed"
  saving: boolean
  /** Why the last save failed, shown above the form. */
  saveError: "failed" | "stale" | undefined
  /** Saves the list with this signal, and gives whether it saved. */
  onSave(signal: TrustSignal): Promise<boolean>
  onDelete(): Promise<boolean>
  /** Leaves for the list, asking about unsaved changes first. */
  onBack(): void
  /** Returns to the list once the signal is saved or deleted. */
  onDone(): void
  /** Loads the list again, after someone else saved it first. */
  onReload(): void
  /** Tells the page whether the signal has unsaved changes, so the browser's back button asks first. */
  onDirtyChange(dirty: boolean): void
}

const saveBarId = "trust-signal-save-bar"
const deleteModalId = "delete-trust-signal"
const countriesModalId = "trust-signal-countries"
const translationModalId = "trust-signal-translation"

/** What the save bar saves: the signal with its link as staff meant it and no countries for everyone. */
function cleaned(signal: TrustSignal, someCountries: boolean): TrustSignal {
  return {
    ...signal,
    text: signal.text.trim(),
    detail: signal.detail.trim(),
    link: signal.link.trim(),
    countries: someCountries ? signal.countries : []
  }
}

/** The fields a save problem can be on, in the page's order, with the element the problems banner focuses. */
const fieldIds = {
  text: "trust-signal-text",
  detail: "trust-signal-detail",
  link: "trust-signal-link",
  places: "trust-signal-places",
  countries: "trust-signal-countries",
  endsAt: "trust-signal-ends"
} as const satisfies Record<SignalProblem["field"], string>
const problemFields = [
  "text",
  "detail",
  "link",
  "places",
  "countries",
  "endsAt"
] as const satisfies SignalProblem["field"][]
const fieldLabels = {
  text: "edit.sentence",
  detail: "edit.detail",
  link: "edit.link",
  places: "edit.showsOn",
  countries: "edit.shoppers",
  endsAt: "edit.ends"
} as const satisfies Record<SignalProblem["field"], string>
/** What a missing field's error says. */
const missingProblems = {
  text: "problem.textMissing",
  places: "problem.placesMissing",
  countries: "problem.countriesMissing"
} as const

/**
 * A Polaris text field's own input, which keeps its caret while focus is on a menu. Polaris has no selection API, but
 * draws the field in an open shadow root.
 */
const fieldInput = (id: string) => document.getElementById(id)?.shadowRoot?.querySelector("input") ?? undefined

export function SignalEditor(props: Props) {
  const { api, t, locale, set, sample, theme } = props
  // The signal as the editor opened it. The page gives Add signal a new ID each time it renders, so changes are measured
  // against this, not the latest props.
  const [start] = useState(props.signal)
  const [draft, setDraft] = useState(start)
  const [someCountries, setSomeCountries] = useState(start.countries.length > 0)
  const [showProblems, setShowProblems] = useState(false)
  // Each blocked save moves focus to the problems, even when they were already showing.
  const [blockedSaves, setBlockedSaves] = useState(0)
  const [deleteFailed, setDeleteFailed] = useState(false)
  const [failedSaves, setFailedSaves] = useState(0)
  const saveBar = useRef<UISaveBarElement>(null)
  const deleteModal = useRef<HTMLElementTagNameMap["s-modal"]>(null)
  const problemsBanner = useRef<HTMLDivElement>(null)
  const errorBanner = useRef<HTMLDivElement>(null)

  const update = (changes: Partial<TrustSignal>) => setDraft((current) => ({ ...current, ...changes }))
  const changed =
    JSON.stringify(cleaned(draft, someCountries)) !== JSON.stringify(cleaned(start, start.countries.length > 0))
  // A duplicate is a new signal to save as it is; a blank Add signal has nothing to save until staff write something.
  const dirty = changed || (props.isNew && start.text !== "")
  const { onDirtyChange } = props

  useEffect(() => {
    const bar = saveBar.current
    if (dirty) {
      void bar?.show()
    } else {
      void bar?.hide()
    }
    onDirtyChange(dirty)
  }, [dirty, onDirtyChange])
  useEffect(() => {
    const bar = saveBar.current
    return () => {
      void bar?.hide()
      onDirtyChange(false)
    }
  }, [onDirtyChange])
  useEffect(() => {
    if (blockedSaves > 0) {
      problemsBanner.current?.focus()
    }
  }, [blockedSaves])
  // A failed save moves focus to its banner. A failed delete says so in its dialog, which keeps focus.
  useEffect(() => {
    if (failedSaves > 0) {
      errorBanner.current?.focus()
    }
  }, [failedSaves])

  // Translations aren't checked here: one that no longer matches is out of date, and shoppers get the default
  // language's text until it's updated in its dialog, which checks it.
  const problems = signalProblems(cleaned(draft, someCountries), someCountries)
  const problemCount = problems.length
  const errorFor = (field: SignalProblem["field"]) => {
    const problem = showProblems ? problems.find((each) => each.field === field) : undefined
    if (!problem) {
      return undefined
    }
    switch (problem.problem) {
      case "missing":
        return t(missingProblems[field === "text" || field === "places" ? field : "countries"])
      case "tooLong":
        return t(field === "text" ? "problem.textTooLong" : "problem.detailTooLong", {
          max: field === "text" ? maxTextLength : maxDetailLength
        })
      case "unknownValue":
        return t("problem.unknownValue", { token: `{${problem.name}}` })
      case "notALink":
        return t("problem.notALink")
      case "beforeStart":
        return t("problem.beforeStart")
    }
  }

  /** After a save or delete the page leaves for the list, so the save bar goes first or the admin would hold it. */
  async function finish(done: Promise<boolean>) {
    if (await done) {
      await saveBar.current?.hide()
      props.onDone()
    } else {
      setFailedSaves((count) => count + 1)
    }
  }

  function save() {
    setDeleteFailed(false)
    if (problemCount > 0) {
      setShowProblems(true)
      setBlockedSaves((count) => count + 1)
      return
    }
    void finish(props.onSave(cleaned(draft, someCountries)))
  }

  async function confirmDelete() {
    setDeleteFailed(false)
    if (await props.onDelete()) {
      deleteModal.current?.hideOverlay()
      await saveBar.current?.hide()
      props.onDone()
    } else {
      setDeleteFailed(true)
    }
  }

  async function discard() {
    if (props.isNew) {
      // The bar goes first, or leaving would ask about the changes staff just discarded.
      await saveBar.current?.hide()
      props.onBack()
      return
    }
    setDraft(start)
    setSomeCountries(start.countries.length > 0)
    setShowProblems(false)
  }

  const heading = props.isNew ? t("edit.newHeading") : plainSentence(start.text, sample, t) || t("list.noText")

  return (
    <s-page heading={heading}>
      <s-link slot="breadcrumb-actions" onClick={props.onBack}>
        {t("edit.back")}
      </s-link>
      {props.isNew ? null : (
        <s-button slot="secondary-actions" tone="critical" commandFor={deleteModalId} command="--show">
          {t("edit.delete")}
        </s-button>
      )}

      <ui-save-bar id={saveBarId} ref={saveBar}>
        {/* App Bridge reads the save button's variant and loading attributes. */}
        {/* oxlint-disable-next-line react/no-unknown-property */}
        <button variant="primary" loading={props.saving ? "" : undefined} onClick={save}>
          {t("edit.save")}
        </button>
        <button onClick={() => void discard()}>{t("edit.discard")}</button>
      </ui-save-bar>

      {props.saveError ? (
        <div ref={errorBanner} tabIndex={-1}>
          <SaveFailedBanner
            t={t}
            error={props.saveError}
            heading={t(deleteFailed ? "saveFailed.delete" : "saveFailed.signal")}
            onReload={props.onReload}
          />
        </div>
      ) : null}
      {showProblems && problemCount > 0 ? (
        <div ref={problemsBanner} tabIndex={-1}>
          <s-banner tone="critical" heading={t("edit.problems", { count: problemCount })}>
            {/* A link to each field with a problem, in the page's order. */}
            <s-unordered-list>
              {problemFields
                .filter((field) => problems.some((each) => each.field === field))
                .map((field) => (
                  <s-list-item key={field}>
                    <s-link
                      onClick={() => {
                        const element = document.getElementById(fieldIds[field])
                        element?.scrollIntoView({ block: "center" })
                        element?.focus()
                      }}
                    >
                      {t(fieldLabels[field])}
                    </s-link>
                  </s-list-item>
                ))}
            </s-unordered-list>
          </s-banner>
        </div>
      ) : null}

      <SignalSection
        t={t}
        draft={draft}
        update={update}
        set={set}
        sample={sample}
        errorFor={errorFor}
        apiKeyLinks={valueLink}
      />

      {props.locales.length > 1 ? (
        <TranslationsSection
          t={t}
          draft={draft}
          locales={props.locales}
          onChange={(code, translation) => update({ translations: { ...draft.translations, [code]: translation } })}
        />
      ) : null}

      <s-section heading={t("edit.showsOn")}>
        {/* Separate checkboxes, not a choice list, so each place's add block button sits beside it, outside its label. */}
        <s-stack gap="small-200">
          <s-paragraph color="subdued">{t("edit.showsOnHelp")}</s-paragraph>
          <fieldset
            id={fieldIds.places}
            tabIndex={-1}
            aria-label={t("edit.showsOn")}
            style={{ border: "none", margin: 0, padding: 0, minInlineSize: 0 }}
          >
            {trustSignalPlaces.map((place) => (
              <PlaceChoice
                key={place}
                t={t}
                locale={locale}
                apiKey={api.apiKey}
                place={place}
                checked={draft.places.includes(place)}
                lacks={checkoutLacks(draft)}
                theme={theme}
                onChange={(checked) =>
                  update({
                    places: trustSignalPlaces.filter((each) => (each === place ? checked : draft.places.includes(each)))
                  })
                }
              />
            ))}
          </fieldset>
          {errorFor("places") ? <s-text tone="critical">{errorFor("places")}</s-text> : null}
        </s-stack>
      </s-section>

      <CountriesSection
        t={t}
        locale={locale}
        countries={props.countries}
        chosen={draft.countries}
        someCountries={someCountries}
        error={errorFor("countries")}
        onSomeCountries={setSomeCountries}
        onChange={(countries) => update({ countries })}
      />

      <ScheduleSection
        t={t}
        locale={locale}
        timeZone={props.timeZone}
        now={props.now}
        startsAt={draft.startsAt}
        endsAt={draft.endsAt}
        error={errorFor("endsAt")}
        onChange={(dates) => update(dates)}
      />

      <s-section slot="aside" heading={t("edit.status")}>
        <s-select
          label={t("edit.status")}
          labelAccessibilityVisibility="exclusive"
          value={draft.enabled ? "on" : "off"}
          details={t("edit.statusHelp")}
          onChange={(event) => update({ enabled: event.currentTarget.value === "on" })}
        >
          <s-option value="on">{t("edit.on")}</s-option>
          <s-option value="off">{t("edit.off")}</s-option>
        </s-select>
      </s-section>

      <EditorPreview
        t={t}
        api={api}
        locale={locale}
        theme={theme}
        timeZone={props.timeZone}
        now={props.now}
        draft={draft}
        countries={props.countries}
        country={props.previewCountry}
        values={props.valuesFor(props.previewCountry)}
        onCountry={props.onPreviewCountry}
      />

      <s-modal id={deleteModalId} ref={deleteModal} heading={t("edit.deleteHeading")}>
        <s-stack gap="base">
          {deleteFailed && props.saveError ? (
            <SaveFailedBanner
              t={t}
              error={props.saveError}
              heading={t("saveFailed.delete")}
              onReload={props.onReload}
            />
          ) : null}
          <s-paragraph>{t("edit.deleteBody", { signal: heading })}</s-paragraph>
        </s-stack>
        <s-button
          slot="primary-action"
          variant="primary"
          tone="critical"
          loading={props.saving}
          onClick={() => void confirmDelete()}
        >
          {t("edit.deleteConfirm")}
        </s-button>
        <s-button slot="secondary-actions" commandFor={deleteModalId} command="--hide">
          {t("edit.cancel")}
        </s-button>
      </s-modal>
    </s-page>
  )
}

type SignalSectionProps = {
  t: T
  draft: TrustSignal
  update(changes: Partial<TrustSignal>): void
  set: ValuesSet
  sample: StoreValues
  errorFor(field: SignalProblem["field"]): string | undefined
  apiKeyLinks(value: (typeof trustSignalValues)[number]): string
}

/** Icon, sentence with its store values, detail and link. */
function SignalSection({ t, draft, update, set, sample, errorFor }: SignalSectionProps) {
  const used = valueNames(`${draft.text} ${draft.detail}`).filter(isTrustSignalValue)
  const notSet = used.filter((value) => !set[value])
  const typed = typedValues(draft.text, sample)
  const caretRef = useRef<{ field: "text" | "detail"; at: number } | undefined>(undefined)

  // After an inserted value renders, the caret goes back to the field, just after the value. The timeout waits for the
  // menu, which gives focus back to its button as it closes.
  useEffect(() => {
    const pending = caretRef.current
    if (!pending) {
      return
    }
    caretRef.current = undefined
    setTimeout(() => {
      const input = fieldInput(fieldIds[pending.field])
      input?.focus()
      input?.setSelectionRange(pending.at, pending.at)
    })
  })

  /** The filled-in text under a field that uses store values, or why it won't show. */
  const showsAs = (text: string) => {
    const values = valueNames(text).filter(isTrustSignalValue)
    if (text.trim() === "" || values.length === 0) {
      return undefined
    }
    const missing = values.find((value) => !set[value])
    if (missing) {
      return t("edit.valueMissing", { value: t(`valuesLower.${missing}`) })
    }
    const filled = fillValues(text, sample)
    if (filled === undefined) {
      return undefined
    }
    const varies = values.find((value) => value === "free_shipping_minimum" || value === "return_days")
    return varies
      ? t("edit.showsAsVaries", { text: filled, where: t(`edit.applies.${varies}`) })
      : t("edit.showsAs", { text: filled })
  }

  const insert = (field: "text" | "detail", value: TrustSignalValue) => {
    const text = draft[field]
    const input = fieldInput(fieldIds[field])
    const next = insertValue(
      text,
      { start: input?.selectionStart ?? text.length, end: input?.selectionEnd ?? text.length },
      value
    )
    caretRef.current = { field, at: next.caret }
    update(field === "text" ? { text: next.text } : { detail: next.text })
  }

  const valueMenu = (field: "text" | "detail") => (
    <s-menu id={`trust-signal-values-${field}`} accessibilityLabel={t("edit.insertValue")}>
      {trustSignalValues.map((value) => (
        <s-button key={value} onClick={() => insert(field, value)}>
          {set[value]
            ? t("edit.valueOption", {
                value: t(`values.${value}`),
                source: t(`valueSources.${value}`)
              })
            : t("edit.valueOptionNotSet", { value: t(`values.${value}`) })}
        </s-button>
      ))}
    </s-menu>
  )
  const fieldHeader = (field: "text" | "detail") => (
    <s-grid gridTemplateColumns="1fr auto" alignItems="end" gap="small-200">
      <s-text type="strong">{t(field === "text" ? "edit.sentence" : "edit.detail")}</s-text>
      <s-button
        variant="tertiary"
        icon="plus"
        commandFor={`trust-signal-values-${field}`}
        accessibilityLabel={t(field === "text" ? "edit.insertValueText" : "edit.insertValueDetail")}
      >
        {t("edit.insertValue")}
      </s-button>
    </s-grid>
  )

  return (
    <s-section heading={t("edit.signal")}>
      <s-stack gap="base">
        <s-stack gap="small-200">
          <s-text type="strong">{t("edit.icon")}</s-text>
          <s-grid gridTemplateColumns="repeat(auto-fill, minmax(40px, 1fr))" gap="small-200">
            <s-press-button
              pressed={draft.icon === null}
              accessibilityLabel={t("edit.noIcon")}
              onClick={() => update({ icon: null })}
            >
              <s-icon type="disabled" />
            </s-press-button>
            {trustSignalIcons.map((icon) => (
              <s-press-button
                key={icon}
                pressed={draft.icon === icon}
                accessibilityLabel={t(`edit.iconNames.${icon}`)}
                onClick={() => update({ icon })}
              >
                <SignalIcon icon={icon} />
              </s-press-button>
            ))}
          </s-grid>
        </s-stack>

        <s-stack gap="small-200">
          {fieldHeader("text")}
          {valueMenu("text")}
          <s-text-field
            id={fieldIds.text}
            label={t("edit.sentence")}
            labelAccessibilityVisibility="exclusive"
            value={draft.text}
            maxLength={maxTextLength}
            error={errorFor("text")}
            details={showsAs(draft.text)}
            onInput={(event) => update({ text: event.currentTarget.value })}
          />
          {typed.map(({ value, typed: words }) => (
            <s-banner key={value} tone="info">
              {t("edit.typedHint", {
                typed: words,
                value: t(`valuesLower.${value}`),
                source: t(`valueSources.${value}`)
              })}
              <s-button
                slot="secondary-actions"
                onClick={() =>
                  update({
                    text: draft.text.replace(
                      words,
                      value === "return_days" ? words.replace(/^\d+/, `{${value}}`) : `{${value}}`
                    )
                  })
                }
              >
                {t("edit.useValue", { token: `{${value}}` })}
              </s-button>
            </s-banner>
          ))}
        </s-stack>

        <s-stack gap="small-200">
          {fieldHeader("detail")}
          {valueMenu("detail")}
          <s-text-field
            id={fieldIds.detail}
            label={t("edit.detail")}
            labelAccessibilityVisibility="exclusive"
            value={draft.detail}
            maxLength={maxDetailLength}
            details={showsAs(draft.detail) ?? t("edit.detailHelp")}
            error={errorFor("detail")}
            onInput={(event) => update({ detail: event.currentTarget.value })}
          />
        </s-stack>

        {/* Where to set the values the sentence or detail uses that the store doesn't have yet. */}
        {notSet.length > 0 ? (
          <s-stack direction="inline" gap="small-200">
            {notSet.map((value) => (
              <s-link key={value} href={valueLink(value)}>
                {t("edit.setValue", {
                  value: t(`valuesLower.${value}`),
                  source: t(`valueSources.${value}`)
                })}
              </s-link>
            ))}
          </s-stack>
        ) : null}

        <s-text-field
          id={fieldIds.link}
          label={t("edit.link")}
          value={draft.link}
          details={t("edit.linkHelp")}
          error={errorFor("link")}
          onInput={(event) => update({ link: event.currentTarget.value })}
        />
      </s-stack>
    </s-section>
  )
}

/**
 * One place: its checkbox, and once checked, whether the live theme shows it, with a button to add the block where
 * it's missing. The Thank you page has the checkout editor instead, and says when checkout lacks a value the signal uses.
 */
function PlaceChoice({
  t,
  locale,
  apiKey,
  place,
  checked,
  lacks,
  theme,
  onChange
}: {
  t: T
  locale: string
  apiKey: string
  place: TrustSignalPlace
  checked: boolean
  /** The store values the signal uses that the Thank you page can't fill in. */
  lacks: readonly TrustSignalValue[]
  theme: ThemeStatus | "checking" | "failed"
  onChange: (checked: boolean) => void
}) {
  const status =
    checked && typeof theme === "object" && theme.kind === "places" && isThemePlace(place)
      ? theme.places[place]
      : undefined
  let details: string | undefined
  if (place === "thank_you") {
    details =
      lacks.length > 0 ? t("edit.thankYouLacks", { value: t(`valuesLower.${lacks[0]}`) }) : t("edit.thankYouDetail")
  }
  let addBlock: string | undefined
  if (status?.kind === "missing") {
    addBlock = status.template
  } else if (status?.kind === "partial") {
    addBlock = status.templates[0]
  }
  return (
    <s-box paddingBlock="small-300" borderStyle="none none solid none" borderWidth="base" borderColor="base">
      <s-grid gridTemplateColumns="1fr auto" gap="small-300" alignItems="center">
        <s-checkbox
          label={t(`places.${place}`)}
          details={details}
          checked={checked}
          onChange={(event) => onChange(event.currentTarget.checked)}
        />
        <s-stack direction="inline" gap="small-300" alignItems="center" justifyContent="end">
          {status?.kind === "theme" || status?.kind === "added" ? (
            <s-stack direction="inline" gap="small-400" alignItems="center">
              <s-icon type="check-circle" tone="success" />
              <s-text>{t(status.kind === "theme" ? "where.byTheme" : "where.added")}</s-text>
            </s-stack>
          ) : null}
          {status?.kind === "missing" ? <s-text color="subdued">{t("where.notAdded")}</s-text> : null}
          {status?.kind === "partial" ? (
            <s-text color="subdued">
              {t("where.partial", {
                count: status.missing.length,
                templates: joinNames(
                  status.missing.map((name) => (name === "default" ? t("where.defaultTemplate") : name)),
                  locale
                )
              })}
            </s-text>
          ) : null}
          {addBlock !== undefined && isThemePlace(place) ? (
            <s-button
              href={addBlockUrl(apiKey, place, addBlock)}
              target="_blank"
              accessibilityLabel={
                // The bar's button needs no more: there's one bar, and its name keeps the words it shows.
                place === "announcement" ? undefined : t("edit.addBlockTo", { place: t(`placesLower.${place}`) })
              }
            >
              {t(place === "announcement" ? "where.addBar" : "where.addBlock")}
            </s-button>
          ) : null}
          {place === "thank_you" ? (
            <s-button href={checkoutEditorUrl} target="_blank">
              {t("where.openCheckoutEditor")}
            </s-button>
          ) : null}
        </s-stack>
      </s-grid>
    </s-box>
  )
}

type CountriesProps = {
  t: T
  locale: string
  countries: readonly string[]
  chosen: readonly string[]
  someCountries: boolean
  error: string | undefined
  onSomeCountries(some: boolean): void
  onChange(countries: string[]): void
}

/** Everyone, or shoppers in the countries staff pick from the ones the store ships to. */
function CountriesSection(props: CountriesProps) {
  const { t, locale, countries, chosen } = props
  const modal = useRef<HTMLElementTagNameMap["s-modal"]>(null)
  const [search, setSearch] = useState("")
  const [picking, setPicking] = useState<string[]>([])
  const name = (code: string) => countryName(code, locale, code)
  // Countries a signal kept after the store stopped shipping there stay listed, so staff can remove them.
  const all = [...new Set([...countries, ...chosen])].sort((a, b) => name(a).localeCompare(name(b), locale))
  const matches = all.filter((code) => name(code).toLowerCase().includes(search.trim().toLowerCase()))

  return (
    <s-section heading={t("edit.shoppers")}>
      <s-choice-list
        id={fieldIds.countries}
        label={t("edit.shoppers")}
        labelAccessibilityVisibility="exclusive"
        values={[props.someCountries ? "some" : "everyone"]}
        onChange={(event) => props.onSomeCountries(event.currentTarget.values.includes("some"))}
      >
        <s-choice value="everyone">{t("edit.everyone")}</s-choice>
        <s-choice value="some">{t("edit.someCountries")}</s-choice>
      </s-choice-list>
      {props.someCountries ? (
        <s-stack gap="small-200">
          <s-stack direction="inline" gap="small-200" alignItems="center">
            {chosen.map((code) => (
              <s-clickable-chip
                key={code}
                removable
                accessibilityLabel={t("edit.removeCountry", { country: name(code) })}
                onRemove={() => props.onChange(chosen.filter((each) => each !== code))}
              >
                {name(code)}
              </s-clickable-chip>
            ))}
            <s-button
              variant="tertiary"
              icon="plus"
              commandFor={countriesModalId}
              command="--show"
              onClick={() => {
                setPicking([...chosen])
                setSearch("")
              }}
            >
              {t(chosen.length > 0 ? "edit.editCountries" : "edit.addCountries")}
            </s-button>
          </s-stack>
          {props.error ? <s-text tone="critical">{props.error}</s-text> : null}
          <s-text color="subdued">{t("edit.countriesHelp")}</s-text>
        </s-stack>
      ) : null}

      <s-modal id={countriesModalId} ref={modal} heading={t("edit.countriesDialog")}>
        <s-stack gap="base">
          <s-search-field
            label={t("edit.searchCountries")}
            labelAccessibilityVisibility="exclusive"
            placeholder={t("edit.searchCountries")}
            value={search}
            onInput={(event) => setSearch(event.currentTarget.value)}
          />
          {matches.length === 0 ? <s-text color="subdued">{t("edit.noCountries")}</s-text> : null}
          <s-stack gap="small-200">
            {matches.map((code) => (
              <s-checkbox
                key={code}
                label={name(code)}
                checked={picking.includes(code)}
                onChange={(event) =>
                  setPicking((current) =>
                    event.currentTarget.checked ? [...current, code] : current.filter((each) => each !== code)
                  )
                }
              />
            ))}
          </s-stack>
        </s-stack>
        <s-button
          slot="primary-action"
          variant="primary"
          onClick={() => {
            props.onChange(all.filter((code) => picking.includes(code)))
            modal.current?.hideOverlay()
          }}
        >
          {t("edit.done")}
        </s-button>
        <s-button slot="secondary-actions" commandFor={countriesModalId} command="--hide">
          {t("edit.cancel")}
        </s-button>
      </s-modal>
    </s-section>
  )
}

type ScheduleProps = {
  t: T
  locale: string
  timeZone: string
  startsAt: string | null
  endsAt: string | null
  /** When the page opened, for the time zone's name, which can change with daylight saving time. */
  now: Date
  error: string | undefined
  onChange(dates: Pick<TrustSignal, "startsAt" | "endsAt">): void
}

/** Start and end days in the store's time zone. An end day shows through its last minute. */
function ScheduleSection({ t, locale, timeZone, now, startsAt, endsAt, error, onChange }: ScheduleProps) {
  const zone =
    new Intl.DateTimeFormat(locale, { timeZone, timeZoneName: "longGeneric" })
      .formatToParts(now)
      .find((part) => part.type === "timeZoneName")?.value ?? timeZone
  const startDay = startsAt ? dayOf(startsAt, timeZone) : ""
  const endDay = endsAt ? previousDay(dayOf(endsAt, timeZone)) : ""
  return (
    <s-section heading={t("edit.schedule")}>
      {/* The two fields stack where they'd be too narrow side by side. */}
      <s-query-container>
        <s-grid gridTemplateColumns="@container (inline-size <= 520px) 1fr, 1fr 1fr" gap="base">
          <s-date-field
            label={t("edit.starts")}
            value={startDay}
            details={t("edit.startsHelp")}
            onChange={(event) => {
              const day = event.currentTarget.value
              onChange({ startsAt: day ? dayStart(day, timeZone) : null, endsAt })
            }}
          />
          <s-date-field
            id={fieldIds.endsAt}
            label={t("edit.ends")}
            value={endDay}
            details={t("edit.endsHelp")}
            error={error}
            // The calendar offers only days from the start day on.
            allow={startDay ? `${startDay}--` : ""}
            onChange={(event) => {
              const day = event.currentTarget.value
              onChange({ startsAt, endsAt: day ? dayStart(nextDay(day), timeZone) : null })
            }}
          />
        </s-grid>
      </s-query-container>
      <s-text color="subdued">{t("edit.timeZone", { zone })}</s-text>
    </s-section>
  )
}

type TranslationsProps = {
  t: T
  draft: TrustSignal
  locales: readonly ShopLocale[]
  onChange(code: string, translation: TrustSignalTranslation): void
}

const translationTones = { current: "success", outdated: "warning", missing: "neutral" } as const
const translationLabels = {
  current: "translated",
  outdated: "outdated",
  missing: "missing"
} as const
const translationActions = {
  current: "editAction",
  outdated: "updateAction",
  missing: "translateAction"
} as const
const translationNames = {
  current: "editNamed",
  outdated: "updateNamed",
  missing: "translateNamed"
} as const

/** Each published language's translation, and a dialog to write or update one against the default language's text. */
function TranslationsSection({ t, draft, locales, onChange }: TranslationsProps) {
  const modal = useRef<HTMLElementTagNameMap["s-modal"]>(null)
  const primary = locales.find((each) => each.primary)
  const others = locales.filter((each) => !each.primary)
  const [editing, setEditing] = useState<{
    code: string
    text: string
    detail: string
    tried: boolean
  }>()
  const language = primary?.name ?? ""
  const current = editing ? draft.translations[editing.code] : undefined
  const state = editing ? translationState(draft, editing.code) : "missing"
  const problems = editing
    ? translationProblems(draft, {
        text: editing.text,
        detail: editing.detail,
        sourceText: "",
        sourceDetail: ""
      })
    : []
  const problemFor = (field: "text" | "detail") => {
    const problem = editing?.tried ? problems.find((each) => each.field === field) : undefined
    return problem ? t("problem.translationValue", { token: `{${problem.name}}` }) : undefined
  }
  const editingName = others.find((each) => each.locale === editing?.code)?.name ?? ""

  return (
    <s-section heading={t("translations.heading")}>
      <s-paragraph color="subdued">{t("translations.help", { language })}</s-paragraph>
      <s-stack gap="none">
        {others.map(({ locale: code, name }) => {
          const each = translationState(draft, code)
          return (
            <s-box key={code} paddingBlock="small-300">
              <s-grid gridTemplateColumns="1fr auto" gap="small-200" alignItems="center">
                <s-stack direction="inline" gap="small-200" alignItems="center">
                  <s-text type="strong">{name}</s-text>
                  <s-badge tone={translationTones[each]}>{t(`translations.${translationLabels[each]}`)}</s-badge>
                </s-stack>
                <s-button
                  commandFor={translationModalId}
                  command="--show"
                  accessibilityLabel={t(`translations.${translationNames[each]}`, { language: name })}
                  onClick={() => {
                    const saved = draft.translations[code]
                    setEditing({
                      code,
                      text: saved?.text ?? "",
                      detail: saved?.detail ?? "",
                      tried: false
                    })
                  }}
                >
                  {t(`translations.${translationActions[each]}`)}
                </s-button>
              </s-grid>
            </s-box>
          )
        })}
      </s-stack>

      <s-modal
        id={translationModalId}
        ref={modal}
        heading={
          state === "outdated"
            ? t("translations.updateTitle", { language: editingName })
            : t("translations.editTitle", { language: editingName })
        }
      >
        {editing ? (
          <s-stack gap="base">
            <s-stack gap="small-200">
              <s-text-field
                label={t("translations.sentenceLabel")}
                value={editing.text}
                maxLength={maxTextLength}
                error={problemFor("text")}
                onInput={(event) => setEditing({ ...editing, text: event.currentTarget.value })}
              />
              <SourceLines
                t={t}
                language={language}
                now={draft.text}
                then={state === "outdated" ? current?.sourceText : undefined}
              />
            </s-stack>
            <s-stack gap="small-200">
              <s-text-field
                label={t("translations.detailLabel")}
                value={editing.detail}
                maxLength={maxDetailLength}
                error={problemFor("detail")}
                onInput={(event) => setEditing({ ...editing, detail: event.currentTarget.value })}
              />
              {draft.detail ? (
                <SourceLines
                  t={t}
                  language={language}
                  now={draft.detail}
                  then={state === "outdated" ? current?.sourceDetail : undefined}
                />
              ) : null}
            </s-stack>
            <s-text color="subdued">{t("translations.valuesHelp")}</s-text>
          </s-stack>
        ) : null}
        <s-button
          slot="primary-action"
          variant="primary"
          onClick={() => {
            if (!editing) {
              return
            }
            if (problems.length > 0) {
              setEditing({ ...editing, tried: true })
              return
            }
            onChange(editing.code, {
              text: editing.text.trim(),
              detail: editing.detail.trim(),
              sourceText: draft.text.trim(),
              sourceDetail: draft.detail.trim()
            })
            modal.current?.hideOverlay()
          }}
        >
          {t("edit.done")}
        </s-button>
        <s-button slot="secondary-actions" commandFor={translationModalId} command="--hide">
          {t("edit.cancel")}
        </s-button>
      </s-modal>
    </s-section>
  )
}

/** The default language's text under a translation field: as it is now, and as it was when translated if it changed. */
function SourceLines({ t, language, now, then }: { t: T; language: string; now: string; then: string | undefined }) {
  if (then === undefined) {
    return <s-text color="subdued">{t("translations.source", { language, text: now })}</s-text>
  }
  if (then === now) {
    return <s-text color="subdued">{t("translations.unchanged", { language, text: now })}</s-text>
  }
  return (
    <s-stack gap="small-500">
      <s-text color="subdued">{t("translations.now", { language, text: now })}</s-text>
      <s-text color="subdued">{t("translations.then", { language, text: then })}</s-text>
    </s-stack>
  )
}

type EditorPreviewProps = {
  t: T
  api: AdminApi
  locale: string
  theme: ThemeStatus | "checking" | "failed"
  timeZone: string
  now: Date
  draft: TrustSignal
  countries: readonly string[]
  country: string
  values: StoreValues
  onCountry(country: string): void
}

/** This signal in each place it's checked for, as a shopper in the chosen country sees it. */
function EditorPreview(props: EditorPreviewProps) {
  const { t, api, locale, theme, draft, countries, country, values, onCountry } = props
  const other = t("preview.otherCountries")
  const day = (iso: string) =>
    api.i18n.formatDate(new Date(iso), { month: "short", day: "numeric", timeZone: props.timeZone })
  // The list's badges say the same, so the preview doesn't look live before the start or after the end.
  let schedule: string | undefined
  if (draft.startsAt && new Date(draft.startsAt) > props.now) {
    schedule = t("reason.scheduled", { date: day(draft.startsAt) })
  } else if (draft.endsAt && new Date(draft.endsAt) <= props.now) {
    schedule = t("reason.ended", { date: day(draft.endsAt) })
  }
  const text = fillValues(draft.text, values)
  const detail = fillValues(draft.detail, values)
  const forCountry = draft.countries.length === 0 || draft.countries.includes(country)
  const [first, ...rest] = draft.places
  const shown = text !== undefined && detail !== undefined && forCountry
  const blocked = first === undefined ? undefined : placeBlocked(theme, first)
  /** The signal in its first place as a shopper sees it, or why it shows nothing there. */
  const canvas = (place: TrustSignalPlace) => {
    if (blocked) {
      return <BlockedPlace t={t} apiKey={api.apiKey} place={place} blocked={blocked} />
    }
    if (shown) {
      return <ShownSignals signals={[{ id: draft.id, icon: draft.icon, text, detail, link: draft.link }]} />
    }
    return (
      <s-stack direction="inline" gap="small-200" alignItems="center">
        <IconTile icon={draft.icon} />
        <s-text color="subdued">
          {country === ""
            ? t("preview.emptyOther", { place: t(`placesLower.${place}`) })
            : t("preview.empty", { place: t(`placesLower.${place}`), country: countryName(country, locale, other) })}
        </s-text>
      </s-stack>
    )
  }
  return (
    <s-section slot="aside" heading={t("preview.heading")}>
      <s-select
        label={t("preview.country")}
        labelAccessibilityVisibility="exclusive"
        value={country}
        onChange={(event) => onCountry(event.currentTarget.value)}
      >
        {[...countries, ""].map((code) => (
          <s-option key={code} value={code}>
            {countryName(code, locale, other)}
          </s-option>
        ))}
      </s-select>
      {!draft.enabled ? <s-paragraph color="subdued">{t("preview.off")}</s-paragraph> : null}
      {draft.enabled && schedule ? <s-paragraph color="subdued">{schedule}</s-paragraph> : null}
      {draft.text.trim() === "" || first === undefined ? (
        <s-paragraph color="subdued">{t("preview.blank")}</s-paragraph>
      ) : (
        <s-stack gap="small-200">
          <s-text color="subdued">{t(`places.${first}`)}</s-text>
          <s-box padding="base" border="base" borderRadius="base">
            {canvas(first)}
          </s-box>
        </s-stack>
      )}
      <s-paragraph color="subdued">
        {rest.length > 0
          ? `${t("preview.alsoOn", {
              places: joinNames(
                rest.map((place) => t(`placesLower.${place}`)),
                locale
              )
            })} `
          : ""}
        {t("preview.layoutNote")}
      </s-paragraph>
    </s-section>
  )
}
