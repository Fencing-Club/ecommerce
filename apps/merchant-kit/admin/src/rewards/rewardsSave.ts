import { canonicalJson } from "../../../shared/canonicalJson"
import {
  assertCurrentRewards,
  fetchRewards,
  fitsCheckout,
  type RewardsState,
  sameRewardsShop,
  saveFreeShipping,
  saveGifts,
  saveRewardsSettings,
  StoreLimitError,
  StaleRewardsError
} from "../../../shared/rewardsAdmin"
import { FreeShippingChangedError } from "../../../shared/shippingModel"
import type { AdminApi } from "../adminApi"
import { loadGiftStock, saveGiftStock } from "./rewardsApi"
import {
  freeShippingForm,
  freeShippingSettings,
  giftSettings,
  type RewardsForm,
  type TakeOver,
  stockChanges
} from "./rewardsForm"

export type SaveError =
  | "stale"
  | "tooLarge"
  | "failed"
  | "giftsFailed"
  | "freeShippingFailed"
  | "changed"
  | "discountLimit"
  | "deliveryLimit"

export const sameDraft = (a: unknown, b: unknown) => canonicalJson(a) === canonicalJson(b)

/**
 * What a save's banner says: a store limit or changed rates get their own; otherwise which part failed, when the
 * other part saved.
 */
function saveResult(
  shipping: { changed: boolean; error: unknown },
  gifts: { changed: boolean; error: unknown }
): SaveError | null {
  if (gifts.error instanceof StaleRewardsError) {
    return "stale"
  }
  const special = saveErrorOf(shipping.error) ?? saveErrorOf(gifts.error)
  if (special) {
    return special
  }
  if (shipping.error && gifts.error) {
    return "failed"
  }
  if (shipping.error) {
    return gifts.changed ? "freeShippingFailed" : "failed"
  }
  if (gifts.error) {
    return shipping.changed ? "giftsFailed" : "failed"
  }
  return null
}

function saveErrorOf(error: unknown): SaveError | null {
  if (error instanceof FreeShippingChangedError) {
    return "changed"
  }
  if (error instanceof StoreLimitError) {
    return error.limit === "automaticDiscounts" ? "discountLimit" : "deliveryLimit"
  }
  return null
}

type EditorApi = Pick<AdminApi, "query" | "idToken">

export function readRewards(api: EditorApi) {
  return fetchRewards(api.query, () => loadGiftStock(api))
}

type SaveInput = {
  api: EditorApi
  state: RewardsState
  saved: RewardsForm
  form: RewardsForm
  products: RewardsState["products"]
  takeOver: TakeOver | null
  fingerprint: string
}

/** Shipping commits its own settings. Re-read that commit before applying gifts with the new digest. */
export async function saveRewardsDraft({ api, state, form, saved, products, takeOver, fingerprint }: SaveInput) {
  const { timeZone, otherCurrencies } = state.shop
  const shippingChanged = !sameDraft(form.freeShipping, saved.freeShipping) || takeOver !== null
  const gifts = sameDraft(form.gifts, saved.gifts)
    ? null
    : giftSettings(form.gifts, timeZone, state.settings.gifts, otherCurrencies)
  if (gifts && !fitsCheckout({ ...state, products }, gifts)) {
    return { error: "tooLarge", next: null } as const
  }

  await assertCurrentRewards(api.query, state)
  let current = state
  let shippingError: unknown = null
  if (shippingChanged) {
    try {
      const freeShipping = await saveFreeShipping(api.query, state, {
        settings: freeShippingSettings(form.freeShipping, timeZone, state.settings.freeShipping.rateIds),
        form: freeShippingForm(form.freeShipping),
        takeOver: takeOver?.found.rateIds,
        turnOff: takeOver?.turnOff,
        fingerprint
      })
      current = await readRewards(api)
      if (
        !sameRewardsShop(state.shop, current.shop) ||
        !sameDraft(current.settings, { ...state.settings, freeShipping })
      ) {
        throw new StaleRewardsError()
      }
    } catch (error) {
      if (error instanceof StaleRewardsError) {
        throw error
      }
      shippingError = error
    }
  }

  let giftsError: unknown = null
  if (gifts) {
    // Don't write stock or checkout from an old snapshot after a partial shipping save.
    if (shippingChanged) {
      await assertCurrentRewards(api.query, current)
    }
    try {
      await saveGiftStock(api, stockChanges(form.gifts, saved.gifts), state.stock)
      await saveGifts(api.query, { ...current, products, stock: await loadGiftStock(api) }, gifts)
      await saveRewardsSettings(api.query, current, { ...current.settings, gifts })
    } catch (error) {
      giftsError = error
    }
  }
  const next = await readRewards(api)
  if (!sameRewardsShop(state.shop, next.shop)) {
    throw new StaleRewardsError()
  }
  const keep: Partial<RewardsForm> = {}
  if (shippingError && !(shippingError instanceof FreeShippingChangedError)) {
    keep.freeShipping = form.freeShipping
  }
  if (giftsError) {
    keep.gifts = form.gifts
  }
  return {
    next,
    keep,
    error: saveResult({ changed: shippingChanged, error: shippingError }, { changed: !!gifts, error: giftsError })
  }
}
