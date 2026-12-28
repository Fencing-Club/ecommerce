import signupIcon from "lucide-static/icons/circle-check.svg"
import refreshIcon from "lucide-static/icons/refresh-cw.svg"
import { useState } from "preact/hooks"
import { numericId } from "../../../shared/adminApi"
import { placementFor, productPreview, productTemplate, signupEditor } from "../../../shared/restockForm"
import { parseRestockSettings, roundLimit } from "../../../shared/restockSettings"
import { loadTemplate, previewTemplate, sendTestEmail, type Rendered } from "../emails/emailsApi"
import { Icon as LucideIcon } from "../Icon"
import { SaveBar } from "../SaveBar"
import { Card, Heading, Modal, Notice, Product, Timeline, useAlertPreview, useDesk } from "./components"
import { Icon } from "./Icon"
import { type Item, action, fetchItems, saveRestockSettings } from "./restockApi"

function useSignup(item?: Item) {
  const { desk, t, api } = useDesk()
  const template = item ? productTemplate(item.templateSuffix ?? null) : (desk.theme?.template ?? "product")
  const placement = placementFor(desk.theme, template)
  const installed = !!placement?.installed && (!item || item.published)
  const variant = item ?? desk.sample
  const proof = desk.activity.checks?.find(
    (h) =>
      h.proof &&
      h.proof.themeId === desk.theme?.id &&
      h.proof.updatedAt === desk.theme?.updatedAt &&
      h.proof.template === template &&
      h.proof.variantId === variant?.id
  )?.proof
  const confirmed = installed && proof?.stage === "submitted"
  const value = (() => {
    if (!desk.theme) {
      return t("restock.unknown")
    }
    if (confirmed) {
      return t("restock.signupSubmitted")
    }
    if (installed) {
      return proof ? t("restock.signupVisible") : t("restock.visible")
    }
    return placement?.target ? t("restock.signupSupported") : t("restock.signupUnsupported")
  })()
  const detail = (() => {
    if (!desk.theme) {
      return t("restock.unreadableTemplate")
    }
    if (item && !item.published) {
      return t("restock.chooseSoldOut")
    }
    if (confirmed && proof) {
      return t("restock.signupRecorded", { template, country: proof.country })
    }
    if (installed) {
      return t("restock.signupInstalled", { template })
    }
    return t(placement?.target ? "restock.addTheFormToYourProductTemplateThenSaveYourTheme" : "restock.needsSection", {
      template
    })
  })()
  return {
    value,
    detail,
    confirmed,
    installed,
    theme: signupEditor(api.appId, placement ?? { template, installed: null })
  }
}
function useChecks(item?: Item) {
  const { desk, t } = useDesk()
  const signup = useSignup(item)
  const inventory =
    desk.activity.checks?.[0]?.inventory ?? desk.lists.some((l) => l.item.published && l.item.stock !== null)
  return [
    {
      label: t("restock.signupForm"),
      ok: signup.confirmed,
      value: signup.value,
      detail: signup.detail
    },
    {
      label: t("restock.requestCollection"),
      ok: desk.activity.collection === true,
      value: desk.activity.collection ? t("restock.working") : t("restock.unknown"),
      detail: desk.activity.collection ? t("restock.theRequestDatabaseIsAvailable") : t("restock.unconfirmedCollection")
    },
    {
      label: t("restock.sendingDomain"),
      ok: !!desk.activity.sender,
      value: desk.activity.verified ? t("restock.verified") : t("restock.appSender"),
      detail: desk.activity.sender
    },
    {
      label: t("restock.inventory"),
      ok: inventory,
      value: inventory ? t("restock.upToDate") : t("restock.checkVariant"),
      detail: t("restock.inventoryComesFromShopifySOnlineStockLevels")
    }
  ]
}
export function CheckList() {
  const { mobile, t, time, desk, go } = useDesk()
  const checks = useChecks()
  if (mobile) {
    const failed = checks.find((check) => !check.ok)
    return (
      <div className="row between">
        <Icon name={failed ? "warning" : "success"} />
        <div className="grow">
          <strong>{failed ? t("restock.storeChecks") : t("restock.all4ChecksPassed")}</strong>
          <p>{failed ? `${failed.label} — ${failed.value}` : time(desk.now)}</p>
        </div>
        <s-button variant="secondary" onClick={() => go({ view: "checks" })}>
          {t("restock.view")}
        </s-button>
      </div>
    )
  }
  const results = checks.map((c) => (
    <div key={c.label} className="row between">
      <div className="statusLabel">
        <Icon name={c.ok ? "success" : "warning"} />
        <span>{c.label}</span>
      </div>
      <small>{c.value}</small>
    </div>
  ))
  return <div className="checks">{results}</div>
}
function Test() {
  const { t, api, run, busy, pending } = useDesk()
  const [draft, show] = useState<Rendered>()
  const prepare = () =>
    run("testPreview", async () => {
      const { template } = await loadTemplate(api, "back-in-stock")
      show(await previewTemplate(api, "back-in-stock", template, "sample"))
    })
  const send = () =>
    run("testSend", async () => {
      if (!draft) {
        return
      }
      const { template } = await loadTemplate(api, "back-in-stock")
      const fresh = await previewTemplate(api, "back-in-stock", template, draft.source)
      if (
        fresh.html !== draft.html ||
        fresh.from !== draft.from ||
        !draft.testRecipient ||
        fresh.testRecipient !== draft.testRecipient ||
        fresh.subject !== draft.subject
      ) {
        show(fresh)
        return
      }
      const { to } = await sendTestEmail(api, "back-in-stock", template, draft.source, draft.testRecipient)
      show(undefined)
      api.toast.show(t("restock.testEmailSentToTo", { to }))
    })
  return (
    <>
      <s-button
        icon="email"
        variant="secondary"
        loading={pending === "testPreview"}
        disabled={busy && pending !== "testPreview"}
        onClick={prepare}
      >
        {t("restock.sendTestEmail")}
      </s-button>
      {draft && (
        <Modal
          title={t("restock.reviewTestEmail")}
          close={() => show(undefined)}
          actions={
            <>
              <s-button variant="secondary" disabled={busy} onClick={() => show(undefined)}>
                {t("restock.cancel")}
              </s-button>
              <s-button
                variant="primary"
                loading={pending === "testSend"}
                disabled={!draft.testRecipient}
                onClick={send}
              >
                {t("restock.sendToStoreOwner")}
              </s-button>
            </>
          }
        >
          <div>
            <strong>{t("restock.from")}</strong> {draft.from}
          </div>
          <div>
            <strong>{t("restock.to")}</strong> {draft.testRecipient}
          </div>
          <div>
            <strong>{t("restock.subject")}</strong> [Test] {draft.subject}
          </div>
          <iframe title={t("restock.previewEmail")} sandbox="" srcDoc={draft.html} width="100%" height="400" />
        </Modal>
      )}
    </>
  )
}
export function Checks() {
  const { desk, t, api, run, busy, pending, refresh, go, time, mobile } = useDesk()
  const [item, set] = useState<Item | undefined>(desk.sample ?? desk.lists.find((l) => l.item.stock === 0)?.item)
  const history = desk.activity.checks ?? []
  const { value, detail, theme, installed, confirmed } = useSignup(item)
  const [test, setTest] = useState<string | null>()
  const preview = item?.published && item.url ? productPreview(item.url, item.id) : undefined
  const canTest = !!preview && !!item && item.stock !== null && item.stock <= 0 && !item.continueSelling
  const checks = useChecks(item)
  const passed = checks.every((c) => c.ok)
  const runChecks = (prepare = false) =>
    run("checks", async () => {
      setTest(undefined)
      const checked = await action<{ variantId?: string; token?: string }>(api, "checks", { variantId: item?.id })
      if (prepare && !checked.token) {
        setTest(null)
      }
      if (checked.variantId) {
        const fresh = (await fetchItems(api, [checked.variantId])).get(checked.variantId)
        set(fresh)
        if (prepare && checked.token && fresh?.url && fresh.published) {
          const url = productPreview(fresh.url, fresh.id)
          url.searchParams.set("mk_restock_test", checked.token)
          setTest(url.href)
        }
      }
      await refresh()
    })
  const change = () =>
    run("pickVariant", async () => {
      const picked = await api.pickVariant()
      if (picked) {
        setTest(undefined)
        set((await fetchItems(api, [picked.id])).get(picked.id))
      }
    })
  const title = (() => {
    if (passed) {
      return t("restock.all4ChecksPassed")
    }
    if (!confirmed) {
      return t("restock.checkTheSignupForm")
    }
    return t("restock.someChecksNeedAttention")
  })()
  const actions = [
    <s-link key="action136" href={theme}>
      {t("restock.customize")}
    </s-link>,
    <s-link key="action137" onClick={() => go({ view: "Requests" })}>
      {t("restock.viewRequests")}
    </s-link>,
    <s-link key="action138" href="/settings">
      {t("restock.manage")}
    </s-link>,
    <s-link key="action139" onClick={() => go({ view: "Waitlists" })}>
      {t("restock.viewStock")}
    </s-link>
  ]
  return (
    <>
      <Heading title={t("restock.storeChecks")}>
        <s-button
          variant="secondary"
          loading={pending === "checks"}
          disabled={busy && pending !== "checks"}
          onClick={() => runChecks()}
        >
          <span className="checkAction" hidden={pending === "checks"}>
            <LucideIcon src={refreshIcon} />
          </span>
          {t("restock.runChecks")}
        </s-button>
      </Heading>
      <div className="split">
        <div className="col">
          <Notice
            title={title}
            tone={passed ? "green" : "amber"}
            action={
              !installed && (
                <s-button variant="primary" inlineSize={mobile ? "fill" : "fit-content"} href={theme}>
                  {t("restock.openThemeEditor")}
                </s-button>
              )
            }
          >
            {confirmed ? t("restock.lastCheckedAtTime", { time: time(desk.now) }) : detail}
          </Notice>
          <Card flush title={t("restock.latestResults")} action={<small>{time(desk.now)}</small>}>
            <table className="checkResults">
              <tbody>
                {checks.map((c, i) => (
                  <tr key={c.label}>
                    <td>
                      <Icon name={c.ok ? "success" : "warning"} />
                    </td>
                    <td>
                      <strong>{c.label}</strong>
                      <p>{c.detail}</p>
                    </td>
                    <td>{(i !== 0 || installed) && actions[i]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
          <Card title={t("restock.checkHistory")}>
            {history.length ? (
              <Timeline
                events={history.map((h) => {
                  const issues = [
                    h.proof?.stage !== "submitted" && t("restock.signupForm"),
                    !h.inventory && t("restock.inventory"),
                    !h.sender && !h.sharedSender && t("restock.sendingDomain")
                  ].filter(Boolean)
                  return [
                    h.proof
                      ? t(h.proof.stage === "submitted" ? "restock.signupSubmitted" : "restock.signupVisible")
                      : t("restock.checkResults"),
                    issues.join(", ") || t("restock.liveThemeAndStoreSettings"),
                    new Date(h.at).toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" }),
                    issues.length ? "error" : "success"
                  ]
                })}
              />
            ) : (
              <p>{t("restock.noChecks")}</p>
            )}
          </Card>
        </div>
        <div className="col">
          <Card
            title={t("restock.testVariant")}
            className="stack compact"
            action={
              <div className="row">
                {pending === "pickVariant" && <s-spinner size="base" accessibilityLabel={t("restock.testVariant")} />}
                <s-link onClick={change}>{t("restock.change")}</s-link>
              </div>
            }
          >
            {item && (
              <>
                <Product item={item} />
                <hr />
                <div className="row between">
                  {t("restock.onlineStock")} <strong>{item.stock ?? "—"}</strong>
                </div>
                {preview && (
                  <s-link target="_blank" href={preview.href}>
                    {t("restock.openProductPage")}
                  </s-link>
                )}
              </>
            )}
          </Card>
          <Card title={t("restock.testTheFullSignup")} className="stack compact">
            <output>
              <strong>{value}</strong>
            </output>
            <p>{canTest ? t("restock.signupInstructions") : t("restock.chooseSoldOut")}</p>
            {test === null && <output>{t("restock.noTest")}</output>}
            {test && (
              <s-link href={test} target="_blank">
                {t("restock.openTest")}
              </s-link>
            )}
            <div>
              <s-button icon="play" variant="secondary" disabled={busy || !canTest} onClick={() => runChecks(true)}>
                {t("restock.runSetupTest")}
              </s-button>
            </div>
          </Card>
          <Card title={t("restock.deliveryTracking")}>
            <p>
              {desk.activity.tracking
                ? t("restock.deliveryEventsConnected")
                : t("restock.connectDeliveryEventsToMeasureSalesAfterAlerts")}
            </p>
          </Card>
        </div>
      </div>
    </>
  )
}
const pendingIcon = (i: number) => (i === 1 ? "issue" : "empty")
export function Setup() {
  const { t, desk, go } = useDesk()
  const { theme, detail } = useSignup()
  const complete = Number(!!desk.activity.sender) + Number(!!desk.form) + Number(desk.activity.configured)
  const example = desk.lists.find(({ item }) => item.published && item.stock === 0)?.item
  return (
    <div className="split">
      <div className="col">
        <Card className="body stack">
          <h1>{t("restock.notifyCustomersWhenItemsAreBackInStock")}</h1>
          <p>{t("restock.collectEmailRequestsOnSoldOutProductPagesYouChooseHowMa")}</p>
          <div className="row">
            <div className="bar grow sent">
              <span style={{ width: (complete * 100) / 3 + "%" }} />
            </div>
            {t("restock.CountOf3Complete", { count: complete })}
          </div>
        </Card>
        <Card flush>
          <ol className="setupSteps">
            {[
              [
                t("restock.checkYourSender"),
                desk.activity.sender
                  ? t("restock.alertsFrom", { sender: desk.activity.sender })
                  : t("restock.appSender"),
                <s-button key="action237" variant={desk.activity.sender ? "secondary" : "primary"} href="/settings">
                  {t("restock.manage")}
                </s-button>,
                !!desk.activity.sender
              ],
              [
                t("restock.addTheSignupForm"),
                detail,
                <s-button
                  key="action243"
                  variant={desk.activity.sender && !desk.form ? "primary" : "secondary"}
                  href={theme}
                >
                  {t("restock.openThemeEditor")}
                </s-button>,
                desk.form
              ],
              [
                t("restock.chooseYourSendingRules"),
                t("restock.setAStockMinimumAndDecideWhoGetsTheFirstEmail"),
                <s-button
                  key="action251"
                  variant={desk.activity.sender && desk.form && !desk.activity.configured ? "primary" : "secondary"}
                  onClick={() => go({ view: "Settings" })}
                >
                  {t("restock.setRules")}
                </s-button>,
                desk.activity.configured
              ]
            ].map(([name, desc, button, ok], i) => (
              <li key={i}>
                <Icon name={ok ? "success" : pendingIcon(i)} />
                <div>
                  <strong>{name}</strong>
                  <p>{desc}</p>
                </div>
                <div className="stepAction">{button}</div>
              </li>
            ))}
          </ol>
        </Card>
        <Card className="stack compact" title={t("restock.testBeforeYouTurnOnAlerts")}>
          <p>{t("restock.signupIntro")}</p>
          <div>
            <s-button icon="play" variant="secondary" onClick={() => go({ view: "checks" })}>
              {t("restock.runSetupTest")}
            </s-button>
          </div>
        </Card>
      </div>
      <div className="col">
        <Card title={t("restock.afterACustomerSignsUp")}>
          <div className="signupExample stack compact">
            {example && (
              <>
                <Product
                  item={example}
                  size={48}
                  detail={example.variantTitle === "Default Title" ? "" : example.variantTitle}
                />
                <hr />
              </>
            )}
            <strong>{t("restock.signupHeading")}</strong>
            <div className="notice preview">
              <LucideIcon src={signupIcon} />
              <div>
                <strong>{t("restock.youReOnTheList")}</strong>
                <div>{t("restock.weLlEmailYouOnceWhenTheItemIsBackSigningUpDoesnTReserve")}</div>
              </div>
            </div>
          </div>
        </Card>
        <Card className="stack compact" title={t("restock.switchingFromAnotherApp")}>
          <p>{t("restock.keepYourCustomersPlacesInLineByImportingTheirOriginalSi")}</p>
          <div>
            <s-link onClick={() => go({ view: "import" })}>{t("restock.importACsvFile")}</s-link>
          </div>
        </Card>
      </div>
    </div>
  )
}

export function Settings() {
  const { t, desk, go, api, run, pending, refresh, region, mobile } = useDesk()
  const { theme, value, installed } = useSignup()
  const [s, set] = useState(desk.settings)
  const [exception, edit] = useState<{ id: string; title: string; min: number }>()
  const [code, country] = useState(""),
    [location, place] = useState("")
  const [managing, setManaging] = useState(false)
  const [invalid, warn] = useState(false)
  const dirty = JSON.stringify(s) !== JSON.stringify(desk.settings)
  const id = "restock-save-bar"
  const rendered = useAlertPreview(desk.lists[0]?.item.id)

  const save = () =>
    run("save", async () => {
      const parsed = parseRestockSettings(s)
      if (!parsed) {
        warn(true)
        return
      }
      const saved = await saveRestockSettings(api, parsed)
      set(saved)
      warn(false)
      await refresh()
      api.toast.show(t("restock.sendingRulesSaved"))
    })
  const mode = (() => {
    if (s.enabled) {
      if (s.review) {
        return 1
      }
      return 0
    }
    return 2
  })()
  const titles = [t("restock.sendAutomatically"), t("restock.reviewEachRoundBeforeSending"), t("restock.pauseAlerts")]
  const hints = [
    t("restock.emailCustomersWhenAVariantMeetsYourStockRules"),
    t("restock.keepCollectingRequestsAndLetStaffApproveEachRound"),
    t("restock.customersCanStillJoinWaitlists")
  ]
  const rules = (
    <Card title={t("restock.sendingRules")} className="stack">
      {titles.map((title, i) => (
        <label key={i} className="choice" htmlFor={"mode" + i}>
          <input
            type="radio"
            id={"mode" + i}
            name="mode"
            aria-label={title}
            checked={i === mode}
            onChange={() => set({ ...s, enabled: i !== 2, review: i === 1 })}
          />
          <div>
            <strong>{title}</strong>
            <p>{hints[i]}</p>
          </div>
        </label>
      ))}
      <hr />
      <div className="row wrap">
        <s-box inlineSize="172px" maxInlineSize="100%">
          <s-number-field
            label={t("restock.minimumOnlineStock")}
            inputMode="numeric"
            step={1}
            suffix={t("restock.stockUnit")}
            min={1}
            max={10000}
            value={String(s.minimumStock || "")}
            onInput={(e) => set({ ...s, minimumStock: Number(e.currentTarget.value) })}
          />
        </s-box>
        <p>{t("restock.countOnlyStockThatCanShipToTheCustomerSMarket")}</p>
      </div>
      <hr />
      <h2>{t("restock.howManyCustomersToEmail")}</h2>
      <label className="choice">
        <input
          type="radio"
          name="pace"
          checked={s.alertsPerUnit === null}
          onChange={() => set({ ...s, alertsPerUnit: null })}
        />
        {t("restock.everyoneWaiting")}
      </label>
      <label className="choice">
        <input
          type="radio"
          name="pace"
          checked={s.alertsPerUnit !== null}
          onChange={() => set({ ...s, alertsPerUnit: 1 })}
        />
        {t("restock.sendInRoundsOldestRequestsFirst")}
      </label>
      {s.alertsPerUnit === null && <p>{t("restock.firstCome")}</p>}
      {s.alertsPerUnit !== null && (
        <>
          <div className="row numericPair">
            <s-box inlineSize="150px" maxInlineSize="100%">
              <s-number-field
                label={t("restock.customersPerUnit")}
                inputMode="decimal"
                min={0.1}
                max={100}
                step={0.1}
                value={String(s.alertsPerUnit || "")}
                onInput={(e) => set({ ...s, alertsPerUnit: Number(e.currentTarget.value) })}
              />
            </s-box>
            <s-box inlineSize="172px" maxInlineSize="100%">
              <s-number-field
                label={t("restock.timeBetweenRounds")}
                inputMode="numeric"
                step={1}
                suffix={t("restock.hourUnit")}
                min={1}
                max={168}
                value={String(s.hoursBetweenRounds || "")}
                onInput={(e) => set({ ...s, hoursBetweenRounds: Number(e.currentTarget.value) })}
              />
            </s-box>
          </div>
          <Notice
            title={t("restock.withUnitsUnitsAvailableCountCustomersAreEligible", {
              units: s.minimumStock,
              count: roundLimit(s.minimumStock, s.minimumStock, s.alertsPerUnit, Infinity)
            })}
          >
            {t("restock.merchantKitChecksStockAgainHoursHoursAfterYouSendARound", { count: s.hoursBetweenRounds })}
          </Notice>
        </>
      )}
      {!desk.activity.configured && !dirty && (
        <div>
          <s-button variant="primary" loading={pending === "save"} onClick={save}>
            {t("restock.useTheseRules")}
          </s-button>
        </div>
      )}
      {invalid && (
        <Notice tone="critical" title={t("restock.checkYourRules")}>
          {t("restock.use110000Units01100CustomersPerUnitAnd1168WholeHoursUse")}
        </Notice>
      )}
    </Card>
  )
  const minimums = s.minimums ?? {},
    markets = s.markets ?? {}
  const locations = new Map(desk.shop.sites?.map((site) => [site.id, site.name]))
  for (const item of [...desk.lists.map((list) => list.item), desk.sample]) {
    for (const level of item?.levels ?? []) {
      const site = level.location
      if (site.fulfillsOnlineOrders && site.id) {
        locations.set(site.id, site.name)
      }
    }
  }
  const addException = () =>
    run("pickVariant", async () => {
      const pick = await api.pickVariant()
      if (pick) {
        edit({ ...pick, min: minimums[pick.id] ?? s.minimumStock })
      }
    })
  const other = [
    {
      title: t("restock.productExceptions"),
      summary: Object.keys(minimums).length,
      action: (
        <div className="row">
          {pending === "pickVariant" && <s-spinner size="base" accessibilityLabel={t("restock.addException")} />}
          <s-link onClick={addException}>{t("restock.addException")}</s-link>
        </div>
      ),
      content: Object.entries(minimums).map(([key, min]) => {
        const found = desk.lists.find((l) => l.item.id === key)
        const title = found?.item.productTitle ?? numericId(key)
        return (
          <div className="row ruleException" key={key}>
            <Icon name="exception" />
            <div className="grow">
              <strong>{title}</strong>
              <p>{t("restock.waitForAtLeastMinUnitsBeforeSending", { count: min })}</p>
            </div>
            <s-button variant="secondary" onClick={() => edit({ id: key, title, min })}>
              {t("restock.edit")}
            </s-button>
          </div>
        )
      })
    },
    {
      title: t("restock.storefront"),
      summary: value,
      action: <s-link onClick={() => go({ view: "checks" })}>{t("restock.viewChecks")}</s-link>,
      content: (
        <>
          <div className="row between">
            <span className="statusLabel">
              <Icon name={installed ? "success" : "warning"} />
              {t("restock.signupForm")}
            </span>
            <strong>{value}</strong>
          </div>
          <div className="row between">
            <div>
              <strong>{t("restock.productPages")}</strong>
              <p>{t("restock.soldOutVariantsOnly")}</p>
            </div>
            <s-button variant="secondary" href={theme}>
              {t("restock.customize")}
            </s-button>
          </div>
        </>
      )
    },
    {
      title: t("restock.restockEmail"),
      summary: desk.activity.verified ? t("restock.verified") : t("restock.appSender"),
      action: null,
      content: (
        <>
          <div>
            <div className="row between">
              <span className="statusLabel">
                <Icon name={desk.activity.verified ? "success" : "warning"} />
                {t("restock.sendingDomain")}
              </span>
              <strong>{desk.activity.verified ? t("restock.verified") : t("restock.appSender")}</strong>
            </div>
            <p className="senderAddress">{desk.activity.sender}</p>
          </div>
          {rendered && (
            <>
              <hr />
              <div className="emailSummary">
                <strong>{rendered.subject}</strong>
                <p>{rendered.snippet}</p>
              </div>
            </>
          )}
          <div className="row wrap">
            <s-button variant="secondary" href="/emails/back-in-stock">
              {t("restock.editEmail")}
            </s-button>
            <Test />
          </div>
        </>
      )
    },
    {
      title: t("restock.marketsAndLocations"),
      summary: Object.keys(markets).length,
      action: (
        <s-link onClick={() => setManaging(!managing)}>{managing ? t("restock.done") : t("restock.manage")}</s-link>
      ),
      content: (
        <>
          {Object.entries(markets).map(([key, name]) => (
            <div key={key} className="row between">
              <span>{region(key)}</span>
              <strong>{locations.get(name) ?? t("restock.locationUnavailable")}</strong>
            </div>
          ))}
          <p>
            {Object.keys(markets).length
              ? t("restock.onlyMappedCountriesQualifyUseOneOnlineLocationPerCountr")
              : t("restock.allCountriesShareOnlineInventoryUntilYouAssignLocations")}
          </p>
          {managing && (
            <div className="stack compact">
              {Object.keys(markets).map((key) => (
                <s-button
                  variant="secondary"
                  key={key}
                  onClick={() => {
                    const next = { ...markets }
                    delete next[key]
                    set({ ...s, markets: next })
                  }}
                >
                  {t("restock.removeName", { name: region(key) })}
                </s-button>
              ))}
              {desk.shop.locations !== "enabled" ? (
                <>
                  <p>{Object.keys(markets).length ? t("restock.locationsPaused") : t("restock.locationPermission")}</p>
                  {desk.shop.locations === "available" && (
                    <s-button
                      variant="secondary"
                      loading={pending === "locations"}
                      onClick={() =>
                        run("locations", async () => {
                          await api.scopes?.request(["read_locations"])
                          await refresh()
                        })
                      }
                    >
                      {t("restock.allowLocationAccess")}
                    </s-button>
                  )}
                </>
              ) : (
                <>
                  <label className="field">
                    {t("restock.twoLetterCountryCode")}
                    <input maxLength={2} value={code} onInput={(e) => country(e.currentTarget.value.toUpperCase())} />
                  </label>
                  <s-select
                    label={t("restock.shopifyLocationName")}
                    value={location}
                    onChange={(e) => place(e.currentTarget.value)}
                  >
                    <s-option value="">{t("restock.chooseLocation")}</s-option>
                    {[...locations].map(([id, name]) => (
                      <s-option
                        key={id}
                        value={id}
                        disabled={Object.entries(markets).some(([key, value]) => key !== code && value === id)}
                      >
                        {name}
                      </s-option>
                    ))}
                  </s-select>
                  <s-button
                    variant="secondary"
                    disabled={
                      !/^[A-Z]{2}$/.test(code) ||
                      !locations.has(location) ||
                      Object.entries(markets).some(([key, value]) => key !== code && value === location)
                    }
                    onClick={() => {
                      set({ ...s, markets: { ...markets, [code]: location.trim() } })
                      country("")
                      place("")
                    }}
                  >
                    {t("restock.assignLocation")}
                  </s-button>
                </>
              )}
            </div>
          )}
        </>
      )
    }
  ]
  const cards = other.map(({ title, summary, action, content }) =>
    mobile ? (
      <Card key={title} className="settingsItem">
        <details>
          <summary className="row between">
            <span className="grow">{title}</span>
            <small>{summary}</small>
            <Icon name="next" />
          </summary>
          <div className="stack compact">
            {action && <div className="row end">{action}</div>}
            {content}
          </div>
        </details>
      </Card>
    ) : (
      <Card className="stack compact" title={title} key={title} action={action}>
        {content}
      </Card>
    )
  )
  return (
    <>
      <SaveBar
        id={id}
        api={api}
        dirty={dirty}
        saving={pending === "save"}
        onSave={save}
        onDiscard={() => {
          set(desk.settings)
          warn(false)
        }}
      />
      <div className="split">
        <div className="col">
          {rules}
          {!mobile && cards[0]}
        </div>
        <div className="col">{mobile ? cards : cards.slice(1)}</div>
      </div>
      {exception && (
        <Modal
          title={exception.title}
          close={() => edit(undefined)}
          actions={
            <>
              <s-button
                variant="secondary"
                onClick={() => {
                  const next = { ...minimums }
                  delete next[exception.id]
                  set({ ...s, minimums: next })
                  edit(undefined)
                }}
              >
                {t("restock.removeException")}
              </s-button>
              <s-button
                variant="primary"
                disabled={exception.min < 1 || exception.min > 10000 || !Number.isInteger(exception.min)}
                onClick={() => {
                  set({ ...s, minimums: { ...minimums, [exception.id]: exception.min } })
                  edit(undefined)
                }}
              >
                {t("restock.done")}
              </s-button>
            </>
          }
        >
          <s-box inlineSize="172px" maxInlineSize="100%">
            <s-number-field
              label={t("restock.minimumStock")}
              inputMode="numeric"
              step={1}
              suffix={t("restock.stockUnit")}
              min={1}
              max={10000}
              value={String(exception.min || "")}
              onInput={(e) => edit({ ...exception, min: Number(e.currentTarget.value) })}
            />
          </s-box>
        </Modal>
      )}
    </>
  )
}
