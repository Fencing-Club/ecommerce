import { useLayoutEffect, useRef, useState } from "preact/hooks"
import { reconcileShipping, type RewardsState } from "../../../shared/rewardsAdmin"
import type { GiftProduct } from "../../../shared/rewardsCatalog"
import { shippingRecovery } from "../../../shared/rewardsJournal"
import { foundFreeRates, ratesIn } from "../../../shared/rewardsShipping"
import type { AdminApi } from "../adminApi"
import type { Format } from "./format"
import { FreeShippingSection } from "./FreeShippingSection"
import type { OtherDiscounts } from "./rewardsApi"
import type { RewardsForm, TakeOver } from "./rewardsForm"
import { Summary } from "./Summary"

type ShippingEditorProps = {
  api: AdminApi
  state: RewardsState
  form: RewardsForm
  products: ReadonlyMap<string, GiftProduct>
  format: Format
  dirty: boolean
  busy: boolean
  reload(): Promise<void>
  fix(action: () => Promise<unknown>): Promise<void>
  takeOver: TakeOver | null
  onTakeOver(value: TakeOver | null): void
  errors: Record<string, string | undefined>
  otherDiscounts: OtherDiscounts["freeShipping"]
  onChange(field: RewardsForm["freeShipping"]): void
}

export function ShippingEditor({
  api,
  state,
  form,
  products,
  format,
  dirty,
  busy,
  reload,
  fix,
  takeOver,
  onTakeOver,
  errors,
  otherDiscounts,
  onChange
}: ShippingEditorProps) {
  const [requesting, setRequesting] = useState(false)
  // Returning from a permission prompt must never replace a newer draft or a different view.
  const pendingRef = useRef<AbortController | null>(null)
  useLayoutEffect(() => () => pendingRef.current?.abort(), [state, dirty, busy])
  const { timeZone } = state.shop
  const recovery = shippingRecovery(state)
  const rateIds = state.settings.freeShipping.rateIds
  const rateDeleted =
    state.model === "profiles" &&
    !state.shippingBlocked &&
    state.settings.freeShipping.on &&
    rateIds.length > 0 &&
    ratesIn(state.zones, new Set(rateIds)).length === 0

  async function requestAccess() {
    const { scopes } = api
    if (!scopes || dirty || busy || requesting) {
      return
    }
    const request = new AbortController()
    pendingRef.current = request
    setRequesting(true)
    const required = state.access?.read ? "write_markets" : "read_markets"
    try {
      const { optional, granted } = await scopes.query()
      if (request.signal.aborted) {
        return
      }
      if (!granted.includes(required)) {
        if (!optional.includes(required)) {
          throw new Error("Markets permission unavailable")
        }
        await scopes.request([required])
      }
      if (!request.signal.aborted) {
        await reload()
      }
    } catch {
      if (!request.signal.aborted) {
        api.toast.show(format.t("rewards.freeShipping.permissionError"), { isError: true })
      }
    } finally {
      pendingRef.current = null
      setRequesting(false)
    }
  }
  return (
    <div className="rw-layout">
      <FreeShippingSection
        model={state.model}
        access={state.access}
        issue={state.shippingIssue}
        onAccess={api.scopes ? requestAccess : undefined}
        recovery={recovery?.kind}
        onReconcile={() => {
          if (recovery && !dirty && !busy) {
            void fix(() => reconcileShipping(api.query, state, recovery.kind))
          }
        }}
        busy={dirty || busy || requesting}
        blocked={state.shippingBlocked}
        restricted={Boolean(
          (state.model === "profiles" && state.settings.freeShipping.customers) || state.checkout.delivery
        )}
        field={form.freeShipping}
        onChange={onChange}
        zones={state.zones}
        rateIds={rateIds}
        found={state.model === "profiles" ? foundFreeRates(state.zones, rateIds) : []}
        takeOver={takeOver}
        onTakeOver={onTakeOver}
        rateDeleted={rateDeleted}
        otherDiscounts={otherDiscounts}
        errors={errors}
        timeZone={timeZone}
        format={format}
      />

      <Summary
        form={form}
        products={products}
        zones={state.zones}
        rateIds={rateIds}
        currency={state.shop.currency}
        otherCurrencies={state.shop.otherCurrencies}
        timeZone={timeZone}
        format={format}
      />
    </div>
  )
}
