import { type ItemCondition, maxReturnCountries, type RefundType, type ReturnMethod } from "../../../shared/storeFacts"
import type { Translate } from "../../../shared/translate"
import { type AdminApi } from "../adminApi"
import { newReturns, type ReturnsDraft } from "./factsForm"
import { dialogIds } from "./StructuredDataDialogs"
import { FieldPair, InlineChoices } from "./StructuredDataFields"
import { countriesLabel } from "./summary"

const pick = <T extends string>(values: readonly T[], value: string): T | undefined =>
  values.find((one) => one === value)

export function ReturnsSection({
  api,
  t,
  returns,
  countries,
  error,
  onChange,
  onEditCountries
}: {
  api: AdminApi
  t: Translate
  returns: ReturnsDraft | undefined
  countries: string[]
  error(field: string): string | undefined
  onChange(returns: ReturnsDraft): void
  onEditCountries(): void
}) {
  const intro = (
    <s-stack gap="small-200">
      <s-paragraph color="subdued">{t("returns.intro")}</s-paragraph>
      <s-paragraph color="subdued">
        {t("returns.copy")} <s-link href="shopify://admin/settings/legal">{t("returns.rulesLink")}</s-link>
      </s-paragraph>
    </s-stack>
  )
  if (!returns) {
    return (
      <section className="sd-card">
        <s-stack gap="base">
          <h2>{t("returns.heading")}</h2>
          {intro}
          <s-box>
            <s-button onClick={() => onChange(newReturns(countries))}>{t("returns.add")}</s-button>
          </s-box>
        </s-stack>
      </section>
    )
  }
  const set = (patch: Partial<ReturnsDraft>) => onChange({ ...returns, ...patch })
  const accepts = returns.window !== "none"
  const manyCountries = countries.length > maxReturnCountries
  return (
    <section className="sd-card">
      <s-stack gap="base">
        <h2>{t("returns.heading")}</h2>
        {intro}
        <FieldPair>
          <s-select
            label={t("returns.accept")}
            value={returns.window}
            onChange={(event) =>
              set({ window: pick(["days", "unlimited", "none"], event.currentTarget.value) ?? "days" })
            }
          >
            <s-option value="days">{t("returns.windows.days")}</s-option>
            <s-option value="unlimited">{t("returns.windows.unlimited")}</s-option>
            <s-option value="none">{t("returns.windows.none")}</s-option>
          </s-select>
          {returns.window === "days" ? (
            <s-box maxInlineSize="160px">
              <s-number-field
                label={t("returns.window")}
                value={returns.days}
                min={1}
                max={365}
                step={1}
                inputMode="numeric"
                suffix={t("days")}
                details={t("returns.windowDetails")}
                data-invalid-fact={error("returns.days") ? "" : undefined}
                error={error("returns.days")}
                onInput={(event) => set({ days: event.currentTarget.value })}
              />
            </s-box>
          ) : null}
        </FieldPair>
        <s-stack gap="small-200">
          <s-text type="strong">{t("returns.countries")}</s-text>
          <s-stack direction="inline" justifyContent="space-between" alignItems="center" gap="base">
            <s-text>
              {returns.countries.length > 0 ? countriesLabel(api.i18n, returns.countries) : t("returns.noCountries")}
            </s-text>
            <s-button
              data-invalid-fact={error("returns.countries") ? "" : undefined}
              commandFor={dialogIds.countries}
              command="--show"
              onClick={onEditCountries}
            >
              {t("actions.edit")}
            </s-button>
          </s-stack>
          {error("returns.countries") ? <s-text tone="critical">{error("returns.countries")}</s-text> : null}
          <s-text color="subdued">
            {manyCountries ? t("returns.countriesDetailsMany") : t("returns.countriesDetails")}
          </s-text>
        </s-stack>
        {accepts ? (
          <>
            <InlineChoices<ReturnMethod>
              label={t("returns.methods")}
              options={[
                { value: "mail", label: t("returns.methodOptions.mail") },
                { value: "inStore", label: t("returns.methodOptions.inStore") },
                { value: "kiosk", label: t("returns.methodOptions.kiosk") }
              ]}
              values={returns.methods}
              error={error("returns.methods")}
              onChange={(methods) => set({ methods })}
            />
            <FieldPair>
              <s-select
                label={t("returns.shipping")}
                value={returns.fee}
                onChange={(event) =>
                  set({ fee: pick(["free", "flat", "customer"], event.currentTarget.value) ?? "customer" })
                }
              >
                <s-option value="free">{t("returns.fees.free")}</s-option>
                <s-option value="flat">{t("returns.fees.flat")}</s-option>
                <s-option value="customer">{t("returns.fees.customer")}</s-option>
              </s-select>
              <s-select
                label={t("returns.label")}
                value={returns.label}
                onChange={(event) =>
                  set({ label: pick(["print", "inBox", "customer"], event.currentTarget.value) ?? "customer" })
                }
              >
                <s-option value="print">{t("returns.labels.print")}</s-option>
                <s-option value="inBox">{t("returns.labels.inBox")}</s-option>
                <s-option value="customer">{t("returns.labels.customer")}</s-option>
              </s-select>
            </FieldPair>
            {returns.fee === "flat" ? (
              <s-box maxInlineSize="180px">
                <s-money-field
                  label={t("returns.flatFee")}
                  value={returns.flatFee}
                  min={0}
                  data-invalid-fact={error("returns.flatFee") ? "" : undefined}
                  error={error("returns.flatFee")}
                  onInput={(event) => set({ flatFee: event.currentTarget.value })}
                />
              </s-box>
            ) : null}
            <s-checkbox
              label={t("returns.defectsFree")}
              checked={returns.defectsFree}
              onChange={(event) => set({ defectsFree: event.currentTarget.checked })}
            />
            <s-box maxInlineSize="180px">
              <s-number-field
                label={t("returns.restocking")}
                value={returns.restocking}
                min={1}
                max={100}
                step={1}
                inputMode="numeric"
                suffix="%"
                details={t("returns.restockingDetails")}
                data-invalid-fact={error("returns.restocking") ? "" : undefined}
                error={error("returns.restocking")}
                onInput={(event) => set({ restocking: event.currentTarget.value })}
              />
            </s-box>
            <InlineChoices<RefundType>
              label={t("returns.refunds")}
              options={[
                { value: "full", label: t("returns.refundOptions.full") },
                { value: "exchange", label: t("returns.refundOptions.exchange") },
                { value: "storeCredit", label: t("returns.refundOptions.storeCredit") }
              ]}
              values={returns.refunds}
              error={error("returns.refunds")}
              onChange={(refunds) => set({ refunds })}
            />
            <InlineChoices<ItemCondition>
              label={t("returns.conditions")}
              options={[
                { value: "new", label: t("returns.conditionOptions.new") },
                { value: "used", label: t("returns.conditionOptions.used") },
                { value: "damaged", label: t("returns.conditionOptions.damaged") },
                { value: "refurbished", label: t("returns.conditionOptions.refurbished") }
              ]}
              values={returns.conditions}
              details={t("returns.conditionsDetails")}
              onChange={(conditions) => set({ conditions })}
            />
          </>
        ) : null}
      </s-stack>
    </section>
  )
}
