import { useEffect, useRef, useState } from "preact/hooks"
import { numericId } from "../../../shared/adminApi"
import { type CustomGift, type Gift, maxGiftCount, maxGiftStock, type ProductGift } from "../../../shared/rewards"
import { fetchGiftProducts, type GiftProduct } from "../../../shared/rewardsCatalog"
import type { AdminApi } from "../adminApi"
import type { Format } from "./format"
import { GiftThumbnail } from "./parts"
import { isPhotoAllowed, photoTypes, uploadPhoto } from "./rewardsApi"
import { amountField, maxProductGifts, newId, parseAmount } from "./rewardsForm"

export const giftDialogId = "reward-gift"

/** What the dialog edits: a tier's new gift, or one of its gifts. */
export type GiftTarget = { tierId: string; gift: Gift | null }

type Draft = {
  type: "product" | "custom"
  variantId: string | null
  /** A product gift's name as kept, for a product that was deleted. */
  productName: string
  name: string
  imageId: string | null
  image: string | null
  description: string
  count: string
  value: string
  cost: string
  trackStock: boolean
  inStock: string
  on: boolean
}

type Upload = { state: "idle" } | { state: "uploading"; file: string } | { state: "failed"; file: string }

const emptyDraft: Draft = {
  type: "product",
  variantId: null,
  productName: "",
  name: "",
  imageId: null,
  image: null,
  description: "",
  count: "1",
  value: "",
  cost: "",
  trackStock: false,
  inStock: "",
  on: true
}

function toDraft(gift: Gift | null, canAddProduct: boolean, stock: Record<string, number>): Draft {
  if (!gift) {
    return { ...emptyDraft, type: canAddProduct ? "product" : "custom" }
  }
  const shared = { ...emptyDraft, description: gift.description, count: String(gift.count), on: gift.on }
  return gift.type === "product"
    ? { ...shared, type: "product", variantId: gift.variantId, productName: gift.name }
    : {
        ...shared,
        type: "custom",
        name: gift.name,
        imageId: gift.imageId,
        image: gift.image,
        value: amountField(gift.value),
        cost: amountField(gift.cost),
        trackStock: gift.id in stock,
        inStock: gift.id in stock ? String(stock[gift.id]) : ""
      }
}

/** A stock count as typed: a whole number from 0, or null. */
function parseStock(value: string) {
  const count = value.trim() === "" ? Number.NaN : Number(value)
  return Number.isInteger(count) && count >= 0 && count <= maxGiftStock ? count : null
}

/** A whole number of things, at least 1. */
const itemCount = (value: string) => Math.max(1, Math.floor(Number(value)) || 1)

/**
 * Adds or edits a tier's gift: a product from the store, or a custom gift with its own name, photo, value and cost.
 * Both have a short description and how many things the gift is, which sets how the cart words it.
 */
export function GiftDialog({
  api,
  target,
  tierGifts,
  productGifts,
  addsToOrders,
  products,
  stock,
  onProduct,
  onSave,
  onRemove,
  onClose,
  format
}: {
  api: AdminApi
  target: GiftTarget | null
  /** The tier's other gifts, so the same product isn't added twice. */
  tierGifts: readonly Gift[]
  /** How many product gifts every tier holds. */
  productGifts: number
  /** Whether custom gifts go on orders, so the packer needs no note. */
  addsToOrders: boolean
  products: ReadonlyMap<string, GiftProduct>
  /** The tracked custom gifts' stock, by gift ID. */
  stock: Record<string, number>
  /** Keeps a product the picker found, so the page can show it. */
  onProduct: (product: GiftProduct) => void
  /** Keeps the gift and, for a custom gift, its stock: a count, or null when it isn't tracked. */
  onSave: (gift: Gift, inStock: number | null) => void
  /** Removes the gift being edited, from the dialog's footer when its product was deleted. */
  onRemove: (gift: Gift) => void
  onClose: () => void
  format: Format
}) {
  const { t, money } = format
  const modal = useRef<HTMLElementTagNameMap["s-modal"]>(null)
  const editing = target?.gift ?? null
  const canAddProduct = editing?.type === "product" || productGifts < maxProductGifts
  const [draft, setDraft] = useState<Draft>(() => toDraft(editing, canAddProduct, stock))
  const [upload, setUpload] = useState<Upload>({ state: "idle" })
  const chooser = useRef(0)
  const lastFile = useRef<File | null>(null)
  /** Add gift was pressed during an upload, so the gift is added once the photo is in. */
  const [saveAfterUpload, setSaveAfterUpload] = useState(false)
  const [errors, setErrors] = useState<{ product?: string; photo?: string }>({})
  const [tried, setTried] = useState(false)
  const [picking, setPicking] = useState(false)

  useEffect(() => {
    chooser.current += 1
    lastFile.current = null
    setPicking(false)
    if (target) {
      setDraft(toDraft(target.gift, canAddProduct, stock))
      setUpload({ state: "idle" })
      setSaveAfterUpload(false)
      setErrors({})
      setTried(false)
      modal.current?.showOverlay()
    } else {
      modal.current?.hideOverlay()
    }
    // Only a new target resets the dialog: the product limit doesn't change while it's open.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [target])

  const product = draft.variantId ? products.get(draft.variantId) : undefined
  const count = itemCount(draft.count)
  const shownName = draft.type === "product" ? (product?.productTitle ?? draft.productName) : draft.name.trim()

  const pick = async () => {
    const session = chooser.current
    setPicking(true)
    try {
      const picked = await api.pickVariant()
      if (!picked) {
        return
      }
      const variantId = picked.id
      const found = (await fetchGiftProducts(api.query, [variantId])).get(variantId)
      if (session !== chooser.current) {
        return
      }
      if (found) {
        onProduct(found)
      }
      setDraft((current) => ({ ...current, variantId, productName: found?.productTitle ?? "" }))
      setErrors({ ...errors, product: undefined })
    } catch {
      api.toast.show(t("rewards.errors.failed.heading"), { isError: true })
    } finally {
      setPicking(false)
    }
  }

  const addPhoto = async (file: File | undefined) => {
    if (!file) {
      return
    }
    if (!isPhotoAllowed(file)) {
      setErrors({ ...errors, photo: t("rewards.dialog.wrongFile") })
      return
    }
    setErrors({ ...errors, photo: undefined })
    const session = chooser.current
    lastFile.current = file
    setUpload({ state: "uploading", file: file.name })
    try {
      const photo = await uploadPhoto(api.query, file)
      if (session !== chooser.current) {
        return
      }
      setDraft((current) => ({ ...current, imageId: photo.id, image: photo.url }))
      setUpload({ state: "idle" })
    } catch {
      if (session !== chooser.current) {
        return
      }
      setUpload({ state: "failed", file: file.name })
      setSaveAfterUpload(false)
    }
  }

  useEffect(() => {
    if (saveAfterUpload && upload.state === "idle") {
      setSaveAfterUpload(false)
      save()
    }
    // Runs when an upload ends, with the photo in the draft.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [saveAfterUpload, upload.state, draft.image])

  const inStock = draft.trackStock ? parseStock(draft.inStock) : null
  const duplicateName = tierGifts.some(
    (gift) => gift.id !== editing?.id && gift.type === "custom" && gift.name === draft.name.trim()
  )
  const invalidPrice = (value: string) => value.trim() !== "" && (parseAmount(value) ?? -1) < 0
  const missingName = draft.name.trim() === "" ? t("rewards.dialog.enterName") : undefined
  const issues = {
    name: duplicateName ? t("rewards.home.duplicate") : missingName,
    count:
      !/^\d+$/.test(draft.count) || Number(draft.count) !== count || count > maxGiftCount
        ? t("rewards.home.countError", { max: maxGiftCount })
        : undefined,
    value: invalidPrice(draft.value) ? t("rewards.home.priceError") : undefined,
    cost: invalidPrice(draft.cost) ? t("rewards.home.priceError") : undefined,
    inStock: draft.trackStock && inStock === null ? t("rewards.dialog.enterStock") : undefined
  }
  function focusProblem(name: string) {
    requestAnimationFrame(() => modal.current?.querySelector<HTMLElement>(`#gift-field-${name}`)?.focus())
  }

  function save() {
    if (!target) {
      return
    }
    if (draft.type === "custom" && upload.state === "uploading") {
      setSaveAfterUpload(true)
      return
    }
    setTried(true)
    if (issues.count) {
      focusProblem("count")
      return
    }
    const id = editing?.id ?? newId("g")
    const shared = { id, description: draft.description.trim(), count, on: draft.on }
    if (draft.type === "product") {
      const duplicate = tierGifts.some(
        (gift) => gift.id !== id && gift.type === "product" && gift.variantId === draft.variantId
      )
      if (!draft.variantId || !product || duplicate) {
        focusProblem("product")
        setErrors({ product: t(duplicate ? "rewards.dialog.duplicate" : "rewards.dialog.chooseProductError") })
        return
      }
      const gift: ProductGift = {
        ...shared,
        type: "product",
        variantId: draft.variantId,
        productId: product?.productId ?? (editing?.type === "product" ? editing.productId : ""),
        name: shownName
      }
      onSave(gift, null)
      return
    }
    const invalid = Object.entries(issues).find(([, message]) => message)
    if (invalid) {
      focusProblem(invalid[0])
      return
    }
    const gift: CustomGift = {
      ...shared,
      type: "custom",
      name: draft.name.trim(),
      imageId: draft.imageId,
      image: draft.image,
      value: parseAmount(draft.value),
      cost: parseAmount(draft.cost)
    }
    onSave(gift, inStock)
  }

  const productDetails = (found: GiftProduct) =>
    [
      ...(found.variantTitle && found.variantTitle !== "Default Title" ? [found.variantTitle] : []),
      t("rewards.gifts.value", { amount: money(found.price) }),
      found.cost === null ? t("rewards.dialog.noCost") : t("rewards.dialog.cost", { amount: money(found.cost) }),
      ...(found.inventory === null ? [] : [t("rewards.dialog.stock", { count: found.inventory })])
    ].join(", ")
  const wording = shownName
    ? [
        t("rewards.dialog.countHelp"),
        t(count === 1 ? "rewards.dialog.wordingOne" : "rewards.dialog.wordingMore", { name: shownName }),
        ...(count > 1 && draft.type === "custom" ? [t("rewards.dialog.plural")] : [])
      ].join(" ")
    : t("rewards.dialog.countHelp")
  const deletedProduct = draft.type === "product" && draft.variantId !== null && !product

  return (
    <s-modal
      id={giftDialogId}
      ref={modal}
      heading={t(editing ? "rewards.dialog.editHeading" : "rewards.dialog.addHeading")}
      onHide={onClose}
    >
      <s-stack gap="base">
        {!editing && (
          <s-choice-list
            name="reward-gift-type"
            label={t("rewards.dialog.type")}
            values={[draft.type]}
            onChange={(event) => {
              const type = event.currentTarget.values[0] === "custom" ? "custom" : "product"
              setDraft({ ...draft, type })
              setErrors({})
              setTried(false)
            }}
          >
            <s-choice value="product" disabled={!canAddProduct}>
              {t("rewards.dialog.product")}
              <s-text slot="details">
                {canAddProduct ? t("rewards.dialog.productHelp") : t("rewards.dialog.productLimit")}
              </s-text>
            </s-choice>
            <s-choice value="custom">
              {t("rewards.dialog.custom")}
              <s-text slot="details">{t("rewards.dialog.customHelp")}</s-text>
            </s-choice>
          </s-choice-list>
        )}
        {!editing && <s-divider />}

        {draft.type === "product" &&
          (draft.variantId ? (
            <s-stack gap="small-200">
              {!product && (
                <s-banner tone="critical" heading={t("rewards.dialog.deleted.heading", { name: draft.productName })}>
                  {t("rewards.dialog.deleted.body")}
                </s-banner>
              )}
              {product && !product.onlineStore && (
                <s-banner
                  tone="warning"
                  heading={t("rewards.dialog.notOnline.heading", { name: product.productTitle })}
                >
                  {t("rewards.dialog.notOnline.body")}
                  <s-button
                    slot="secondary-actions"
                    href={`shopify://admin/products/${numericId(product.productId)}`}
                    target="_blank"
                  >
                    {t("rewards.dialog.openProduct")}
                  </s-button>
                </s-banner>
              )}
              <s-grid gridTemplateColumns="auto 1fr auto" gap="base" alignItems="center">
                <GiftThumbnail src={product?.image ?? null} />
                <s-stack gap="small-100">
                  <s-text type="strong">{shownName}</s-text>
                  {product && <s-text color="subdued">{productDetails(product)}</s-text>}
                  {product?.cost === null && <s-text color="subdued">{t("rewards.dialog.noCostHelp")}</s-text>}
                </s-stack>
                <s-button id="gift-field-product" loading={picking} onClick={pick}>
                  {t(product ? "rewards.dialog.change" : "rewards.dialog.chooseProduct")}
                </s-button>
              </s-grid>
              {errors.product && <s-text tone="critical">{errors.product}</s-text>}
            </s-stack>
          ) : (
            <s-stack gap="small-200" alignItems="start">
              <s-button id="gift-field-product" loading={picking} onClick={pick}>
                {t("rewards.dialog.chooseProduct")}
              </s-button>
              {errors.product && <s-text tone="critical">{errors.product}</s-text>}
            </s-stack>
          ))}

        {draft.type === "custom" && (
          <>
            <s-text-field
              label={t("rewards.dialog.name")}
              details={t("rewards.dialog.nameHelp")}
              value={draft.name}
              id="gift-field-name"
              error={tried ? issues.name : undefined}
              onInput={(event) => setDraft({ ...draft, name: event.currentTarget.value })}
            />
            <s-stack gap="small-200">
              <s-text type="strong">{t("rewards.dialog.photo")}</s-text>
              {draft.image && (
                <s-stack direction="inline" gap="base" alignItems="center">
                  <s-thumbnail src={draft.image} alt="" size="small" />
                  <s-button variant="tertiary" onClick={() => setDraft({ ...draft, imageId: null, image: null })}>
                    {t("rewards.dialog.removePhoto")}
                  </s-button>
                </s-stack>
              )}
              {upload.state === "uploading" && (
                <s-stack direction="inline" gap="small-200" alignItems="center">
                  <s-spinner accessibilityLabel={t("rewards.dialog.uploading", { file: upload.file })} size="base" />
                  <s-text>{t("rewards.dialog.uploading", { file: upload.file })}</s-text>
                </s-stack>
              )}
              {!draft.image && upload.state !== "uploading" && (
                <s-drop-zone
                  label={t("rewards.dialog.addPhoto")}
                  labelAccessibilityVisibility="exclusive"
                  accept={photoTypes.join(",")}
                  error={errors.photo}
                  onInput={(event) => void addPhoto(event.currentTarget.files[0])}
                  onDropRejected={() => setErrors({ ...errors, photo: t("rewards.dialog.wrongFile") })}
                >
                  <s-stack gap="small-100" alignItems="center">
                    <s-button>{t("rewards.dialog.addPhoto")}</s-button>
                    <s-text color="subdued">{t("rewards.dialog.dropPhoto")}</s-text>
                  </s-stack>
                </s-drop-zone>
              )}
              {upload.state === "failed" ? (
                <s-stack direction="inline" gap="small-200" alignItems="center">
                  <s-text tone="critical">{t("rewards.dialog.uploadFailed", { file: upload.file })}</s-text>
                  <s-button variant="tertiary" onClick={() => void addPhoto(lastFile.current ?? undefined)}>
                    {t("rewards.dialog.retry")}
                  </s-button>
                </s-stack>
              ) : (
                !draft.image &&
                upload.state === "idle" &&
                !errors.photo && <s-text color="subdued">{t("rewards.dialog.wrongFile")}</s-text>
              )}
            </s-stack>
          </>
        )}

        <s-text-field
          label={t("rewards.dialog.description")}
          details={t("rewards.dialog.descriptionHelp")}
          value={draft.description}
          onInput={(event) => setDraft({ ...draft, description: event.currentTarget.value })}
        />
        <s-stack gap="small-300">
          <s-box maxInlineSize="160px">
            <s-number-field
              label={t("rewards.dialog.count")}
              min={1}
              step={1}
              max={maxGiftCount}
              id="gift-field-count"
              error={tried ? issues.count : undefined}
              value={draft.count}
              onInput={(event) => setDraft({ ...draft, count: event.currentTarget.value })}
            />
          </s-box>
          <s-text color="subdued">{wording}</s-text>
        </s-stack>

        {draft.type === "custom" && (
          <>
            <s-grid gridTemplateColumns="repeat(auto-fit,minmax(min(180px,100%),1fr))" gap="base">
              <s-money-field
                currencyCode={format.currency}
                label={t("rewards.dialog.value")}
                details={t("rewards.dialog.valueHelp")}
                min={0}
                id="gift-field-value"
                error={tried ? issues.value : undefined}
                value={draft.value}
                onInput={(event) => setDraft({ ...draft, value: event.currentTarget.value })}
              />
              <s-money-field
                currencyCode={format.currency}
                label={t("rewards.dialog.giftCost")}
                details={t("rewards.dialog.giftCostHelp")}
                min={0}
                id="gift-field-cost"
                error={tried ? issues.cost : undefined}
                value={draft.cost}
                onInput={(event) => setDraft({ ...draft, cost: event.currentTarget.value })}
              />
            </s-grid>
            <s-stack gap="small-200">
              <s-checkbox
                label={t("rewards.dialog.trackStock")}
                checked={draft.trackStock}
                onChange={(event) => {
                  setDraft({ ...draft, trackStock: event.currentTarget.checked })
                }}
              />
              {draft.trackStock && (
                <s-box maxInlineSize="220px" paddingInlineStart="large-100">
                  <s-number-field
                    label={t("rewards.dialog.inStock")}
                    details={t("rewards.dialog.inStockHelp")}
                    min={0}
                    max={maxGiftStock}
                    step={1}
                    value={draft.inStock}
                    id="gift-field-inStock"
                    error={tried ? issues.inStock : undefined}
                    onInput={(event) => setDraft({ ...draft, inStock: event.currentTarget.value })}
                  />
                </s-box>
              )}
            </s-stack>
            {!addsToOrders && <s-banner tone="info">{t("rewards.dialog.packNote")}</s-banner>}
          </>
        )}
      </s-stack>
      {editing && deletedProduct && (
        <s-button slot="secondary-actions" tone="critical" onClick={() => onRemove(editing)}>
          {t("rewards.dialog.remove")}
        </s-button>
      )}
      <s-button slot="secondary-actions" onClick={() => modal.current?.hideOverlay()}>
        {t("rewards.dialog.cancel")}
      </s-button>
      <s-button slot="primary-action" variant="primary" loading={saveAfterUpload} onClick={save}>
        {t(editing ? "rewards.dialog.done" : "rewards.dialog.add")}
      </s-button>
    </s-modal>
  )
}
