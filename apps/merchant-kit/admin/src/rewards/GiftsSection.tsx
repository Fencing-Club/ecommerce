import { numericId } from "../../../shared/adminApi"
import type { Gift } from "../../../shared/rewards"
import type { GiftProduct } from "../../../shared/rewardsAdmin"
import type { Format } from "./format"
import { GiftThumbnail, ScheduleNote, SectionHeader } from "./parts"
import {
  canAddTier,
  type GiftState,
  type GiftsField,
  giftName,
  giftState,
  newId,
  offeredList,
  parseAmount,
  rewardDates,
  scheduleState,
  type TierField
} from "./rewardsForm"
import { CustomersFields, DatesFields } from "./RuleFields"

const badgeTones: Record<NonNullable<GiftState>, "neutral" | "warning" | "critical"> = {
  off: "neutral",
  outOfStock: "warning",
  notOnOnlineStore: "warning",
  deleted: "critical"
}

/** Element IDs focus moves to after a gift or tier is removed. */
export const ids = {
  addTier: "add-tier",
  tierMinimum: (tierId: string) => `tier-${tierId}-minimum`,
  addGift: (tierId: string) => `tier-${tierId}-add-gift`,
  giftActions: (giftId: string) => `gift-${giftId}-actions`
}

/** A tier's name, for its group and buttons: "$175.00 tier", or "New tier" before it has an amount. */
export function tierName(tier: TierField, { t, money }: Format) {
  const amount = parseAmount(tier.minimum)
  return amount === null || amount <= 0
    ? t("rewards.gifts.newTier")
    : t("rewards.gifts.tier", { amount: money(amount) })
}

/** A gift row's details: its type, variant, value and, for a product, its stock. */
function giftMeta(gift: Gift, product: GiftProduct | undefined, state: GiftState, { t, money }: Format) {
  if (gift.type === "custom") {
    return [
      t("rewards.gifts.custom"),
      ...(gift.value === null ? [] : [t("rewards.gifts.value", { amount: money(gift.value) })])
    ]
  }
  if (!product) {
    return []
  }
  return [
    t("rewards.gifts.product"),
    ...(product.variantTitle && product.variantTitle !== "Default Title" ? [product.variantTitle] : []),
    t("rewards.gifts.value", { amount: money(product.price) }),
    ...(product.inventory !== null && state !== "outOfStock"
      ? [t("rewards.gifts.stock", { count: product.inventory })]
      : [])
  ]
}

function GiftRow({
  gift,
  products,
  format,
  onEdit,
  onToggle,
  onRemove
}: {
  gift: Gift
  products: ReadonlyMap<string, GiftProduct>
  format: Format
  onEdit: () => void
  onToggle: () => void
  onRemove: () => void
}) {
  const { t } = format
  const state = giftState(gift, products)
  const name = giftName(gift, products)
  const product = gift.type === "product" ? products.get(gift.variantId) : undefined
  const meta = giftMeta(gift, product, state, format)
  const menuId = `gift-${gift.id}-menu`
  return (
    <s-box padding="small-200">
      <s-grid gridTemplateColumns="auto 1fr auto" gap="base" alignItems="start">
        <GiftThumbnail src={gift.type === "custom" ? gift.image : (product?.image ?? null)} />
        <s-stack gap="small-100">
          <s-stack direction="inline" gap="small-200" alignItems="center">
            <s-text type="strong">{name}</s-text>
            {state && <s-badge tone={badgeTones[state]}>{t(`rewards.gifts.badge.${state}`)}</s-badge>}
          </s-stack>
          {gift.description && <s-text>{gift.description}</s-text>}
          <s-text color="subdued">{state === "deleted" ? t("rewards.gifts.deletedHelp") : meta.join(", ")}</s-text>
        </s-stack>
        <s-button
          id={ids.giftActions(gift.id)}
          variant="tertiary"
          icon="menu-horizontal"
          accessibilityLabel={t("rewards.gifts.actions", { name })}
          commandFor={menuId}
        />
        <s-menu id={menuId} accessibilityLabel={t("rewards.gifts.actions", { name })}>
          <s-button onClick={onEdit}>{t("rewards.gifts.edit")}</s-button>
          {product && (
            <s-button href={`shopify://admin/products/${numericId(product.productId)}`}>
              {t("rewards.gifts.openProduct")}
            </s-button>
          )}
          <s-button onClick={onToggle}>{t(gift.on ? "rewards.gifts.turnOff" : "rewards.gifts.turnOn")}</s-button>
          <s-button tone="critical" onClick={onRemove}>
            {t("rewards.gifts.remove")}
          </s-button>
        </s-menu>
      </s-grid>
    </s-box>
  )
}

function TierCard({
  tier,
  products,
  errors,
  format,
  onChange,
  onRemove,
  onAddGift,
  onEditGift,
  onRemoveGift
}: {
  tier: TierField
  products: ReadonlyMap<string, GiftProduct>
  errors: Record<string, string | undefined>
  format: Format
  onChange: (tier: TierField) => void
  onRemove: () => void
  onAddGift: () => void
  onEditGift: (gift: Gift) => void
  onRemoveGift: (gift: Gift) => void
}) {
  const { t } = format
  const name = tierName(tier, format)
  const noneOffered = tier.gifts.length > 0 && offeredList(tier, products) === null
  const giftsError = errors[`tier.${tier.id}.gifts`]
  return (
    // A fieldset, so a screen reader names the tier when focus moves into it. It draws nothing of its own.
    <fieldset
      aria-label={name}
      aria-describedby={giftsError ? `tier-${tier.id}-error` : undefined}
      style={{ border: 0, margin: 0, padding: 0, minInlineSize: 0 }}
    >
      <s-box border="base" borderRadius="base">
        <s-box padding="small-200" background="subdued" borderRadius="base base none none">
          <s-stack gap="small-200">
            <s-grid gridTemplateColumns="auto auto 1fr auto" gap="base" alignItems="center">
              <s-text>{t("rewards.gifts.cartReaches")}</s-text>
              <s-money-field
                id={ids.tierMinimum(tier.id)}
                label={t("rewards.gifts.cartReaches")}
                labelAccessibilityVisibility="exclusive"
                min={0}
                value={tier.minimum}
                error={errors[`tier.${tier.id}.minimum`]}
                onInput={(event) => onChange({ ...tier, minimum: event.currentTarget.value })}
              />
              <span />
              <s-button
                variant="tertiary"
                icon="delete"
                accessibilityLabel={t("rewards.gifts.removeTier", { tier: name })}
                onClick={onRemove}
              />
            </s-grid>
            {noneOffered && <s-text tone="caution">{t("rewards.gifts.noneOffered")}</s-text>}
          </s-stack>
        </s-box>
        {tier.gifts.map((gift) => (
          <s-box key={gift.id}>
            <s-divider />
            <GiftRow
              gift={gift}
              products={products}
              format={format}
              onEdit={() => onEditGift(gift)}
              onToggle={() =>
                onChange({
                  ...tier,
                  gifts: tier.gifts.map((each) => (each === gift ? { ...each, on: !each.on } : each))
                })
              }
              onRemove={() => onRemoveGift(gift)}
            />
          </s-box>
        ))}
        <s-divider />
        <s-box padding="small-200">
          <s-stack gap="small-100">
            <s-button
              id={ids.addGift(tier.id)}
              variant="tertiary"
              icon="plus"
              accessibilityLabel={t("rewards.gifts.addGiftTo", { tier: name })}
              onClick={onAddGift}
            >
              {t("rewards.gifts.addGift")}
            </s-button>
            {giftsError && (
              <s-text id={`tier-${tier.id}-error`} tone="critical">
                {giftsError}
              </s-text>
            )}
          </s-stack>
        </s-box>
      </s-box>
    </fieldset>
  )
}

/**
 * Gifts: Offer gifts, the customers and dates, the one gift order per customer limit, then the tiers, lowest first.
 * Unchecked, the tiers hide and stay saved.
 */
export function GiftsSection({
  field,
  onChange,
  products,
  errors,
  storeTags,
  timeZone,
  format,
  onAddGift,
  onEditGift,
  focus
}: {
  field: GiftsField
  onChange: (field: GiftsField) => void
  products: ReadonlyMap<string, GiftProduct>
  errors: Record<string, string | undefined>
  storeTags: readonly string[]
  timeZone: string
  format: Format
  onAddGift: (tierId: string) => void
  onEditGift: (tierId: string, giftId: string) => void
  /** Moves focus to the element with this ID once the page has drawn. */
  focus: (id: string) => void
}) {
  const { t } = format
  const schedule = field.on ? scheduleState(rewardDates(field.dates, timeZone)) : null
  const addTier = () => {
    const tier = { id: newId("t"), minimum: "", gifts: [] }
    onChange({ ...field, tiers: [...field.tiers, tier] })
    focus(ids.tierMinimum(tier.id))
  }
  const updateTier = (tier: TierField) =>
    onChange({ ...field, tiers: field.tiers.map((each) => (each.id === tier.id ? tier : each)) })
  const removeTier = (tier: TierField) => {
    const index = field.tiers.indexOf(tier)
    const tiers = field.tiers.filter((each) => each !== tier)
    onChange({ ...field, tiers })
    const next = tiers[index] ?? tiers[index - 1]
    focus(next ? ids.tierMinimum(next.id) : ids.addTier)
  }
  const removeGift = (tier: TierField, gift: Gift) => {
    const index = tier.gifts.indexOf(gift)
    const gifts = tier.gifts.filter((each) => each !== gift)
    updateTier({ ...tier, gifts })
    const next = gifts[index] ?? gifts[index - 1]
    focus(next ? ids.giftActions(next.id) : ids.addGift(tier.id))
  }
  const addTierButton = (
    <s-button id={ids.addTier} icon="plus" disabled={!canAddTier(field.tiers)} onClick={addTier}>
      {t("rewards.gifts.addTier")}
    </s-button>
  )
  return (
    <s-section>
      <s-stack gap="base">
        <SectionHeader
          heading={t("rewards.gifts.heading")}
          schedule={schedule}
          format={format}
          action={field.on && field.tiers.length > 0 ? addTierButton : undefined}
        />
        <s-checkbox
          id="gifts-on"
          label={t("rewards.gifts.offer")}
          details={t("rewards.gifts.offerHelp")}
          checked={field.on}
          onChange={(event) => onChange({ ...field, on: event.currentTarget.checked })}
        />
        {!field.on && field.tiers.length > 0 && (
          <s-text color="subdued">{t("rewards.gifts.offStays", { count: field.tiers.length })}</s-text>
        )}
        {field.on && (
          <>
            {schedule && (
              <ScheduleNote schedule={schedule} dates={rewardDates(field.dates, timeZone)} format={format} />
            )}
            <CustomersFields
              id="gifts"
              value={field.customers}
              onChange={(customers) => onChange({ ...field, customers })}
              storeTags={storeTags}
              tagsError={errors["gifts.tags"]}
              format={format}
            />
            <DatesFields
              id="gifts"
              value={field.dates}
              onChange={(dates) => onChange({ ...field, dates })}
              error={errors["gifts.dates"]}
              format={format}
            />
            <s-checkbox
              label={t("rewards.gifts.oncePerCustomer")}
              details={t("rewards.gifts.oncePerCustomerHelp")}
              checked={field.oncePerCustomer}
              onChange={(event) => onChange({ ...field, oncePerCustomer: event.currentTarget.checked })}
            />
            <s-checkbox
              label={t("rewards.gifts.addToOrders")}
              details={t("rewards.gifts.addToOrdersHelp")}
              checked={field.addCustomGiftsToOrders}
              onChange={(event) => onChange({ ...field, addCustomGiftsToOrders: event.currentTarget.checked })}
            />
            {field.tiers.length === 0 ? (
              <s-box border="base" borderRadius="base" padding="base">
                <s-stack gap="small-200" alignItems="center">
                  <s-text>{t("rewards.gifts.noTiers")}</s-text>
                  {addTierButton}
                  {errors["gifts.tiers"] && <s-text tone="critical">{errors["gifts.tiers"]}</s-text>}
                </s-stack>
              </s-box>
            ) : (
              field.tiers.map((tier) => (
                <TierCard
                  key={tier.id}
                  tier={tier}
                  products={products}
                  errors={errors}
                  format={format}
                  onChange={updateTier}
                  onRemove={() => removeTier(tier)}
                  onAddGift={() => onAddGift(tier.id)}
                  onEditGift={(gift) => onEditGift(tier.id, gift.id)}
                  onRemoveGift={(gift) => removeGift(tier, gift)}
                />
              ))
            )}
          </>
        )}
      </s-stack>
    </s-section>
  )
}
