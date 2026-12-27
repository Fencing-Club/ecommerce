import { useEffect, useState, useRef } from "preact/hooks"
import "./structuredData.css"
import { type Closure, type Contact, type StoreFacts } from "../../../shared/storeFacts"
import { publicIdentity, syncStoreFacts } from "../../../shared/storeFactsSync"
import type { StorefrontCheck } from "../../../shared/storefrontCheck"
import type { Translate } from "../../../shared/translate"
import type { AdminApi } from "../adminApi"
import { SaveBar } from "../SaveBar"
import { SectionSwitcher } from "../SectionSwitcher"
import { sendJson, workerJson, WorkerError } from "../workerApi"
import { Accordion } from "./Accordion"
import { SupportSection, HoursSection } from "./ContactSection"
import { CoverageSection } from "./CoverageSection"
import { EmbedBanners, EmbedCard } from "./EmbedCard"
import { type Draft, draftErrors, draftFrom, factsFrom, type FieldErrors } from "./factsForm"
import { GooglePanel } from "./GooglePanel"
import type { View } from "./googleUi"
import { IssuesCard } from "./issues/IssuesCard"
import { deferReview, ProductStatus, PublicationSetup } from "./PublicationSetup"
import { ReturnsSection } from "./ReturnsSection"
import { ShippingSection, ClosuresSection, closureDates } from "./ShippingSection"
import { checkStorefront, embedEditorLink, fetchShopDetails, type ShopDetails } from "./structuredDataApi"
import { ClosureDialog, CodeDialog, ContactDialog, CountriesDialog } from "./StructuredDataDialogs"
import { publicationGroups, type StoreSeen, returnWindow, summaryGroups } from "./summary"

const saveBarId = "structured-data-save-bar"

const sections = ["overview", "coverage", "returns", "shipping", "contact", "google"] as const
type Section = (typeof sections)[number]
function sectionOf(field: string): Section {
  if (field.startsWith("returns.")) {
    return "returns"
  }
  return field.startsWith("transit.") ? "shipping" : "contact"
}

type Loaded = { facts: StoreFacts; shop: ShopDetails }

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

/** Only suggest destinations with nationwide delivery coverage. */
const shippingCountries = (facts: StoreFacts) => [
  ...new Set(
    (facts.shipping?.zones ?? [])
      .filter((zone) => !zone.withheld && !zone.regions?.length)
      .flatMap(({ countries }) => countries)
  )
]

const summaryIcons = {
  store: "store",
  delivery: "delivery",
  calendar: "calendar",
  chat: "person",
  location: "location",
  return: "undo"
} as const

export function StructuredDataPage({ api }: { api: AdminApi }) {
  const t: Translate = (name, options) => api.i18n.translate(`structuredData.${name}`, options)
  const [coveragePath, setCoveragePath] = useState(
    () => new URLSearchParams(location.search).get("coverage") || undefined
  )
  const [google, setGoogle] = useState<View>({ page: "connections" })
  const initial = new URLSearchParams(location.search).get("section") === "google" ? "google" : "overview"
  const [section, setSection] = useState<Section>(coveragePath ? "coverage" : initial)
  const [failure, setFailure] = useState<string>()
  const [inspection, setInspection] = useState(0)
  const [remove, setRemove] = useState<{ name: string; apply(): void }>()
  const publicDetails = useRef<HTMLElementTagNameMap["s-checkbox"]>(null)
  const dialog = useRef<HTMLElementTagNameMap["s-modal"]>(null)
  const [loaded, setLoaded] = useState<Loaded>()
  const [loadFailed, setLoadFailed] = useState(false)
  const [reviewed, setReviewed] = useState<boolean>()
  const [reviewing, setReviewing] = useState(false)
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
    return () => {
      current = false
    }
  }, [api, reloads])
  useEffect(() => {
    let current = true
    setCheck(undefined)
    checkStorefront(api).then(
      (found) => current && setCheck(found),
      () => current && setCheck("failed")
    )
    return () => {
      current = false
    }
  }, [api, reloads, inspection])

  const edited = Boolean(loaded && draft && JSON.stringify(draft) !== JSON.stringify(draftFrom(loaded.facts)))
  const approved = reviewed ?? (!edited && Boolean(loaded?.facts.publication))
  const dirty = edited || approved !== Boolean(loaded?.facts.publication)

  if (loadFailed) {
    return (
      <s-page inlineSize="large">
        <div className="sd-page">
          <header className="sd-header">
            <h1>{t("heading")}</h1>
          </header>
          <s-banner tone="critical" heading={t("loadFailed.heading")}>
            {t("loadFailed.body")}
            <s-button slot="secondary-actions" onClick={() => setReloads((count) => count + 1)}>
              {api.i18n.translate("tryAgain")}
            </s-button>
          </s-banner>
        </div>
      </s-page>
    )
  }
  if (!loaded || !draft) {
    return (
      <s-page inlineSize="large">
        <div className="sd-page">
          <header className="sd-header">
            <h1>{t("heading")}</h1>
          </header>
          <section className="sd-card">
            <s-stack direction="inline" gap="base">
              <s-spinner accessibilityLabel={t("loading")} />
              <s-text>{t("loading")}</s-text>
            </s-stack>
          </section>
        </div>
      </s-page>
    )
  }

  const { facts, shop } = loaded
  const validation = draftErrors(draft)
  const errors: FieldErrors = attempted ? validation : {}
  const showInvalid = (field: string) => {
    setSection(sectionOf(field))
    requestAnimationFrame(() => {
      const control = document.querySelector<HTMLElement>("[data-invalid-fact]")
      control?.scrollIntoView({ block: "center" })
      control?.focus()
    })
  }
  const error = (field: string) => (errors[field] ? t(errors[field]) : undefined)
  const update = (patch: Partial<Draft>) => {
    setReviewed(undefined)
    setDraft({ ...draft, ...patch })
  }
  const checked = typeof check === "object" && check.status === "checked" ? check : undefined
  /** What search engines will see once the form is saved, as Shopify's own listing previews show edits before saving. */
  const preview = factsFrom(draft, facts, shop.currencyCode)

  const identity = publicIdentity(shop, preview.hours.length > 0)
  const cannotPublish =
    Boolean(preview.hours.length && (!identity.address[0] || !identity.address[5])) ||
    !checked?.active ||
    checked.origin !== identity.url ||
    Boolean(checked.home)
  const blockedMessage = checked?.home && !checked.embed ? "publish.provided" : "publish.blocked"
  const publicationHint = approved ? "publish.scope" : "publish.paused"
  async function save() {
    if (!draft || !loaded || saving) {
      return
    }
    if (approved && cannotPublish) {
      api.toast.show(t("setup.verify"), { isError: true })
      return
    }
    setAttempted(true)
    const first = Object.keys(validation)[0]
    if (first) {
      showInvalid(first)
      api.toast.show(t("fixFields"), { isError: true })
      return
    }
    setFailure(undefined)
    setSaving(true)
    try {
      const stored = await workerJson<StoreFacts>(
        api,
        "/api/structured-data/facts",
        sendJson("PUT", {
          original: loaded.facts,
          ...(approved ? { review: identity } : {}),
          entered: factsFrom(draft, loaded.facts, loaded.shop.currencyCode)
        })
      )
      setReviewed(undefined)
      setReviewing(false)
      deferReview(loaded.shop.url, false)
      setLoaded({ ...loaded, facts: stored })
      setDraft((current) => (current === draft ? draftFrom(stored) : current))
      setInspection((count) => count + 1)
      api.toast.show(t("saved"))
      setAttempted(false)
    } catch (cause) {
      const failures: Record<number, string> = { 403: "permission", 409: "changed" }
      setFailure(cause instanceof WorkerError ? (failures[cause.status] ?? "saveFailed") : "saveFailed")
    } finally {
      setSaving(false)
    }
  }

  function discard() {
    setReviewed(undefined)
    setReviewing(false)
    if (loaded) {
      setDraft(draftFrom(loaded.facts))
      if (failure === "changed") {
        setLoaded(undefined)
        setDraft(undefined)
        setReloads((count) => count + 1)
      }
      setFailure(undefined)
      setAttempted(false)
    }
  }

  const askRemove = (name: string, apply: () => void) => {
    setRemove({ name, apply })
    dialog.current?.showOverlay()
  }
  const titles = (key: Section) => t(`sections.${key}`)
  const showDraft = dirty && Object.keys(validation).length === 0
  const displayed = showDraft ? preview : facts
  const seen = storeSeen(checked)
  const groups = summaryGroups(api.i18n, displayed, shop, seen)
  const invalid = Object.keys(errors)[0]
  const details = {
    returns: returnWindow(api.i18n, displayed.returns),
    shipping: t("zones", { count: displayed.shipping?.zones.length ?? 0 }),
    contact: t("otherContacts", { count: displayed.contacts.length })
  }
  const icons = { returns: "undo", shipping: "delivery", contact: "clock" } as const
  const embedLink = embedEditorLink(api.appId)
  const themeName = checked?.theme
  const overview = section === "overview"
  const embedOff = checked?.configured === false && !checked.active && !checked.embed
  const productActive = Boolean(checked?.active && checked.productMarkup)
  const published = Boolean(facts.publication && checked?.embed)
  const overviewDetails =
    overview && (embedOff || (productActive && !facts.publication && !checked?.embed && !reviewing && !approved))
  const guide = overviewDetails && (embedOff || !checked?.home)
  const reviewPanel = overview && productActive && (reviewing || approved || published)
  const inlineApproval = reviewPanel && !facts.publication && !edited
  const showSaveBar = dirty && (!inlineApproval || failure === "changed")
  const waitingMessage = cannotPublish ? blockedMessage : "setup.waitingBody"
  const stopPublishing = approved ? (
    <div className="sd-setup-actions">
      <s-button disabled={saving} onClick={() => setReviewed(false)}>
        {t("setup.stop")}
      </s-button>
    </div>
  ) : (
    <s-text>{t("setup.withdraw")}</s-text>
  )
  const reviewRows = [
    { title: t("setup.contact"), value: identity.email || identity.phone || t("store.noEmail"), section: "contact" },
    {
      title: t("setup.visits"),
      value: identity.address.length ? identity.address.filter(Boolean).join(", ") : t("setup.hidden"),
      section: "contact"
    },
    { title: titles("shipping"), value: details.shipping, section: "shipping" },
    { title: titles("returns"), value: details.returns, section: "returns" }
  ] as const
  function reviewDetails() {
    setReviewing(true)
    requestAnimationFrame(() => document.querySelector<HTMLElement>(".sd-review h2[tabindex]")?.focus())
  }
  function reviewLater() {
    deferReview(shop.url, true)
    setReviewed(undefined)
    setReviewing(false)
    setFailure(undefined)
    requestAnimationFrame(() => document.querySelector<HTMLButtonElement>(".sd-publication-status button")?.focus())
  }
  const retry = () => setInspection((count) => count + 1)
  const embedCard = (
    <EmbedCard
      onReview={!cannotPublish && !approved && !saving ? () => publicDetails.current?.focus() : undefined}
      onRetry={retry}
      t={t}
      check={check}
      themeName={themeName}
      shopUrl={shop.url}
      dirty={dirty}
      embedLink={embedLink}
      onShowCode={setCode}
    />
  )

  return (
    <s-page inlineSize="large">
      <SaveBar
        id={saveBarId}
        api={api}
        dirty={showSaveBar}
        saving={saving}
        onSave={() => void save()}
        onDiscard={discard}
      />

      <div className="sd-page">
        <header className="sd-header">
          <h1>{t("heading")}</h1>
          {!showSaveBar ? <s-button href="/structured-data/issues">{t("viewIssues")}</s-button> : null}
        </header>
        <SectionSwitcher
          fullWidth
          label={t("section")}
          options={sections.map((id) => ({ id, label: titles(id) }))}
          selected={section}
          selectedLabel={(name) => t("selected", { section: name })}
          onSelect={(value) => {
            setSection(value)
            setGoogle({ page: "connections" })
          }}
          disabled={saving}
        />
        {failure ? (
          <s-banner tone="critical" heading={t(failure)}>
            {failure === "changed" ? (
              t("changedHelp")
            ) : (
              <s-button slot="secondary-actions" disabled={saving} onClick={() => void save()}>
                {api.i18n.translate("tryAgain")}
              </s-button>
            )}
          </s-banner>
        ) : null}
        {invalid ? (
          <s-banner tone="critical" heading={t("fixFields")}>
            {error(invalid)}
            <s-button slot="secondary-actions" onClick={() => showInvalid(invalid)}>
              {titles(sectionOf(invalid))}
            </s-button>
          </s-banner>
        ) : null}
        <EmbedBanners
          t={t}
          check={checked}
          showActivation={!guide}
          themeName={themeName}
          embedLink={embedLink}
          onShowCode={setCode}
        />
        {guide ? (
          <PublicationSetup
            t={t}
            shopUrl={shop.url}
            active={productActive}
            blocked={cannotPublish ? blockedMessage : undefined}
            embedLink={embedLink}
            onRetry={retry}
            onReview={reviewDetails}
          />
        ) : null}
        {section === "google" ? (
          <GooglePanel
            api={api}
            zone={shop.timeZone}
            initial={google}
            dirty={dirty}
            onCoverage={(path) => {
              setCoveragePath(path)
              setSection("coverage")
            }}
          />
        ) : null}
        {section === "coverage" ? (
          <CoverageSection
            api={api}
            initialPath={coveragePath}
            zone={shop.timeZone}
            onGoogle={(view) => {
              setGoogle(view)
              setSection("google")
            }}
          />
        ) : null}
        {section !== "coverage" && section !== "google" && (
          <div className={overviewDetails ? "sd-columns sd-overview" : "sd-columns"}>
            <div className="sd-column">
              {section === "overview" ? (
                <>
                  <IssuesCard api={api} timeZone={shop.timeZone} />
                  {!overviewDetails ? <StoreDetails t={t} shop={shop} seen={seen} visitable={draft.visitable} /> : null}

                  <section className="sd-card">
                    <s-stack gap="base">
                      <h2>{t("manage")}</h2>
                      <div className="sd-rows">
                        {(["returns", "shipping", "contact"] as const).map((key) => (
                          <DetailRow
                            key={key}
                            icon={icons[key]}
                            heading={titles(key)}
                            body={details[key]}
                            action={{
                              label: t("actions.edit"),
                              name: t("editSection", { section: titles(key) }),
                              onClick: () => setSection(key)
                            }}
                          />
                        ))}
                      </div>
                    </s-stack>
                  </section>
                </>
              ) : null}
              {section === "returns" ? (
                <>
                  <ReturnsSection
                    api={api}
                    t={t}
                    returns={draft.returns}
                    countries={shippingCountries(facts)}
                    error={error}
                    onChange={(returns) => update({ returns })}
                    onEditCountries={opened}
                  />

                  {draft.returns ? (
                    <s-box>
                      <s-button
                        variant="tertiary"
                        tone="critical"
                        onClick={() => askRemove(t("policyName"), () => update({ returns: undefined }))}
                      >
                        {t("removePolicy")}
                      </s-button>
                    </s-box>
                  ) : null}
                </>
              ) : null}
              {section === "shipping" ? (
                <>
                  <ShippingSection
                    api={api}
                    t={t}
                    draft={draft}
                    zones={facts.shipping?.zones ?? []}
                    productRates={facts.shipping?.productRates}
                    issue={facts.shipping?.issue}
                    dirty={dirty}
                    reload={() => setReloads((count) => count + 1)}
                    fulfillmentDays={facts.shipping?.fulfillmentDays}
                    timeZone={shop.timeZone}
                    error={error}
                    onChange={update}
                  />

                  <ClosuresSection
                    api={api}
                    t={t}
                    draft={draft}
                    vacation={shop.vacation}
                    askRemove={askRemove}
                    onChange={update}
                    onEdit={(index) => {
                      setEditingClosure(index)
                      opened()
                    }}
                  />
                </>
              ) : null}
              {section === "contact" ? (
                <>
                  <SupportSection
                    askRemove={askRemove}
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

                  <HoursSection
                    address={shop.address.lines.join(", ")}
                    api={api}
                    t={t}
                    draft={draft}
                    error={error}
                    onChange={update}
                  />
                </>
              ) : null}
              <s-modal id="remove-fact" ref={dialog} heading={t("removeHeading", { name: remove?.name ?? "" })}>
                <s-paragraph>{t("removeHelp")}</s-paragraph>
                <s-button slot="secondary-actions" commandFor="remove-fact" command="--hide">
                  {t("cancel")}
                </s-button>
                <s-button
                  slot="primary-action"
                  variant="primary"
                  tone="critical"
                  commandFor="remove-fact"
                  command="--hide"
                  onClick={() => remove?.apply()}
                >
                  {t("removeAction")}
                </s-button>
              </s-modal>
            </div>
            <aside className={reviewPanel ? "sd-column sd-review" : "sd-column"}>
              {overviewDetails ? <StoreDetails t={t} shop={shop} seen={seen} visitable={draft.visitable} /> : null}
              {!overviewDetails && !reviewPanel ? embedCard : null}
              {!overviewDetails ? (
                <section className="sd-card">
                  <s-stack gap={reviewPanel ? "base" : "small-200"}>
                    {reviewPanel ? (
                      <>
                        <ProductStatus t={t} compact />
                        <s-text color="subdued">{t("setup.productBody")}</s-text>
                        <s-divider />
                        <div className="sd-setup-label">
                          <s-icon
                            type={published ? "check-circle" : "clock"}
                            tone={published ? "success" : "warning"}
                          />
                          <h2 tabIndex={-1}>{t("store.heading")}</h2>
                          <s-badge tone={published ? "success" : "warning"}>
                            {t(published ? "setup.active" : "setup.waiting")}
                          </s-badge>
                        </div>
                        <s-text color="subdued">{t(published ? "setup.published" : waitingMessage)}</s-text>
                        {reviewRows.map((row) => (
                          <div key={row.title} className="sd-review-row">
                            <div>
                              <s-text color="subdued">{row.title}</s-text>
                              <div>{row.value}</div>
                            </div>
                            <button
                              type="button"
                              className="sd-edit"
                              disabled={saving}
                              aria-label={t("editSection", { section: row.title })}
                              onClick={() => setSection(row.section)}
                            >
                              {t("actions.edit")}
                            </button>
                          </div>
                        ))}
                      </>
                    ) : (
                      <h2>{t("publish.heading")}</h2>
                    )}
                    <Accordion label={t("publish.review")}>
                      <div className="sd-publication">
                        {publicationGroups(api.i18n, preview, identity).map(({ title, details, note }, index) => (
                          <div className="sd-summary-group" key={index}>
                            <h3>{title}</h3>
                            <dl>
                              {details.map(({ label, value }, row) => (
                                <div key={row}>
                                  <dt>{label}</dt>
                                  <dd>{value}</dd>
                                </div>
                              ))}
                            </dl>
                            {note ? <p className="sd-caption">{note}</p> : null}
                          </div>
                        ))}
                        {!approved ? <p className="sd-caption">{t("publish.scope")}</p> : null}
                      </div>
                    </Accordion>
                    {reviewPanel && published && !edited ? (
                      stopPublishing
                    ) : (
                      <>
                        <s-checkbox
                          ref={publicDetails}
                          checked={approved}
                          disabled={saving || (!approved && cannotPublish)}
                          label={t("publish.confirm")}
                          onChange={(event) => setReviewed(event.currentTarget.checked)}
                        />
                        {inlineApproval && failure !== "changed" ? (
                          <div className="sd-setup-actions">
                            <s-button disabled={saving} onClick={reviewLater}>
                              {t("setup.later")}
                            </s-button>
                            <s-button
                              variant="primary"
                              disabled={!approved || cannotPublish || saving}
                              onClick={() => void save()}
                            >
                              {t("setup.publish")}
                            </s-button>
                          </div>
                        ) : (
                          <s-text color="subdued">{t(cannotPublish ? blockedMessage : publicationHint)}</s-text>
                        )}
                      </>
                    )}
                  </s-stack>
                </section>
              ) : null}
              {reviewPanel && facts.publication ? embedCard : null}
              {!overview || showSaveBar ? (
                <section className="sd-card sd-summary">
                  <h2>{t(showDraft ? "unsaved" : "summary.heading")}</h2>
                  {groups.map(({ icon, title, details }) => {
                    const compact = icon === "location" || icon === "chat" || icon === "calendar"
                    const limit = icon === "delivery" ? 6 : details.length
                    const rows = details.map(({ label, value, zoneId }) => (
                      <div key={zoneId ?? label}>
                        <dt>{label}</dt>
                        <dd>{value}</dd>
                      </div>
                    ))
                    return (
                      <div className={compact ? "sd-summary-group sd-compact" : "sd-summary-group"} key={icon}>
                        <h3>
                          <s-icon type={summaryIcons[icon]} tone="neutral" />
                          {title}
                        </h3>
                        {rows.length ? <dl>{rows.slice(0, limit)}</dl> : null}
                        {rows.length > limit ? (
                          <Accordion label={t("summary.moreZones", { count: rows.length - limit })}>
                            <dl>{rows.slice(limit)}</dl>
                          </Accordion>
                        ) : null}
                      </div>
                    )
                  })}
                  <p className="sd-caption">{t("summary.note")}</p>
                </section>
              ) : null}
            </aside>
          </div>
        )}
      </div>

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
        closures={closureDates(draft, shop.vacation).filter((_, index) => index !== editingClosure)}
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

function DetailRow({
  icon,
  heading,
  body,
  action
}: {
  icon: HTMLElementTagNameMap["s-icon"]["type"]
  heading: string
  body: string
  action: { href: string; label: string } | { onClick(): void; label: string; name: string }
}) {
  return (
    <div className="sd-detail">
      <span className="sd-detail-icon">
        <s-icon type={icon} tone="neutral" />
      </span>
      <div className="sd-detail-copy">
        <strong>{heading}</strong>
        <span>{body}</span>
      </div>
      {"href" in action ? (
        <s-link href={action.href}>{action.label}</s-link>
      ) : (
        <button className="sd-edit" type="button" aria-label={action.name} onClick={action.onClick}>
          {action.label}
        </button>
      )}
    </div>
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
    <section className="sd-card">
      <s-stack gap="base">
        <h2>{t("store.heading")}</h2>
        <s-paragraph color="subdued">{t("store.intro")}</s-paragraph>
        <div className="sd-rows">
          <DetailRow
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
            icon="clipboard-checklist"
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
        </div>
      </s-stack>
    </section>
  )
}
