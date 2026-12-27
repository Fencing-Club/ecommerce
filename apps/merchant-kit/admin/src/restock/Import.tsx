import { useRef, useState } from "preact/hooks"
import { request } from "../../../shared/adminApi"
import {
  Badge,
  Card,
  csv,
  exportQueue,
  Head,
  Heading,
  Notice,
  Paged,
  Search,
  Select,
  Stats,
  useDesk
} from "./components"
import { Icon } from "./Icon"
import { action } from "./restockApi"

export function parseCsv(source: string) {
  const rows: string[][] = []
  let quoted = false,
    cell = "",
    row: string[] = []
  const text = source.replace(/^\uFEFF/, "").replaceAll("\r\n", "\n") + "\n"
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (c === '"') {
      if (quoted && text[i + 1] === '"') {
        cell += c
        i++
      } else {
        quoted = !quoted
      }
    } else if (!quoted && (c === "," || c === "\n")) {
      row.push(cell.trim())
      cell = ""
      if (c === "\n") {
        if (row.some(Boolean)) {
          rows.push(row)
        }
        row = []
      }
    } else {
      cell += c
    }
  }
  if (
    quoted ||
    rows.length < 2 ||
    rows.length > 1001 ||
    new Set(rows[0]).size !== rows[0].length ||
    rows[0].some((c) => !c)
  ) {
    throw new Error("Invalid CSV")
  }
  return rows
}

type Candidate = { row: number; email: string; sku: string; variantId: string; country: string; requestedAt: string }
type Match = { id: string; sku: string }
function dateInZone(value: string, zone: string) {
  if (!/^\d{4}-\d\d-\d\d$/.test(value)) {
    return /(?:Z|[+-]\d\d:\d\d)$/.test(value) ? Date.parse(value) : NaN
  }
  const stamp = Date.parse(value)
  if (!Number.isFinite(stamp) || new Date(stamp).toISOString().slice(0, 10) !== value) {
    return NaN
  }
  const local = new Intl.DateTimeFormat("sv-SE", { timeZone: zone, dateStyle: "short", timeStyle: "medium" }).format(
    stamp
  )
  return stamp + (stamp - Date.parse(local.replace(" ", "T") + "Z"))
}
export function Import() {
  const { desk, go, route, run, busy, pending, api, t, date, region, refresh, back, mobile } = useDesk()
  const active = route.view === "activate"
  const file = useRef<HTMLInputElement>(null)
  const [name, title] = useState(""),
    [data, load] = useState<string[][]>([]),
    [mapping, map] = useState<string[]>([])
  const [candidates, set] = useState<Candidate[]>([]),
    [q, search] = useState(""),
    [error, warn] = useState(false)
  const [header = [], ...records] = data
  const review = (lines: string[][], keys: string[]) =>
    run("previewImport", async () => {
      const [cols, ...body] = lines
      const rows = body.map((cells, i) => {
        const [address, sku, at, country] = keys.map((k) => cells[cols.indexOf(k)] ?? "")
        const stamp = dateInZone(at, desk.shop.ianaTimezone)
        return {
          row: i + 2,
          email: address.toLowerCase(),
          sku,
          variantId: /^\d+$/.test(sku) && keys[1] === "variant_id" ? "gid://shopify/ProductVariant/" + sku : "",
          country: country.toUpperCase(),
          requestedAt: Number.isFinite(stamp) && stamp <= Date.now() ? new Date(stamp).toISOString() : ""
        }
      })
      const ids = [...new Set(rows.map((r) => r.variantId).filter(Boolean))]
      for (let i = 0; i < ids.length; i += 100) {
        const group = ids.slice(i, i + 100)
        const result = await request<{ nodes: ({ id: string } | null)[] }>(
          api.query,
          "query ImportVariants($ids:[ID!]!){nodes(ids:$ids){... on ProductVariant{id}}}",
          { ids: group }
        )
        const validIds = new Set(result.nodes.map((n) => n?.id))
        for (const row of rows) {
          if (group.includes(row.variantId) && !validIds.has(row.variantId)) {
            row.variantId = ""
          }
        }
      }
      const skus = [...new Set(rows.filter((r) => keys[1] !== "variant_id" && !r.variantId && r.sku).map((r) => r.sku))]
      for (let i = 0; i < skus.length; i += 30) {
        const group = skus.slice(i, i + 30)
        const matches: Match[] = []
        const cursors = new Set<string>()
        let after: string | null = null
        do {
          const result: {
            productVariants: { nodes: Match[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } }
          } = await request(
            api.query,
            "query ImportSkus($query:String!, $after:String){productVariants(first:100,after:$after,query:$query){nodes{id sku} pageInfo{hasNextPage endCursor}}}",
            { query: group.map((s) => "sku:" + JSON.stringify(s)).join(" OR "), after }
          )
          matches.push(...result.productVariants.nodes)
          if (!result.productVariants.pageInfo.hasNextPage) {
            break
          }
          after = result.productVariants.pageInfo.endCursor
          if (!after || cursors.has(after)) {
            throw new Error("Incomplete SKU search")
          }
          cursors.add(after)
        } while (after)
        for (const row of rows.filter((r) => group.includes(r.sku))) {
          const found = matches.filter((v) => v.sku === row.sku)
          if (found.length === 1) {
            row.variantId = found[0].id
          }
        }
      }
      set(rows)
      warn(false)
    })
  const read = async (f: File) => {
    set([])
    load([])
    title("")
    try {
      if (f.size > 2000000) {
        throw new Error("File too large")
      }
      const parsed = parseCsv(await f.text())
      const keys = [
        ["customer_email", "email"],
        ["sku", "variant_id"],
        ["requested_at", "date"],
        ["country_code", "country"]
      ].map((options) => options.find((key) => parsed[0].includes(key)) ?? "")
      title(f.name)
      load(parsed)
      map(keys)
      review(parsed, keys)
    } catch {
      warn(true)
    }
  }
  const held = desk.entries
    .filter((r) => r.status === "held" && r.source === route.id)
    .sort((a, b) => a.requestedAt.localeCompare(b.requestedAt))
  const known = new Set(desk.entries.map((r) => r.variantId + " " + r.email))
  const ready: Candidate[] = [],
    duplicates: Candidate[] = [],
    invalid: Candidate[] = []
  for (const row of candidates) {
    const key = row.variantId + " " + row.email
    if (!row.variantId || !row.requestedAt || !/^\S+@\S+\.\S+$/.test(row.email) || !/^([A-Z]{2})?$/.test(row.country)) {
      invalid.push(row)
    } else if (known.has(key)) {
      duplicates.push(row)
    } else {
      known.add(key)
      ready.push(row)
    }
  }
  const count = active ? held.length : ready.length
  const submit = () =>
    run("import", async () => {
      if (active) {
        await action(api, "activate", { source: route.id })
      } else {
        await action(api, "import", {
          source: crypto.randomUUID() + "/" + duplicates.length + "/" + invalid.length + "/" + name.slice(-180),
          rows: ready
        })
      }
      await refresh()
      go({ view: "Waitlists" }, true)
    })
  const [, , unmatched] = route.id?.split("/") ?? []
  const skipped = [...duplicates, ...invalid]
  const download = () =>
    csv([
      ["row", "email", "sku", "country_code", "requested_at"],
      ...skipped.map((r) => [r.row, r.email, r.sku, r.country, r.requestedAt])
    ])
  const fields = [t("restock.email"), t("restock.variant"), t("restock.signupDate"), t("restock.market")]
  const choose = (
    <s-button
      variant="secondary"
      inlineSize={mobile && !name ? "fill" : "fit-content"}
      disabled={busy}
      onClick={() => file.current?.click()}
    >
      {name ? t("restock.replaceFile") : t("restock.chooseCsvFile")}
    </s-button>
  )
  return (
    <>
      <input
        aria-label={t("restock.chooseCsvFile")}
        type="file"
        hidden
        ref={file}
        accept=".csv,text/csv"
        onChange={(e) => {
          const f = e.currentTarget.files?.[0]
          if (f) {
            void read(f)
          }
          e.currentTarget.value = ""
        }}
      />
      <Heading title={active ? t("restock.reviewImportedRequests") : t("restock.reviewWaitlistImport")}>
        <s-button variant="secondary" disabled={busy} onClick={back}>
          {active ? t("restock.keepOnHold") : t("restock.cancel")}
        </s-button>
        <s-button
          disabled={!count || (busy && pending !== "import")}
          loading={pending === "import"}
          variant="primary"
          onClick={submit}
        >
          {active ? t("restock.activateCountRequests", { count }) : t("restock.importCountRequests", { count })}
        </s-button>
      </Heading>
      {error && <Notice tone="critical" title={t("restock.chooseAValidCsvWithUpTo1000Requests")} />}
      <div className="split">
        <div className="col">
          <Card>
            <div className={mobile && !active && !name ? "stack compact" : "row"}>
              {(active || name) && <Icon name="file" />}
              <div className="grow">
                <h2>{active ? route.id?.split("/").at(-1) : name || t("restock.importAWaitlist")}</h2>
                {!active && (
                  <p>
                    {name
                      ? t("restock.CountRows", { count: records.length })
                      : t("restock.includeEmailSkuOrVariantIdSignupDateAndCountryCodeUseYy")}
                  </p>
                )}
              </div>
              {active ? <Badge tone="amber">{t("restock.onHold")}</Badge> : choose}
            </div>
            <hr />
            <Stats
              rows={[
                [active ? t("restock.readyToActivate") : t("restock.readyToImport"), count],
                [t("restock.duplicates"), active ? Number(route.id?.split("/")[1] ?? 0) : duplicates.length],
                [t("restock.needAMatch"), active ? Number(unmatched ?? 0) : invalid.length]
              ]}
            />
            {active && (
              <>
                <hr />
                <p>{t("restock.weLlAddTheseCustomersInOrderOfTheirOriginalSignupDatesE")}</p>
              </>
            )}
          </Card>
          {active ? (
            <Card flush>
              <div className="tools">
                <Search value={q} onInput={search} placeholder={t("restock.searchByEmailOrSku")} />
                <s-button icon="download" variant="secondary" onClick={() => exportQueue(held)}>
                  {t("restock.export")}
                </s-button>
              </div>
              <Paged
                key={q}
                rows={held.filter((r) =>
                  (r.email + " " + desk.lists.find((l) => l.item.id === r.variantId)?.item.sku)
                    .toLowerCase()
                    .includes(q.toLowerCase())
                )}
                size={5}
                head={
                  <Head
                    labels={
                      mobile
                        ? [t("restock.customer"), t("restock.signedUp")]
                        : [t("restock.customer"), t("restock.sku"), t("restock.market"), t("restock.signedUp")]
                    }
                  />
                }
                render={(r) => {
                  const sku = desk.lists.find((l) => l.item.id === r.variantId)?.item.sku
                  return (
                    <tr key={r.id}>
                      <td>
                        {r.email}
                        {mobile && <p>{[sku, region(r.country)].filter(Boolean).join(" / ")}</p>}
                      </td>
                      {!mobile && (
                        <>
                          <td>{sku}</td>
                          <td>{region(r.country)}</td>
                        </>
                      )}
                      <td>{date(r.requestedAt)}</td>
                    </tr>
                  )
                }}
              />
            </Card>
          ) : (
            <>
              {!!skipped.length && (
                <Card
                  flush
                  className="importIssues"
                  title={
                    invalid.length ? (
                      <span className="row wrap">
                        {t("restock.unmatchedOrInvalidRows")}
                        <Badge tone="amber">{invalid.length}</Badge>
                      </span>
                    ) : (
                      t("restock.duplicates")
                    )
                  }
                  action={<s-link onClick={download}>{t("restock.downloadSkippedRows")}</s-link>}
                >
                  {!!invalid.length && (
                    <Paged
                      rows={invalid}
                      head={
                        <Head
                          labels={
                            mobile
                              ? [t("restock.row"), t("restock.email"), ""]
                              : [t("restock.row"), t("restock.email"), t("restock.sku"), t("restock.requested"), ""]
                          }
                        />
                      }
                      render={(r) => (
                        <tr key={r.row}>
                          <td>{r.row}</td>
                          <td>
                            {r.email}
                            {mobile && (
                              <p>{[r.sku, r.requestedAt ? date(r.requestedAt) : "—"].filter(Boolean).join(" / ")}</p>
                            )}
                          </td>
                          {!mobile && (
                            <>
                              <td>{r.sku}</td>
                              <td>{r.requestedAt ? date(r.requestedAt) : "—"}</td>
                            </>
                          )}
                          <td>
                            {!r.variantId && (
                              <s-button
                                variant="secondary"
                                loading={pending === `match-${r.row}`}
                                disabled={busy && pending !== `match-${r.row}`}
                                onClick={() =>
                                  run(`match-${r.row}`, async () => {
                                    const v = await api.pickVariant()
                                    if (v) {
                                      set(candidates.map((c) => (c === r ? { ...r, variantId: v.id } : c)))
                                    }
                                  })
                                }
                              >
                                {t("restock.match")}
                              </s-button>
                            )}
                          </td>
                        </tr>
                      )}
                    />
                  )}
                  <p className="body">{t("restock.fixInvalidDatesAndEmailAddressesInTheFileDuplicateReque")}</p>
                </Card>
              )}
              <Notice title={t("restock.importingWonTSendEmails")}>
                {t("restock.importedRequestsStayOnHoldUntilYouReviewAndActivateThem")}
              </Notice>
            </>
          )}
        </div>
        <div className="col">
          {active ? (
            <Notice
              title={
                desk.settings.review || !desk.settings.enabled
                  ? t("restock.activationWonTSendEmails")
                  : t("restock.automaticSendingIsOn")
              }
            >
              {desk.settings.review
                ? t("restock.reviewTheNextRoundWhenStockQualifies")
                : t("restock.checkTheSendingRulesBeforeActivatingTheseRequests")}
            </Notice>
          ) : (
            !!header.length && (
              <Card title={t("restock.columnMapping")} className="stack">
                {fields.map((field, i) => (
                  <label className="row between" key={field}>
                    {field}
                    <Select
                      disabled={busy}
                      value={mapping[i]}
                      onChange={(e) => {
                        map(mapping.map((key, j) => (i === j ? e.currentTarget.value : key)))
                        set([])
                      }}
                    >
                      <option value="">—</option>
                      {header.map((key) => (
                        <option key={key}>{key}</option>
                      ))}
                    </Select>
                  </label>
                ))}
                <s-button
                  variant="secondary"
                  disabled={busy && pending !== "previewImport"}
                  loading={pending === "previewImport"}
                  onClick={() => review(data, mapping)}
                >
                  {t("restock.applyMapping")}
                </s-button>
              </Card>
            )
          )}
          <Card title={t("restock.sendingPreferences")}>
            <div className="pairs">
              <div>
                {t("restock.approval")}
                <strong>
                  {(() => {
                    if (!desk.settings.enabled) {
                      return t("restock.paused")
                    }
                    if (desk.settings.review) {
                      return t("restock.everyRound")
                    }
                    return t("restock.automatic")
                  })()}
                </strong>
              </div>
              <div>
                {t("restock.stockMinimum")}
                <strong>{desk.settings.minimumStock}</strong>
              </div>
              <div>
                {t("restock.queueOrder")}
                <strong>{t("restock.oldestFirst")}</strong>
              </div>
            </div>
            <hr />
            {t("restock.theseRequestsAreForRestockAlertsOnlyTheyWonTJoinAMarket")}
          </Card>
        </div>
      </div>
    </>
  )
}
