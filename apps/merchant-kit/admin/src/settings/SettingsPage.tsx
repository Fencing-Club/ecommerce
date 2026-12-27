// The shop's sending domain: adding it, the DNS records that verify it, and the name and mailbox its email comes from.
// See docs/emails.md.
import { useEffect, useRef, useState } from "preact/hooks"
import {
  type EmailIdentity,
  isValidFromName,
  isValidMailbox,
  normalizeMailbox,
  publicMailbox
} from "../../../shared/sender"
import { marketPermissions } from "../../../shared/shippingModel"
import type { Translate } from "../../../shared/translate"
import type { AdminApi } from "../adminApi"
import { SaveBar } from "../SaveBar"
import { WorkerError } from "../workerApi"
import {
  addSendingDomain,
  checkSendingDomain,
  type DomainStatus,
  fetchShopContacts,
  loadBranding,
  refreshBranding,
  saveBranding,
  loadReadiness,
  type Readiness,
  type Branding,
  loadSendingDomain,
  removeSendingDomain,
  saveSenderIdentity,
  type SendingDomain
} from "./settingsApi"

const saveBarId = "sender-save-bar"
const removeModalId = "remove-domain"
/** While Resend checks a domain, the page asks again this often, and stops after `checkPolls` tries. */
const checkPollMs = 10_000
const checkPolls = 30

const statusTones: Record<DomainStatus, "success" | "info" | "warning" | "critical"> = {
  verified: "success",
  pending: "info",
  not_started: "warning",
  temporary_failure: "warning",
  failed: "critical"
}

type Identity = { fromName: string; mailbox: string }

export function SettingsPage({ api }: { api: AdminApi }) {
  const t: Translate = (key, options) => api.i18n.translate(key, options)
  /** The shop's domain, null when it has none, or undefined until it loads. */
  const [domain, setDomain] = useState<SendingDomain | null>()
  const [loadFailed, setLoadFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [contacts, setContacts] = useState<Awaited<ReturnType<typeof fetchShopContacts>>>()
  const shopName = contacts?.name ?? ""
  const [readiness, setReadiness] = useState<Readiness>()
  const [denied, deny] = useState(false)
  const [branding, setBranding] = useState<Branding>()
  const [draft, edit] = useState<EmailIdentity>()
  const [brandError, invalid] = useState("")
  const [savingBrand, saving] = useState(false)
  const [marketPermission, offer] = useState(false)
  const [newDomain, setNewDomain] = useState("")
  const [domainError, setDomainError] = useState<string>()
  const [adding, setAdding] = useState(false)
  const [checking, setChecking] = useState(false)
  const [removing, setRemoving] = useState(false)
  const [identity, setIdentity] = useState<Identity>({ fromName: "", mailbox: "" })
  const [savingIdentity, setSavingIdentity] = useState(false)
  const removeModalRef = useRef<HTMLElementTagNameMap["s-modal"]>(null)

  const saved = domain ? { fromName: domain.sender.fromName, mailbox: domain.sender.mailbox } : undefined
  const identityDirty =
    saved !== undefined &&
    (identity.fromName.trim() !== saved.fromName || normalizeMailbox(identity.mailbox) !== saved.mailbox)
  const fromNameError = isValidFromName(identity.fromName) ? undefined : t("settings.sender.fromNameError")
  const mailboxError = isValidMailbox(identity.mailbox) ? undefined : t("settings.sender.mailboxError")

  function show(found: SendingDomain | null) {
    setDomain(found)
    setIdentity(
      found ? { fromName: found.sender.fromName, mailbox: found.sender.mailbox } : { fromName: "", mailbox: "" }
    )
  }

  useEffect(() => {
    let current = true
    api.loading(true)
    void fetchShopContacts(api)
      .then((result) => current && setContacts(result))
      .catch(() => undefined)
    void api.scopes
      ?.query()
      .then((s) => current && offer(s.optional.includes("read_markets") && !marketPermissions(new Set(s.granted)).read))
      .catch(() => undefined)
    Promise.all([loadSendingDomain(api), loadReadiness(api), loadBranding(api)])
      .then(([found, delivery, identity]) => {
        if (current) {
          setBranding(identity)
          setReadiness(delivery)
          deny(false)
          show(found)
          setLoadFailed(false)
        }
      })
      .catch((error: unknown) => {
        if (current) {
          deny(error instanceof WorkerError && error.code === "denied")
          setLoadFailed(true)
        }
      })
      .finally(() => api.loading(false))
    return () => {
      current = false
    }
  }, [api, attempt])

  // Resend checks records in the background, so the page asks again for a while after a check starts.
  const status = domain?.status
  useEffect(() => {
    if (status !== "pending") {
      return
    }
    let polls = 0
    const timer = setInterval(() => {
      polls += 1
      if (polls > checkPolls) {
        clearInterval(timer)
        return
      }
      loadSendingDomain(api)
        .then((found) => {
          if (found?.status !== "pending") {
            setDomain(found)
          }
        })
        .catch(() => undefined)
    }, checkPollMs)
    return () => clearInterval(timer)
  }, [api, status])

  const failed = () => api.toast.show(t("settings.failed"), { isError: true })

  async function addDomain(event: Event) {
    event.preventDefault()
    const value = newDomain.trim()
    if (!value) {
      setDomainError(t("settings.domain.invalid"))
      return
    }
    setAdding(true)
    try {
      show(await addSendingDomain(api, value))
      setNewDomain("")
      setDomainError(undefined)
    } catch (error) {
      if (error instanceof WorkerError && error.code === "invalid-domain") {
        setDomainError(t("settings.domain.invalid"))
      } else if (error instanceof WorkerError && error.code === "domain-taken") {
        setDomainError(t("settings.domain.taken"))
      } else if (error instanceof WorkerError && error.code === "has-domain") {
        setAttempt((count) => count + 1)
      } else {
        failed()
      }
    } finally {
      setAdding(false)
    }
  }

  async function check() {
    setChecking(true)
    try {
      if (!domain) {
        return
      }
      const found = await checkSendingDomain(api, domain.sender.resendDomainId)
      setDomain(found)
      if (found.status !== "verified") {
        api.toast.show(t("settings.domain.checking"))
      }
    } catch {
      failed()
    } finally {
      setChecking(false)
    }
  }

  async function remove() {
    setRemoving(true)
    try {
      if (!domain) {
        return
      }
      await removeSendingDomain(api, domain.sender.resendDomainId)
      show(null)
      removeModalRef.current?.hideOverlay()
      api.toast.show(t("settings.domain.removed"))
    } catch {
      failed()
    } finally {
      setRemoving(false)
    }
  }

  async function saveIdentity() {
    if (fromNameError || mailboxError || !domain) {
      api.toast.show(t("settings.sender.fixErrors"), { isError: true })
      return
    }
    setSavingIdentity(true)
    try {
      const sender = await saveSenderIdentity(api, { ...identity, resendDomainId: domain.sender.resendDomainId })
      show({ ...domain, sender: { ...domain.sender, ...sender } })
      api.toast.show(t("settings.sender.saved"))
    } catch {
      failed()
    } finally {
      setSavingIdentity(false)
    }
  }

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value)
      api.toast.show(t("settings.records.copied"))
    } catch {
      api.toast.show(t("settings.records.copyFailed"), { isError: true })
    }
  }

  if (loadFailed && domain === undefined) {
    return (
      <s-page heading={t("settings.heading")}>
        <s-banner tone="critical" heading={t(denied ? "settings.owner" : "settings.loadFailed")}>
          <s-button slot="secondary-actions" onClick={() => setAttempt((count) => count + 1)}>
            {t("tryAgain")}
          </s-button>
        </s-banner>
      </s-page>
    )
  }

  const address = domain?.sender.verified
    ? `${domain.sender.mailbox}@${domain.sender.domain}`
    : (readiness?.defaultSender ?? "")
  const contact = publicMailbox(contacts?.contactEmail)
  const reply = publicMailbox((draft ?? branding?.profile)?.replyTo) ?? contact
  const invalidReply = !!draft?.replyTo?.trim() && !publicMailbox(draft.replyTo)
  const previewAddress =
    domain?.sender.verified && !mailboxError ? normalizeMailbox(identity.mailbox) + "@" + domain.sender.domain : address
  const name = (domain?.sender.verified && !fromNameError && identity.fromName.trim()) || shopName
  async function syncBrand() {
    if (savingBrand) {
      return
    }
    saving(true)
    try {
      setBranding(await refreshBranding(api))
      api.toast.show(t("settings.brand.synced"))
    } catch {
      api.toast.show(t("settings.brand.failedSync"), { isError: true })
    } finally {
      saving(false)
    }
  }
  async function saveProfile() {
    if (!draft || !branding || savingBrand || invalidReply) {
      return
    }
    saving(true)
    invalid("")
    try {
      setBranding(await saveBranding(api, draft, branding.revision))
      edit(undefined)
      api.toast.show(t("settings.brand.saved"))
    } catch (error) {
      if (error instanceof WorkerError && error.code === "changed") {
        invalid(t("settings.brand.changed"))
      } else if (error instanceof WorkerError && error.code === "invalid-brand") {
        invalid(t("settings.brand.invalid"))
      } else {
        invalid(t("settings.failed"))
      }
    } finally {
      saving(false)
    }
  }
  const hasPriority = domain?.records.some((record) => record.priority !== undefined) ?? false

  return (
    <s-page heading={t("settings.heading")}>
      <SaveBar
        id={saveBarId}
        api={api}
        dirty={identityDirty}
        saving={savingIdentity}
        onSave={() => void saveIdentity()}
        onDiscard={() => saved && setIdentity(saved)}
      />

      <s-stack gap="base">
        <s-section heading={t("settings.domain.heading")}>
          {domain === null ? (
            <form onSubmit={(event) => void addDomain(event)}>
              <s-stack gap="base">
                <s-paragraph>{t("settings.domain.intro")}</s-paragraph>
                <s-text-field
                  label={t("settings.domain.label")}
                  placeholder={t("settings.domain.placeholder")}
                  details={t("settings.domain.details")}
                  value={newDomain}
                  error={domainError}
                  autocomplete="off"
                  onInput={(event) => {
                    setNewDomain(event.currentTarget.value)
                    setDomainError(undefined)
                  }}
                />
                <s-stack direction="inline">
                  <s-button type="submit" variant="primary" loading={adding}>
                    {t("settings.domain.add")}
                  </s-button>
                </s-stack>
              </s-stack>
            </form>
          ) : null}
          {domain ? (
            <s-stack gap="base">
              <s-stack direction="inline" justifyContent="space-between" alignItems="center" gap="base">
                <s-stack direction="inline" alignItems="center" gap="small-200">
                  <s-text type="strong">{domain.sender.domain}</s-text>
                  <s-badge tone={statusTones[domain.status]}>{t(`settings.status.${domain.status}`)}</s-badge>
                </s-stack>
                <s-button variant="tertiary" tone="critical" commandFor={removeModalId} command="--show">
                  {t("settings.domain.remove")}
                </s-button>
              </s-stack>
              {domain.status === "verified" ? (
                <s-paragraph>{t("settings.domain.verified", { address })}</s-paragraph>
              ) : (
                <>
                  <s-paragraph>{t("settings.domain.addRecords", { domain: domain.sender.domain })}</s-paragraph>
                  <s-table>
                    <s-table-header-row>
                      <s-table-header>{t("settings.records.type")}</s-table-header>
                      <s-table-header>{t("settings.records.name")}</s-table-header>
                      <s-table-header>{t("settings.records.value")}</s-table-header>
                      {hasPriority ? <s-table-header>{t("settings.records.priority")}</s-table-header> : null}
                      <s-table-header>{t("settings.records.status")}</s-table-header>
                    </s-table-header-row>
                    <s-table-body>
                      {domain.records.map((record) => (
                        <s-table-row key={`${record.type} ${record.name} ${record.value}`}>
                          <s-table-cell>{record.type}</s-table-cell>
                          <s-table-cell>
                            <CopyValue
                              value={record.name}
                              label={t("settings.records.copyName", { record: `${record.record} ${record.type}` })}
                              onCopy={copy}
                            />
                          </s-table-cell>
                          <s-table-cell>
                            <CopyValue
                              value={record.value}
                              label={t("settings.records.copyValue", { record: `${record.record} ${record.type}` })}
                              onCopy={copy}
                            />
                          </s-table-cell>
                          {hasPriority ? <s-table-cell>{record.priority ?? ""}</s-table-cell> : null}
                          <s-table-cell>
                            <s-badge tone={statusTones[record.status]}>{t(`settings.status.${record.status}`)}</s-badge>
                          </s-table-cell>
                        </s-table-row>
                      ))}
                    </s-table-body>
                  </s-table>
                  <s-stack direction="inline">
                    <s-button variant="primary" loading={checking} onClick={() => void check()}>
                      {t("settings.domain.check")}
                    </s-button>
                  </s-stack>
                </>
              )}
            </s-stack>
          ) : null}
        </s-section>

        {domain ? (
          <s-section heading={t("settings.sender.heading")}>
            <s-stack gap="base">
              <s-text-field
                label={t("settings.sender.fromName")}
                placeholder={shopName}
                details={t("settings.sender.fromNameDetails")}
                value={identity.fromName}
                error={fromNameError}
                onInput={(event) => setIdentity({ ...identity, fromName: event.currentTarget.value })}
              />
              <s-text-field
                label={t("settings.sender.mailbox")}
                suffix={`@${domain.sender.domain}`}
                details={t("settings.sender.mailboxDetails")}
                value={identity.mailbox}
                error={mailboxError}
                autocomplete="off"
                onInput={(event) => setIdentity({ ...identity, mailbox: event.currentTarget.value })}
              />
            </s-stack>
          </s-section>
        ) : null}
        {readiness && domain !== undefined && (
          <s-section heading={t("settings.delivery.heading")}>
            <s-stack gap="base">
              <s-paragraph>{t("settings.delivery.explain")}</s-paragraph>
              {(["restock", "vacation", "merge", "mergeStaff", "issues", "test"] as const).map((feature) => {
                const delayed = readiness.delayed.includes(feature)
                const needsDomain = (feature === "merge" || feature === "mergeStaff") && !domain?.sender.verified
                const email = feature === "issues" || feature === "mergeStaff" ? undefined : reply
                const label = feature === "mergeStaff" ? "Order Merge" : name.replace(/["<>\r\n]/g, "")
                let status = delayed ? "delayed" : "ready"
                if (!previewAddress) {
                  status = "unavailable"
                }
                if (needsDomain) {
                  status = "verify"
                }
                return (
                  <s-stack
                    key={feature}
                    direction="inline"
                    justifyContent="space-between"
                    alignItems="center"
                    gap="small"
                  >
                    <s-stack gap="small-500">
                      <s-text type="strong">{t(`settings.delivery.${feature}`)}</s-text>
                      {!needsDomain && previewAddress && (
                        <>
                          <s-text>
                            {label} &lt;{previewAddress}&gt;
                          </s-text>
                          <s-text color="subdued">
                            {email ? t("settings.delivery.reply", { email }) : t("settings.delivery.senderReply")}
                          </s-text>
                        </>
                      )}
                    </s-stack>
                    <s-badge tone={status === "ready" ? "success" : "warning"}>
                      {t(`settings.delivery.${status}`)}
                    </s-badge>
                  </s-stack>
                )
              })}
              {marketPermission && (
                <s-stack gap="small">
                  <s-text color="subdued">{t("settings.delivery.marketHelp")}</s-text>
                  <s-stack direction="inline">
                    <s-button
                      variant="secondary"
                      onClick={() =>
                        void api.scopes
                          ?.request(["read_markets"])
                          .then(() => setAttempt((n) => n + 1))
                          .catch(failed)
                      }
                    >
                      {t("settings.delivery.marketAccess")}
                    </s-button>
                  </s-stack>
                </s-stack>
              )}
            </s-stack>
          </s-section>
        )}
        {branding && (
          <s-section heading={t("settings.brand.heading")}>
            <s-stack gap="base">
              <s-paragraph>{t("settings.brand.explain")}</s-paragraph>
              {branding.store.unavailable ? (
                <s-text color="subdued">{t("settings.brand.unavailable")}</s-text>
              ) : (
                <s-stack direction="inline" gap="small" alignItems="center">
                  {branding.store.logo ? (
                    <img
                      src={branding.store.logo}
                      alt={t("settings.brand.storeLogo")}
                      height="36"
                      style={{ maxWidth: 130, objectFit: "contain" }}
                    />
                  ) : (
                    <s-text>{t("settings.brand.noLogo")}</s-text>
                  )}
                  <s-text>{branding.store.primary?.background ?? t("settings.brand.noColors")}</s-text>
                  <s-text color="subdued">
                    {t("settings.brand.updated", { time: new Date(branding.store.checkedAt).toLocaleString() })}
                  </s-text>
                </s-stack>
              )}
              {!draft ? (
                <s-stack direction="inline">
                  <s-button
                    variant="secondary"
                    onClick={() => {
                      invalid("")
                      edit(branding.profile)
                    }}
                  >
                    {t("settings.brand.edit")}
                  </s-button>
                  <s-button loading={savingBrand} variant="tertiary" onClick={() => void syncBrand()}>
                    {t("settings.brand.sync")}
                  </s-button>
                </s-stack>
              ) : (
                <>
                  <s-text-field
                    label={t("settings.brand.reply")}
                    value={draft.replyTo ?? ""}
                    placeholder={contact ?? ""}
                    details={
                      contact
                        ? t("settings.brand.defaultReply", { email: contact })
                        : t("settings.delivery.senderReply")
                    }
                    error={invalidReply ? t("settings.brand.invalidReply") : undefined}
                    onInput={(event) => edit({ ...draft, replyTo: event.currentTarget.value })}
                  />
                  {draft.replyTo && (
                    <s-button variant="tertiary" onClick={() => edit({ ...draft, replyTo: undefined })}>
                      {t("settings.brand.resetReply")}
                    </s-button>
                  )}
                  <s-select
                    label={t("settings.brand.style")}
                    value={draft.style ?? "standard"}
                    onChange={(event) =>
                      edit({ ...draft, style: event.currentTarget.value === "monochrome" ? "monochrome" : undefined })
                    }
                  >
                    <s-option value="standard">{t("settings.brand.standard")}</s-option>
                    <s-option value="monochrome">{t("settings.brand.monochrome")}</s-option>
                  </s-select>
                  {(["logo", "background", "foreground", "contact", "privacy", "address"] as const)
                    .filter((field) => field !== "address" || draft.style === "monochrome")
                    .map((field) => (
                      <s-text-field
                        key={field}
                        label={t(`settings.brand.${field}`)}
                        value={draft[field] ?? ""}
                        onInput={(event) =>
                          edit({
                            ...draft,
                            [field]: event.currentTarget.value,
                            showAddress: field === "address" ? undefined : draft.showAddress
                          })
                        }
                      />
                    ))}
                  {draft.style === "monochrome" && draft.address?.trim() && (
                    <s-checkbox
                      label={t("settings.brand.showAddress")}
                      checked={draft.showAddress === true}
                      onChange={(event) => edit({ ...draft, showAddress: event.currentTarget.checked })}
                    />
                  )}
                  <s-text color="subdued">{t("settings.brand.help")}</s-text>
                  {brandError && <s-banner tone="critical" heading={brandError} />}
                  <s-stack direction="inline" gap="small">
                    <s-button
                      variant="primary"
                      loading={savingBrand}
                      disabled={invalidReply}
                      onClick={() => void saveProfile()}
                    >
                      {t("settings.brand.save")}
                    </s-button>
                    <s-button variant="secondary" disabled={savingBrand} onClick={() => edit(undefined)}>
                      {t("settings.brand.cancel")}
                    </s-button>
                  </s-stack>
                </>
              )}
            </s-stack>
          </s-section>
        )}
      </s-stack>

      <s-modal
        id={removeModalId}
        ref={removeModalRef}
        heading={t("settings.domain.removeHeading", { domain: domain?.sender.domain ?? "" })}
      >
        <s-paragraph>{t("settings.domain.removeBody")}</s-paragraph>
        <s-button
          slot="primary-action"
          variant="primary"
          tone="critical"
          loading={removing}
          onClick={() => void remove()}
        >
          {t("settings.domain.removeConfirm")}
        </s-button>
        <s-button slot="secondary-actions" commandFor={removeModalId} command="--hide">
          {t("settings.domain.cancel")}
        </s-button>
      </s-modal>
    </s-page>
  )
}

/**
 * A DNS value staff copy into their DNS provider, with a button that copies it. A long one, such as a DKIM key, ends in
 * an ellipsis; the button copies all of it.
 */
function CopyValue({ value, label, onCopy }: { value: string; label: string; onCopy(value: string): void }) {
  return (
    <s-stack direction="inline" alignItems="center" gap="small-300">
      <s-text>
        <code
          style={{
            display: "block",
            maxInlineSize: "320px",
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap"
          }}
        >
          {value}
        </code>
      </s-text>
      <s-button variant="tertiary" icon="clipboard" accessibilityLabel={label} onClick={() => onCopy(value)} />
    </s-stack>
  )
}
