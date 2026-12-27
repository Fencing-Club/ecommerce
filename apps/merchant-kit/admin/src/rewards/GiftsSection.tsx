import { useRef, useState } from "preact/hooks"
import { numericId } from "../../../shared/adminApi"
import type { Gift, RewardDates } from "../../../shared/rewards"
import type { GiftProduct } from "../../../shared/rewardsCatalog"
import { useMediaQuery } from "../useMediaQuery"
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
  hiddenTierReasons,
  newTier,
  parseAmount,
  rewardDates,
  scheduleState,
  type TierField
} from "./rewardsForm"
import { CountingFields, CustomersFields, DatesFields, TagPicker } from "./RuleFields"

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
  onEdit: (opener: string) => void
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
      <s-grid gridTemplateColumns="auto minmax(0,1fr) auto" gap="small-100" alignItems="center">
        <GiftThumbnail src={gift.type === "custom" ? gift.image : (product?.image ?? null)} />
        <div className="rw-gift-details">
          <s-stack direction="inline" gap="small-200" alignItems="center">
            <s-link
              id={`gift-${gift.id}-edit`}
              onClick={() => onEdit(`gift-${gift.id}-edit`)}
              accessibilityLabel={t("rewards.home.edit", { name })}
            >
              {name}
            </s-link>
            {state && <s-badge tone={badgeTones[state]}>{t(`rewards.gifts.badge.${state}`)}</s-badge>}
          </s-stack>
          <span className="rw-sub">{state === "deleted" ? t("rewards.gifts.deletedHelp") : meta.join(", ")}</span>
        </div>
        <s-clickable
          id={ids.giftActions(gift.id)}
          padding="small-200"
          borderRadius="base"
          accessibilityLabel={t("rewards.gifts.actions", { name })}
          commandFor={menuId}
        >
          <s-icon type="menu-horizontal" />
        </s-clickable>
        <s-menu id={menuId} accessibilityLabel={t("rewards.gifts.actions", { name })}>
          <s-button onClick={() => onEdit(ids.giftActions(gift.id))}>{t("rewards.gifts.edit")}</s-button>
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
  hover,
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
  hover: boolean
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
  onEditGift: (gift: Gift, opener: string) => void
  onRemoveGift: (gift: Gift) => void
}) {
  const { t } = format
  const name = tierName(tier, format)
  const hiddenReasons = hiddenTierReasons(tier, products, stock)
  const warningId = `tier-${tier.id}-hidden`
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
        <s-box padding="small-400 small-200" background="subdued" borderRadius="base base none none">
          <s-stack gap="small-200">
            <div className="rw-tier-top" data-invalid={errors[`tier.${tier.id}.minimum`] ? "" : undefined}>
              <span className="rw-tier-label">
                <s-text>{t("rewards.gifts.cartReaches")}</s-text>
              </span>
              <div className="rw-tier-amount">
                <s-money-field
                  currencyCode={format.currency}
                  id={ids.tierMinimum(tier.id)}
                  label={t("rewards.gifts.cartReaches")}
                  labelAccessibilityVisibility="exclusive"
                  min={0}
                  value={tier.minimum}
                  error={errors[`tier.${tier.id}.minimum`]}
                  onInput={(event) => onChange({ ...tier, minimum: event.currentTarget.value })}
                />
              </div>
              <div className="rw-tier-tools">
                {hiddenReasons && (
                  <s-clickable
                    padding="small-200"
                    borderRadius="base"
                    accessibilityLabel={t("rewards.gifts.whyHidden", { tier: name })}
                    interestFor={hover ? warningId : undefined}
                    commandFor={warningId}
                    command="--show"
                  >
                    <s-icon type="alert-triangle" tone="warning" />
                  </s-clickable>
                )}
                <s-clickable
                  id={ids.tierActions(tier.id)}
                  padding="small-200"
                  borderRadius="base"
                  accessibilityLabel={t("rewards.gifts.actions", { name })}
                  commandFor={menuId}
                >
                  <s-icon type="menu-horizontal" />
                </s-clickable>
              </div>
              <s-menu id={menuId} accessibilityLabel={t("rewards.gifts.actions", { name })}>
                <s-button onClick={() => onEditRules(ids.tierActions(tier.id))}>{t("rewards.tierRules.set")}</s-button>
                <s-button tone="critical" onClick={onRemove}>
                  {t("rewards.gifts.removeTier")}
                </s-button>
              </s-menu>
            </div>
            {hiddenReasons && (
              <s-popover id={warningId}>
                <s-box padding="base" maxInlineSize="280px">
                  <s-stack gap="small-200">
                    <s-text type="strong">{t("rewards.gifts.hidden")}</s-text>
                    {Array.from(hiddenReasons, ([reason, count]) => (
                      <s-text key={reason}>
                        {tier.gifts.length === 1
                          ? t(`rewards.gifts.singleReason.${reason}`)
                          : t(`rewards.gifts.reason.${reason}`, { count })}
                      </s-text>
                    ))}
                  </s-stack>
                </s-box>
              </s-popover>
            )}
            {(ruleLine || rulesError || schedule) && (
              <s-stack direction="inline" gap="small-200" alignItems="center">
                <ScheduleBadge schedule={schedule} format={format} />
                <s-icon type="calendar-time" />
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
              onEdit={(from) => onEditGift(gift, from)}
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
        <s-box padding="small-400 small-200">
          <div className="rw-tier-actions">
            <s-button
              id={ids.addGift(tier.id)}
              icon="plus"
              variant="tertiary"
              accessibilityLabel={t("rewards.gifts.addGiftTo", { tier: name })}
              onClick={onAddGift}
            >
              {t("rewards.gifts.addGift")}
            </s-button>
            {!ruleLine && !rulesError && (
              <s-link
                id={ids.tierRules(tier.id)}
                accessibilityLabel={t("rewards.tierRules.editLabel", { tier: name })}
                onClick={() => onEditRules(ids.tierRules(tier.id))}
              >
                {t("rewards.tierRules.set")}
              </s-link>
            )}
          </div>
          {giftsError && (
            <s-text id={`tier-${tier.id}-error`} tone="critical">
              {giftsError}
            </s-text>
          )}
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
  savedTags,
  onChange,
  products,
  errors,
  timeZone,
  format,
  onAddGift,
  onEditGift,
  onEditTierRules,
  onBrowseCollections,
  focus
}: {
  field: GiftsField
  savedTags: readonly string[]
  onChange: (field: GiftsField) => void
  products: ReadonlyMap<string, GiftProduct>
  errors: Record<string, string | undefined>
  timeZone: string
  format: Format
  onAddGift: (tierId: string) => void
  onEditGift: (tierId: string, giftId: string, opener: string) => void
  /** Opens a tier's dates and customers, from the button with the ID `from`. */
  onEditTierRules: (tierId: string, from: string) => void
  onBrowseCollections: (chosen: readonly string[], most: number) => Promise<CountingField["collections"] | null>
  /** Moves focus to the element with this ID once the page has drawn. */
  focus: (id: string) => void
}) {
  const { t } = format
  const confirmation = useRef<HTMLElementTagNameMap["s-modal"]>(null)
  // On touch screens the simulated hover can close the popover immediately after a tap.
  const hover = useMediaQuery("(hover: hover)")
  const [removal, setRemoval] = useState<{ tier: TierField; gift?: Gift }>()
  const confirm = (tier: TierField, gift?: Gift) => {
    setRemoval({ tier, gift })
    confirmation.current?.showOverlay()
  }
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
    <div className="rw-layout">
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
          {(field.on || field.tiers.length > 0) && (
            <>
              {schedule && (
                <ScheduleNote schedule={schedule} dates={rewardDates(field.dates, timeZone)} format={format} />
              )}
              {!canAddTier(field.tiers) && <s-text color="subdued">{t("rewards.home.tierLimit")}</s-text>}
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
                    hover={hover}
                    products={products}
                    stock={field.stock}
                    giftDates={giftDates}
                    errors={errors}
                    timeZone={timeZone}
                    format={format}
                    onChange={updateTier}
                    onRemove={() => confirm(tier)}
                    onEditRules={(from) => onEditTierRules(tier.id, from)}
                    onAddGift={() => onAddGift(tier.id)}
                    onEditGift={(gift, from) => onEditGift(tier.id, gift.id, from)}
                    onRemoveGift={(gift) => confirm(tier, gift)}
                  />
                ))
              )}
            </>
          )}
        </s-stack>
      </s-section>
      {field.on && (
        <s-section>
          <s-stack gap="base">
            <s-heading>{t("rewards.home.rules")}</s-heading>
            <CustomersFields
              id="gifts"
              value={field.customers}
              onChange={(customers) => onChange({ ...field, customers })}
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
              checked={field.oncePerCustomer}
              onChange={(event) =>
                onChange({ ...field, oncePerCustomer: event.currentTarget.checked, pendingExclusionTag: undefined })
              }
            />
            {field.oncePerCustomer && (
              <TagPicker
                id="gifts-exclusion-tags"
                details={t("rewards.gifts.oncePerCustomerHelp")}
                tags={field.exclusionTags}
                savedTags={savedTags}
                draft={field.pendingExclusionTag}
                onChange={(exclusionTags, pendingExclusionTag) =>
                  onChange({ ...field, exclusionTags, pendingExclusionTag })
                }
                error={errors["gifts.exclusionTags"]}
                format={format}
              />
            )}
            <s-checkbox
              label={t("rewards.gifts.addToOrders")}
              details={t("rewards.gifts.addToOrdersHelp")}
              checked={field.addCustomGiftsToOrders}
              onChange={(event) => onChange({ ...field, addCustomGiftsToOrders: event.currentTarget.checked })}
            />
          </s-stack>
        </s-section>
      )}
      <s-modal
        ref={confirmation}
        heading={
          removal
            ? t("rewards.home.remove", {
                name: removal.gift ? giftName(removal.gift, products) : tierName(removal.tier, format)
              })
            : t("rewards.gifts.removeTier")
        }
        onHide={() => setRemoval(undefined)}
      >
        <s-paragraph>{t(removal?.gift ? "rewards.home.removeGiftHint" : "rewards.home.removeTierHint")}</s-paragraph>
        <s-button slot="secondary-actions" onClick={() => confirmation.current?.hideOverlay()}>
          {t("rewards.dialog.cancel")}
        </s-button>
        <s-button
          slot="primary-action"
          variant="primary"
          tone="critical"
          onClick={() => {
            if (!removal) {
              return
            }
            confirmation.current?.hideOverlay()
            if (removal.gift) {
              removeGift(removal.tier, removal.gift)
            } else {
              removeTier(removal.tier)
            }
          }}
        >
          {t(removal?.gift ? "rewards.gifts.remove" : "rewards.gifts.removeTier")}
        </s-button>
      </s-modal>
    </div>
  )
}
