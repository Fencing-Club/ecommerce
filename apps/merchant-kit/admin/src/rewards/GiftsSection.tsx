import { numericId } from "../../../shared/adminApi"
import type { Gift, RewardDates } from "../../../shared/rewards"
import type { GiftProduct } from "../../../shared/rewardsAdmin"
import type { Format } from "./format"
import { GiftThumbnail, ScheduleBadge, ScheduleNote, SectionHeader } from "./parts"
import {
  canAddTier,
  type CountingField,
  datesOverlap,
  type GiftState,
  type GiftsField,
  giftName,
  giftState,
  newTier,
  offeredList,
  parseAmount,
  rewardDates,
  scheduleState,
  type TierField
} from "./rewardsForm"
import { CountingFields, CustomersFields, DatesFields } from "./RuleFields"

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
  tierActions: (tierId: string) => `tier-${tierId}-actions`,
  tierRules: (tierId: string) => `tier-${tierId}-rules`,
  giftActions: (giftId: string) => `gift-${giftId}-actions`
}

/** A tier's name, for its group and buttons: "$175.00 tier", or "New tier" before it has an amount. */
export function tierName(tier: TierField, { t, money }: Format) {
  const amount = parseAmount(tier.minimum)
  return amount === null || amount <= 0
    ? t("rewards.gifts.newTier")
    : t("rewards.gifts.tier", { amount: money(amount) })
}

/** A gift row's details: its type, variant, value and its stock, when it's counted. */
function giftMeta(
  gift: Gift,
  product: GiftProduct | undefined,
  state: GiftState,
  stock: Record<string, number>,
  { t, money }: Format
) {
  if (gift.type === "custom") {
    return [
      t("rewards.gifts.custom"),
      ...(gift.value === null ? [] : [t("rewards.gifts.value", { amount: money(gift.value) })]),
      ...(gift.id in stock && state !== "outOfStock" ? [t("rewards.gifts.stock", { count: stock[gift.id] })] : [])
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
  stock,
  format,
  onEdit,
  onToggle,
  onRemove
}: {
  gift: Gift
  products: ReadonlyMap<string, GiftProduct>
  stock: Record<string, number>
  format: Format
  onEdit: () => void
  onToggle: () => void
  onRemove: () => void
}) {
  const { t } = format
  const state = giftState(gift, products, stock)
  const name = giftName(gift, products)
  const product = gift.type === "product" ? products.get(gift.variantId) : undefined
  const meta = giftMeta(gift, product, state, stock, format)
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

/** Whether a tier has customers or dates of its own. */
const hasOwnRules = (tier: TierField) => tier.customers.match !== "everyone" || tier.dates.set

/**
 * A tier's own rules as one line: "Only customers tagged Club member, Dec 1 to Dec 24, 2026". An ended tier says when
 * it ended instead.
 */
function tierRuleLine(tier: TierField, dates: RewardDates, schedule: "scheduled" | "ended" | null, format: Format) {
  const { t } = format
  if (schedule === "ended" && dates.endsAt) {
    return t("rewards.tierRules.ended", { date: format.date(dates.endsAt) })
  }
  const { match, tags } = tier.customers
  const customers =
    match === "everyone" || tags.length === 0
      ? null
      : t(match === "any" ? "rewards.tierRules.tagged" : "rewards.tierRules.notTagged", { tags: format.or(tags) })
  const when = datesText(dates, format)
  return customers && when ? t("rewards.tierRules.both", { customers, dates: when }) : (customers ?? when)
}

/** A tier's dates on its rule line: "Dec 1 to Dec 24, 2026", "From Dec 1, 2026" or "Until Dec 24, 2026". */
function datesText({ startsAt, endsAt }: RewardDates, format: Format) {
  const { t } = format
  if (startsAt && endsAt) {
    return format.dateRange(startsAt, endsAt)
  }
  if (startsAt) {
    return t("rewards.summary.datesFrom", { start: format.date(startsAt) })
  }
  return endsAt ? t("rewards.summary.datesUntil", { end: format.date(endsAt) }) : null
}

function TierCard({
  tier,
  products,
  stock,
  giftDates,
  errors,
  timeZone,
  format,
  onChange,
  onRemove,
  onEditRules,
  onAddGift,
  onEditGift,
  onRemoveGift
}: {
  tier: TierField
  products: ReadonlyMap<string, GiftProduct>
  stock: Record<string, number>
  /** The dates for all gifts, which a tier's own dates must overlap for shoppers to see it. */
  giftDates: RewardDates
  errors: Record<string, string | undefined>
  timeZone: string
  format: Format
  onChange: (tier: TierField) => void
  onRemove: () => void
  /** Opens the tier's dates and customers, from the button with this ID. */
  onEditRules: (from: string) => void
  onAddGift: () => void
  onEditGift: (gift: Gift) => void
  onRemoveGift: (gift: Gift) => void
}) {
  const { t } = format
  const name = tierName(tier, format)
  const noneOffered = tier.gifts.length > 0 && offeredList(tier, products, stock) === null
  const giftsError = errors[`tier.${tier.id}.gifts`]
  const rulesError = errors[`tier.${tier.id}.rules`]
  const dates = rewardDates(tier.dates, timeZone)
  const schedule = scheduleState(dates)
  const ruleLine = hasOwnRules(tier) ? tierRuleLine(tier, dates, schedule, format) : null
  const outsideGiftDates = tier.dates.set && schedule !== "ended" && !datesOverlap(dates, giftDates)
  const menuId = `tier-${tier.id}-menu`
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
              <span>
                <ScheduleBadge schedule={schedule} format={format} />
              </span>
              <s-button
                id={ids.tierActions(tier.id)}
                variant="tertiary"
                icon="menu-horizontal"
                accessibilityLabel={t("rewards.gifts.actions", { name })}
                commandFor={menuId}
              />
              <s-menu id={menuId} accessibilityLabel={t("rewards.gifts.actions", { name })}>
                <s-button icon="calendar-time" onClick={() => onEditRules(ids.tierActions(tier.id))}>
                  {t("rewards.tierRules.set")}
                </s-button>
                <s-button icon="delete" tone="critical" onClick={onRemove}>
                  {t("rewards.gifts.removeTier")}
                </s-button>
              </s-menu>
            </s-grid>
            {(ruleLine || rulesError) && (
              <s-stack direction="inline" gap="small-200" alignItems="center">
                <s-icon type="calendar-time" tone="neutral" />
                {ruleLine && <s-text color="subdued">{ruleLine}</s-text>}
                <s-link
                  id={ids.tierRules(tier.id)}
                  accessibilityLabel={t("rewards.tierRules.editLabel", { tier: name })}
                  onClick={() => onEditRules(ids.tierRules(tier.id))}
                >
                  {t("rewards.tierRules.edit")}
                </s-link>
              </s-stack>
            )}
            {rulesError && <s-text tone="critical">{rulesError}</s-text>}
            {outsideGiftDates && <s-text tone="caution">{t("rewards.tierRules.outsideGiftDates")}</s-text>}
            {noneOffered && <s-text tone="caution">{t("rewards.gifts.noneOffered")}</s-text>}
          </s-stack>
        </s-box>
        {tier.gifts.map((gift) => (
          <s-box key={gift.id}>
            <s-divider />
            <GiftRow
              gift={gift}
              products={products}
              stock={stock}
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
 * Gifts: Offer gifts, the customers, what counts toward tiers, the dates, the one gift order per customer limit, then
 * the tiers, lowest first, each with its own dates and customers behind its menu. Unchecked, the tiers hide and stay
 * saved.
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
  onEditTierRules,
  onBrowseCollections,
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
  /** Opens a tier's dates and customers, from the button with the ID `from`. */
  onEditTierRules: (tierId: string, from: string) => void
  onBrowseCollections: (chosen: readonly string[], most: number) => Promise<CountingField["collections"] | null>
  /** Moves focus to the element with this ID once the page has drawn. */
  focus: (id: string) => void
}) {
  const { t } = format
  const giftDates = rewardDates(field.dates, timeZone)
  const schedule = field.on ? scheduleState(giftDates) : null
  const addTier = () => {
    const tier = newTier()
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
            <CountingFields
              value={field.counting}
              onChange={(counting) => onChange({ ...field, counting })}
              error={errors["gifts.collections"]}
              onBrowse={onBrowseCollections}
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
                  stock={field.stock}
                  giftDates={giftDates}
                  errors={errors}
                  timeZone={timeZone}
                  format={format}
                  onChange={updateTier}
                  onRemove={() => removeTier(tier)}
                  onEditRules={(from) => onEditTierRules(tier.id, from)}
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
