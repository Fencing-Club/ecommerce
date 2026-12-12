// The shop's sending domain: adding it, the DNS records that verify it, and the name and mailbox its email comes from.
// See docs/emails.md.
import { useEffect, useRef, useState } from "preact/hooks"
import type { Translate } from "../../../shared/PackPriceTable"
import { isValidFromName, isValidMailbox, normalizeMailbox } from "../../../shared/sender"
import type { AdminApi } from "../adminApi"
import { SaveBar } from "../SaveBar"
import { WorkerError } from "../workerApi"
import {
  addSendingDomain,
  checkSendingDomain,
  type DomainStatus,
  fetchShopName,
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
  const [shopName, setShopName] = useState("")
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
    void fetchShopName(api)
      .then((name) => current && setShopName(name))
      .catch(() => undefined)
    loadSendingDomain(api)
      .then((found) => {
        if (current) {
          show(found)
          setLoadFailed(false)
        }
      })
      .catch(() => current && setLoadFailed(true))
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

  useEffect(() => {
    if (identityDirty) {
      api.saveBar.show(saveBarId)
    } else {
      api.saveBar.hide(saveBarId)
    }
  }, [api, identityDirty])
  useEffect(() => () => api.saveBar.hide(saveBarId), [api])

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
      const found = await checkSendingDomain(api)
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
      await removeSendingDomain(api)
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
      const sender = await saveSenderIdentity(api, identity)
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
        <s-banner tone="critical" heading={t("settings.loadFailed")}>
          <s-button slot="secondary-actions" onClick={() => setAttempt((count) => count + 1)}>
            {t("tryAgain")}
          </s-button>
        </s-banner>
      </s-page>
    )
  }

  const address = domain ? `${normalizeMailbox(identity.mailbox) || domain.sender.mailbox}@${domain.sender.domain}` : ""
  const hasPriority = domain?.records.some((record) => record.priority !== undefined) ?? false

  return (
    <s-page heading={t("settings.heading")}>
      <SaveBar
        id={saveBarId}
        t={t}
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
