import { useEffect, useState, useRef } from "preact/hooks"
import { sameMarket, type Account, type Market, type Selection, type Service } from "../../../shared/googleComparisons"
import type { AdminApi } from "../adminApi"
import { sendJson, workerJson } from "../workerApi"
import { errorText, googlePath, words } from "./googleUi"

type GoogleSetupProps = {
  api: AdminApi
  service: Service
  reuse: boolean
  previous?: string
  saved?: Market
  popup?: Window | null
  onClose: (done: boolean) => void
}
export function GoogleSetup({ api, service, reuse, previous, saved, popup, onClose }: GoogleSetupProps) {
  const t = words(api)
  const modal = useRef<HTMLElementTagNameMap["s-modal"]>(null)
  const [selection, setSelection] = useState<Selection>()
  const [chosen, setChosen] = useState<Account>()
  const [picked, setPicked] = useState<string>()
  const [market, setMarket] = useState<Market>(
    saved ?? { country: "", language: "", label: "", destination: "FREE_LISTINGS" }
  )
  const [search, setSearch] = useState("")
  const [error, setError] = useState("")
  const [saving, setSaving] = useState(false)
  const windowRef = useRef(popup)
  const [start, setStart] = useState({ reuse })
  const [cursor, setCursor] = useState("")
  const sessionRef = useRef("")
  const doneRef = useRef(false)
  const post = <T,>(action: string, values: object = {}, signal?: AbortSignal) =>
    workerJson<T>(
      api,
      googlePath + "/" + action,
      sendJson("POST", { service, session: sessionRef.current, ...values }, signal)
    )
  useEffect(() => {
    modal.current?.showOverlay()
  }, [])
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    const login = windowRef.current
    const translate = words(api)
    const request = <T,>(action: string, values: object) =>
      workerJson<T>(
        api,
        googlePath + "/" + action,
        sendJson("POST", { service, session: sessionRef.current, ...values }, signal)
      )
    let timer: number | undefined
    const deadline = Date.now() + 600000
    const failed = (err: unknown) => {
      if (!signal.aborted) {
        setError(errorText(err, translate))
      }
    }
    async function poll() {
      if (signal.aborted) {
        return
      }
      if (Date.now() > deadline) {
        setError(translate("timeout"))
        return
      }
      const next = await request<Selection>("choose", { cursor })
      if (signal.aborted) {
        return
      }
      if (next.status === "waiting") {
        timer = window.setTimeout(() => void poll().catch(failed), 2500)
      } else if (next.status === "ready") {
        setSelection((current) => {
          if (next.service === "merchant" && current?.status === "ready" && current.service === "merchant" && cursor) {
            return { ...next, accounts: [...current.accounts, ...next.accounts] }
          }
          return next
        })
      } else {
        setError(translate(next.status))
      }
    }
    async function begin() {
      if (!login && !start.reuse) {
        setError(translate("blocked"))
        return
      }
      if (cursor) {
        await poll()
        return
      }
      if (login) {
        login.opener = null
      }
      const opened = await request<{ url: string | null; session: string }>("begin", { reuse: start.reuse })
      if (signal.aborted) {
        return
      }
      sessionRef.current = opened.session
      if (login && opened.url) {
        login.location.replace(opened.url)
      }
      await poll()
    }
    void begin().catch((err) => {
      login?.close()
      failed(err)
    })
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [start, cursor, api, service])
  function close() {
    if (!doneRef.current && sessionRef.current) {
      void post("cancel").catch(() => undefined)
    }
    windowRef.current?.close()
    onClose(doneRef.current)
  }
  const other = () => {
    windowRef.current?.close()
    sessionRef.current = ""
    setChosen(undefined)
    setPicked(undefined)
    setCursor("")
    setSelection(undefined)
    setSearch("")
    setError("")
    windowRef.current = window.open("about:blank", "_blank")
    setStart({ reuse: false })
  }
  const searchSite = selection?.status === "ready" && selection.service === "search" ? selection : undefined
  const accounts = selection?.status === "ready" && selection.service === "merchant" ? selection : undefined
  const filtered = accounts?.accounts.filter((a) =>
    (a.name + " " + a.id).toLowerCase().includes(search.trim().toLowerCase())
  )
  const eligible = accounts?.accounts.filter((account) => account.matches) ?? []
  const preferred = picked ?? (start.reuse ? previous : undefined)
  const recommended = preferred ?? (eligible.length === 1 && !accounts?.next ? eligible[0].id : undefined)
  const selectedAccount = filtered?.find((account) => account.matches && account.id === recommended)
  const picking = accounts && !chosen && !error
  const valid =
    !!searchSite?.property ||
    (!!chosen &&
      !(start.reuse && chosen.id === previous && saved && sameMarket(saved, market)) &&
      /^[A-Z]{2}$/.test(market.country) &&
      /^[a-z]{2}$/.test(market.language) &&
      /^[A-Z0-9_-]{1,20}$/.test(market.label))
  async function confirm() {
    if (saving || !valid) {
      return
    }
    setSaving(true)
    try {
      const result = await post<string>(
        "confirm",
        searchSite
          ? { scope: searchSite.scope, property: searchSite.property }
          : { selection: { account: chosen?.id, market } }
      )
      if (result !== "connected") {
        setError(t("changed"))
        return
      }
      doneRef.current = true
      api.toast.show(t("success", { service: t(service) }))
      modal.current?.hideOverlay()
    } catch (err) {
      setError(errorText(err, t))
    } finally {
      setSaving(false)
    }
  }
  let title = "signIn"
  if (error) {
    title = "attention"
  } else if (chosen) {
    title = "chooseMarket"
  } else if (accounts) {
    title = "chooseAccount"
  } else if (searchSite) {
    title = "confirmSite"
  }
  return (
    <s-modal ref={modal} id="sd-google-setup" heading={t(title)} onAfterHide={close}>
      <div className={picking ? "sg-stack sg-pick" : "sg-stack"}>
        {error ? <s-banner tone="critical">{error}</s-banner> : null}
        {!error && chosen && (
          <>
            <div className="sg-row">
              <strong>
                {chosen.name} ({chosen.id})
              </strong>
              <s-button variant="tertiary" disabled={saving} onClick={() => setChosen(undefined)}>
                {t("changeAccount")}
              </s-button>
            </div>
            <div className="sg-controls">
              {(["country", "language", "label"] as const).map((key) => (
                <s-text-field
                  key={key}
                  label={t(key)}
                  details={t(key + "Help")}
                  value={market[key]}
                  onInput={(e) => {
                    const value = e.currentTarget.value.trim()
                    setMarket({ ...market, [key]: key === "language" ? value.toLowerCase() : value.toUpperCase() })
                  }}
                />
              ))}
              <s-select
                label={t("destination")}
                value={market.destination}
                onChange={(e) =>
                  setMarket({
                    ...market,
                    destination: e.currentTarget.value === "FREE_LISTINGS" ? "FREE_LISTINGS" : "SHOPPING_ADS"
                  })
                }
              >
                <s-option value="FREE_LISTINGS">{t("FREE_LISTINGS")}</s-option>
                <s-option value="SHOPPING_ADS">{t("SHOPPING_ADS")}</s-option>
              </s-select>
            </div>
            <small>{t("matching")}</small>
          </>
        )}
        {picking && (
          <>
            <s-text>{t("accountHelp")}</s-text>
            <s-search-field
              label={t("findAccount")}
              labelAccessibilityVisibility="exclusive"
              placeholder={t("findAccount")}
              value={search}
              onInput={(e) => setSearch(e.currentTarget.value)}
            />
            {filtered?.length ? (
              <fieldset className="sg-account-options" aria-label={t("chooseAccount")}>
                {filtered.map((account) => (
                  <label key={account.id} className="sg-account">
                    {account.matches ? (
                      <input
                        type="radio"
                        name="merchant-account"
                        value={account.id}
                        checked={account.id === selectedAccount?.id}
                        onChange={() => setPicked(account.id)}
                      />
                    ) : (
                      <s-icon type="lock" />
                    )}
                    <span>
                      <strong>{account.name}</strong>
                      <small>{account.id}</small>
                      <small>
                        {account.matches
                          ? account.homepage
                          : t("mismatch", { host: account.homepage || t("unverified") })}
                      </small>
                    </span>
                  </label>
                ))}
              </fieldset>
            ) : null}
            {!filtered?.length ? <s-text>{t(accounts.accounts.length ? "noResults" : "noAccounts")}</s-text> : null}
            {accounts.next ? <s-button onClick={() => setCursor(accounts.next ?? "")}>{t("more")}</s-button> : null}
          </>
        )}
        {!error && searchSite && (
          <>
            <strong>{searchSite.property ?? t("missing")}</strong>
            <s-text>{searchSite.scope}</s-text>
            <small>{t("searchAccess")}</small>
          </>
        )}
        {!error && !selection && (
          <div className="sg-actions">
            <s-spinner accessibilityLabel={t("loading")} />
            {t("waiting")}
          </div>
        )}
        {previous && valid && !error ? (
          <s-banner tone="warning">
            {start.reuse && chosen?.id === previous ? t("replaceMarket") : t("replace", { previous })}
          </s-banner>
        ) : null}
        {picking ? (
          <div>
            <button type="button" className="sg-link" onClick={other}>
              {t("another")}
            </button>
          </div>
        ) : null}
        {!picking && (selection || error) ? (
          <div>
            <s-button disabled={saving} variant="tertiary" onClick={other}>
              {t("another")}
            </s-button>
          </div>
        ) : null}
      </div>
      <s-button slot="secondary-actions" disabled={saving} commandFor="sd-google-setup" command="--hide">
        {t("cancel")}
      </s-button>
      {picking ? (
        <s-button
          slot="primary-action"
          variant="primary"
          disabled={!selectedAccount}
          onClick={() => {
            if (selectedAccount) {
              setPicked(selectedAccount.id)
              setChosen(selectedAccount)
            }
          }}
        >
          {t("continue")}
        </s-button>
      ) : null}
      {chosen || searchSite?.property ? (
        <s-button
          slot="primary-action"
          variant="primary"
          loading={saving}
          disabled={!valid || !!error}
          onClick={() => void confirm()}
        >
          {t(previous ? "confirmSwitch" : "finish")}
        </s-button>
      ) : null}
    </s-modal>
  )
}
