import { useEffect, useRef, useState } from "preact/hooks"
// The edit and Add signal page: one signal's words, places, shoppers, dates and translations, with a preview of each
// place it shows on. Changes wait for the save bar. See docs/trust-signals-page.md#editing-a-signal.
import type { Translate } from "../../../shared/translate"
import { needsProduct } from "../../../shared/trustBindings"
import {
  isTrustSignalValue,
  normalizeSignalLink,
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
  valueNames
} from "../../../shared/trustSignals"
import type { AdminApi, I18n } from "../adminApi"
import { SaveBar } from "../SaveBar"
import { Bindings } from "./Bindings"
import { plainSentence } from "./copy"
import { Fulfillment } from "./Fulfillment"
import { addBlockUrl, partialTemplateText, Preview, checkoutEditorUrl, orderEditorUrl, valueLink } from "./ListSections"
import { PageBrowser } from "./PageBrowser"
import { type SaveFailure, SaveFailedBanner, SignalIcon } from "./SignalParts"
import { checkoutLacks, dayOf, dayStart, nextDay, previousDay, typedValues, type ValuesSet } from "./signalRules"
import { returnCostNote } from "./storeValues"
import { isThemePlace, type ThemeStatus } from "./themeStatus"
import { TranslationsSection } from "./TranslationsSection"
import type { ShopLocale, TrustSignalsData } from "./trustSignalsApi"

type Props = {
  api: AdminApi
  data: TrustSignalsData
  t: Translate
  /** The signal as saved, or as Add signal starts it. */
  signal: TrustSignal
  isNew: boolean
  setup?: boolean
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
  saveError: SaveFailure | undefined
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
const countriesModalId = "trust-signal-country-picker"

/** What the save bar saves: the signal with its link as staff meant it and no countries for everyone. */
function cleaned(signal: TrustSignal, someCountries: boolean): TrustSignal {
  return {
    ...signal,
    text: signal.text.trim(),
    detail: signal.detail.trim(),
    link: normalizeSignalLink(signal.link),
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

export function SignalEditor(props: Props) {
  const { api, t, set, sample, theme } = props
  const { i18n, saveBar } = api
  // The signal as the editor opened it. The page gives Add signal a new ID each time it renders, so changes are measured
  // against this, not the latest props.
  const [start] = useState(props.signal)
  const [draft, setDraft] = useState(start)
  const [preview, setPreview] = useState<StoreValues>({})
  const [place, setPlace] = useState<TrustSignalPlace>(start.places[0] ?? "product")
  const cost = returnCostNote(draft, props.data.facts, t)
  const [someCountries, setSomeCountries] = useState(start.countries.length > 0)
  const [showProblems, setShowProblems] = useState(false)
  // Each blocked save moves focus to the problems, even when they were already showing.
  const [blockedSaves, setBlockedSaves] = useState(0)
  const [deleteFailed, setDeleteFailed] = useState(false)
  const [failedSaves, setFailedSaves] = useState(0)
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
    onDirtyChange(dirty)
  }, [dirty, onDirtyChange])
  useEffect(() => () => onDirtyChange(false), [onDirtyChange])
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
      case "unsupported":
        return t("dynamic.unsupported")
      case "missing":
        return t(missingProblems[field === "text" || field === "places" ? field : "countries"])
      case "tooLong":
        return t(field === "text" ? "problem.textTooLong" : "problem.detailTooLong", {
          max: field === "text" ? maxTextLength : maxDetailLength
        })
      case "unknownValue":
        return t("problem.unknownValue", {
          token: problem.name.includes(".") ? "{{ " + problem.name + " }}" : `{${problem.name}}`
        })
      case "notALink":
        return t("problem.notALink")
      case "beforeStart":
        return t("problem.beforeStart")
    }
  }

  /** After a save or delete the page leaves for the list, so the save bar goes first or the admin would hold it. */
  async function finish(done: Promise<boolean>) {
    if (await done) {
      await saveBar.hide(saveBarId)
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
      await saveBar.hide(saveBarId)
      props.onDone()
    } else {
      setDeleteFailed(true)
    }
  }

  async function discard() {
    if (props.isNew) {
      // The bar goes first, or leaving would ask about the changes staff just discarded.
      await saveBar.hide(saveBarId)
      props.onBack()
      return
    }
    setDraft(start)
    setSomeCountries(start.countries.length > 0)
    setShowProblems(false)
  }

  const heading = props.setup
    ? t("dynamic.setupFor", { signal: start.name || t("dynamic.names.shipping-and-arrival") })
    : start.name || (props.isNew ? t("edit.newHeading") : plainSentence(start.text, sample) || t("list.noText"))

  return (
    <main className="trust-workspace">
      <header>
        <s-button icon="arrow-left" variant="tertiary" accessibilityLabel={t("edit.back")} onClick={props.onBack} />
        <h1>{heading}</h1>
        <s-button onClick={() => document.getElementById("trust-preview")?.focus()}>{t("preview.jump")}</s-button>

        {props.isNew || props.setup ? null : (
          <s-button icon="delete" tone="critical" commandFor={deleteModalId} command="--show">
            {t("edit.delete")}
          </s-button>
        )}
      </header>
      <SaveBar
        id={saveBarId}
        api={api}
        dirty={dirty}
        saving={props.saving}
        onSave={save}
        onDiscard={() => void discard()}
      />

      {props.saveError ? (
        <div ref={errorBanner} tabIndex={-1}>
          <SaveFailedBanner
            draft={draft}
            t={t}
            error={props.saveError}
            heading={t(deleteFailed ? "saveFailed.delete" : "saveFailed.signal")}
            onRetry={save}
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

      <div className="trust-columns trust-editor" inert={props.saving}>
        <div className="trust-column">
          {props.setup ? (
            <Fulfillment
              i18n={i18n}
              scopes={api.scopes}
              t={t}
              query={api.query}
              data={props.data}
              draft={draft}
              update={update}
              setup
            />
          ) : null}
          <SignalSection
            scopes={api.scopes}
            query={api.query}
            policies={props.data.policies}
            t={t}
            draft={draft}
            update={update}
            set={set}
            sample={{ ...sample, ...preview }}
            errorFor={errorFor}
          />
        </div>
        <div className="trust-column trust-editor-context">
          <section className="trust-card trust-active">
            <h2>{t("edit.status")}</h2>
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
          </section>

          <Preview
            editing
            onContext={setPreview}
            query={api.query}
            data={props.data}
            locales={props.locales}
            currency={props.data.currency}
            place={draft.places.includes(place) ? place : (draft.places[0] ?? "product")}
            onPlace={setPlace}
            t={t}
            appId={api.appId}
            i18n={i18n}
            theme={theme}
            timeZone={props.timeZone}
            now={props.now}
            signals={[cleaned(draft, someCountries)]}
            countries={props.countries}
            country={props.previewCountry}
            values={props.valuesFor(props.previewCountry)}
            onCountry={props.onPreviewCountry}
          />

          {cost ? (
            <section className="trust-card">
              <h2>{t("edit.costs")}</h2>
              <s-paragraph>{cost}</s-paragraph>
              <s-link href={valueLink("return_days")}>{t("edit.facts")}</s-link>
            </section>
          ) : null}
          {draft.kind === "shipping-and-arrival" || draft.kind === "pickup" || draft.kind === "local-delivery" ? (
            <section className="trust-card trust-changes">
              <h2>{t("dynamic.changes")}</h2>
              <s-paragraph>{t("dynamic.effects")}</s-paragraph>
              <s-link href="/vacation">{t("edit.vacation")}</s-link>
            </section>
          ) : null}
        </div>
        <div className="trust-column">
          {!props.setup ? (
            <Fulfillment
              i18n={i18n}
              scopes={api.scopes}
              t={t}
              query={api.query}
              data={props.data}
              draft={draft}
              update={update}
            />
          ) : null}
          <section className="trust-card">
            <h2>{t("edit.showsOn")}</h2>
            {draft.kind === "payment-methods" ? (
              <s-banner tone="info" heading={t("dynamic.paymentSource")}>
                {t("dynamic.paymentHelp")}{" "}
                <s-link href="shopify://admin/settings/payments">{t("dynamic.manage")}</s-link>
              </s-banner>
            ) : null}
            {/* Separate checkboxes, not a choice list, so each place's add block button sits beside it, outside its label. */}
            <s-stack gap="small-200">
              <s-paragraph color="subdued">{t("edit.showsOnHelp")}</s-paragraph>
              <fieldset
                id={fieldIds.places}
                tabIndex={-1}
                aria-label={t("edit.showsOn")}
                style={{ border: "none", margin: 0, padding: 0, minInlineSize: 0 }}
              >
                {trustSignalPlaces
                  .filter(
                    (place) => draft.kind !== "payment-methods" || place !== "thank_you" || draft.places.includes(place)
                  )
                  .filter((place) => !needsProduct(draft) || place === "product" || draft.places.includes(place))
                  .map((place, index) => (
                    <PlaceChoice
                      divider={index > 0}
                      key={place}
                      t={t}
                      i18n={i18n}
                      appId={api.appId}
                      place={place}
                      checked={draft.places.includes(place)}
                      lacks={checkoutLacks(draft)}
                      theme={theme}
                      onChange={(checked) =>
                        update({
                          places: trustSignalPlaces.filter((each) =>
                            each === place ? checked : draft.places.includes(each)
                          )
                        })
                      }
                    />
                  ))}
              </fieldset>
              {errorFor("places") ? <s-text tone="critical">{errorFor("places")}</s-text> : null}
            </s-stack>
          </section>

          <CountriesSection
            t={t}
            i18n={i18n}
            countries={props.countries}
            chosen={draft.countries}
            someCountries={someCountries}
            error={errorFor("countries")}
            onSomeCountries={setSomeCountries}
            onChange={(countries) => update({ countries })}
          />

          <ScheduleSection
            t={t}
            i18n={i18n}
            timeZone={props.timeZone}
            startsAt={draft.startsAt}
            endsAt={draft.endsAt}
            error={errorFor("endsAt")}
            onChange={(dates) => update(dates)}
          />
          {props.locales.length > 1 ? (
            <TranslationsSection
              t={t}
              draft={draft}
              locales={props.locales}
              onChange={(code, translation) => update({ translations: { ...draft.translations, [code]: translation } })}
            />
          ) : null}
        </div>
      </div>
      <s-modal id={deleteModalId} ref={deleteModal} heading={t("edit.deleteHeading")}>
        <s-stack gap="base">
          {deleteFailed && props.saveError ? (
            <SaveFailedBanner
              draft={draft}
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
    </main>
  )
}

type SignalSectionProps = {
  scopes?: AdminApi["scopes"]
  query: AdminApi["query"]
  policies: TrustSignalsData["policies"]
  t: Translate
  draft: TrustSignal
  update(changes: Partial<TrustSignal>): void
  set: ValuesSet
  sample: StoreValues
  errorFor(field: SignalProblem["field"]): string | undefined
}

/** Icon, sentence with its store values, detail and link. */
function SignalSection({ scopes, query, policies, t, draft, update, set, sample, errorFor }: SignalSectionProps) {
  const used = valueNames(`${draft.text} ${draft.detail}`).filter(isTrustSignalValue)
  const notSet = used.filter((value) => !set[value])
  const typed = typedValues(draft.text, sample)
  const [icons, showIcons] = useState(false)
  const [linked, link] = useState(!!draft.link || draft.kind === "local-delivery")
  return (
    <section className="trust-card">
      <Bindings query={query} draft={draft} t={t} update={update} sample={sample} error={errorFor}>
        <div className="trust-pair trust-icon-pair">
          <div className="trust-field">
            <span>{t("edit.icon")}</span>
            <s-button onClick={() => showIcons(!icons)}>
              <span className="trust-inline">
                {draft.icon ? <SignalIcon icon={draft.icon} size={16} /> : null}
                {draft.icon ? t("edit.iconNames." + draft.icon) : t("edit.noIcon")}
              </span>
            </s-button>
          </div>
          <s-text-field
            label={t("dynamic.signalName")}
            maxLength={80}
            value={draft.name ?? ""}
            onInput={(e) => update({ name: e.currentTarget.value })}
          />
        </div>
        {icons ? (
          <s-grid gridTemplateColumns="repeat(auto-fill, minmax(40px, 1fr))" gap="small-200">
            {[null, ...trustSignalIcons].map((icon) => (
              <s-press-button
                key={icon ?? "none"}
                pressed={draft.icon === icon}
                accessibilityLabel={icon ? t("edit.iconNames." + icon) : t("edit.noIcon")}
                onClick={() => {
                  update({ icon })
                  showIcons(false)
                }}
              >
                {icon ? <SignalIcon icon={icon} /> : <s-icon type="minus" />}
              </s-press-button>
            ))}
          </s-grid>
        ) : null}
      </Bindings>
      <s-stack gap="base">
        <s-stack gap="small-200">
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

        {draft.detail && draft.detail.includes("{") ? (
          <s-checkbox
            label={t("dynamic.hideDetail")}
            checked={!!draft.hideMissingDetail}
            onChange={(e) => update({ hideMissingDetail: e.currentTarget.checked })}
          />
        ) : null}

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

        {!linked ? (
          <s-button variant="tertiary" onClick={() => link(true)}>
            {t("dynamic.addLink")}
          </s-button>
        ) : (
          <div className="trust-field">
            <div className="trust-toolbar">
              <span>{t("edit.link")}</span>
              <PageBrowser query={query} scopes={scopes} t={t} onSelect={(path) => update({ link: path })} />
            </div>
            <s-text-field
              labelAccessibilityVisibility="exclusive"
              id={fieldIds.link}
              label={t("edit.link")}
              value={draft.link}
              details={t("edit.linkHelp")}
              error={errorFor("link")}
              onInput={(event) => update({ link: event.currentTarget.value })}
            />
          </div>
        )}
        {linked && policies?.length ? (
          <s-stack direction="inline" gap="small-200">
            {policies.map((policy) => (
              <s-button key={policy.type} variant="tertiary" onClick={() => update({ link: policy.path })}>
                {t(policy.type === "REFUND_POLICY" ? "edit.refund" : "edit.shipping")}
              </s-button>
            ))}
          </s-stack>
        ) : null}
      </s-stack>
    </section>
  )
}

/**
 * One place: its checkbox, and once checked, whether the live theme shows it, with a button to add the block where
 * it's missing. The Thank you page has the checkout editor instead, and says when checkout lacks a value the signal uses.
 */
function PlaceChoice({
  divider,
  t,
  i18n,
  appId,
  place,
  checked,
  lacks,
  theme,
  onChange
}: {
  divider: boolean
  t: Translate
  i18n: I18n
  appId: string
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
  if (status?.kind === "partial") {
    details = partialTemplateText(t, i18n, status.missing) + ". " + t("where.checkTemplate")
  }
  let addBlock: string | undefined
  if (status?.kind === "missing") {
    addBlock = status.template
  } else if (status?.kind === "partial") {
    addBlock = status.templates[0]
  }
  return (
    <s-box
      paddingBlock="small-300"
      borderStyle={divider ? "solid none none none" : "none"}
      borderWidth="base"
      borderColor="base"
    >
      {/* On a phone, the status and button go under the place so its name and details keep the row's width. */}
      <s-query-container>
        <s-grid
          gridTemplateColumns="@container (inline-size > 400px) 1fr auto, 1fr"
          gap="small-300"
          alignItems="center"
        >
          <s-checkbox
            label={t(`places.${place}`)}
            details={details}
            checked={checked}
            onChange={(event) => onChange(event.currentTarget.checked)}
          />
          {status || place === "thank_you" ? (
            <s-stack direction="inline" gap="small-300" alignItems="center">
              {status?.kind === "theme" || status?.kind === "added" ? (
                <s-stack direction="inline" gap="small-400" alignItems="center">
                  <s-icon type="check-circle" tone="success" />
                  <s-text>{t(status.kind === "theme" ? "where.byTheme" : "where.added")}</s-text>
                </s-stack>
              ) : null}
              {status?.kind === "missing" ? <s-text color="subdued">{t("where.notAdded")}</s-text> : null}
              {addBlock !== undefined && isThemePlace(place) ? (
                <s-button
                  href={addBlockUrl(appId, place, addBlock, theme)}
                  target="_blank"
                  accessibilityLabel={t("edit.addBlockTo", { place: t(`placesLower.${place}`) })}
                >
                  {t("where.addBlock")}
                </s-button>
              ) : null}
              {place === "thank_you" ? (
                <s-stack gap="small-400">
                  <s-link href={checkoutEditorUrl} target="_blank">
                    {t("places.thank_you")}
                  </s-link>
                  <s-link href={orderEditorUrl} target="_blank">
                    {t("where.chooseOrder")}
                  </s-link>
                </s-stack>
              ) : null}
            </s-stack>
          ) : null}
        </s-grid>
      </s-query-container>
    </s-box>
  )
}

type CountriesProps = {
  t: Translate
  i18n: I18n
  countries: readonly string[]
  chosen: readonly string[]
  someCountries: boolean
  error: string | undefined
  onSomeCountries(some: boolean): void
  onChange(countries: string[]): void
}

/** Everyone, or shoppers in the countries staff pick from the ones the store ships to. */
function CountriesSection(props: CountriesProps) {
  const { t, i18n, countries, chosen } = props
  const modal = useRef<HTMLElementTagNameMap["s-modal"]>(null)
  const [search, setSearch] = useState("")
  const [picking, setPicking] = useState<string[]>([])
  const name = (code: string) => i18n.formatCountry(code)
  // Countries a signal kept after the store stopped shipping there stay listed, so staff can remove them.
  const all = [...new Set([...countries, ...chosen])].sort((a, b) => name(a).localeCompare(name(b), i18n.locale))
  const matches = all.filter((code) => name(code).toLowerCase().includes(search.trim().toLowerCase()))

  return (
    <section className="trust-card">
      <h2>{t("edit.shoppers")}</h2>
      <s-choice-list
        id={fieldIds.countries}
        name="shoppers"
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
    </section>
  )
}

type ScheduleProps = {
  t: Translate
  i18n: I18n
  timeZone: string
  startsAt: string | null
  endsAt: string | null
  error: string | undefined
  onChange(dates: Pick<TrustSignal, "startsAt" | "endsAt">): void
}

/** Start and end days in the store's time zone. An end day shows through its last minute. */
function ScheduleSection({ t, i18n, timeZone, startsAt, endsAt, error, onChange }: ScheduleProps) {
  const zone = i18n.formatTimeZone(timeZone)
  const startDay = startsAt ? dayOf(startsAt, timeZone) : ""
  const endDay = endsAt ? previousDay(dayOf(endsAt, timeZone)) : ""
  return (
    <section className="trust-card">
      <h2>{t("edit.schedule")}</h2>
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
    </section>
  )
}
