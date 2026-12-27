import { type AdminQuery, assertNoUserErrors, request } from "../../shared/adminApi"
import { type OrderAttribute, chosenCustomGifts, orderCustomGifts, parseRewardsSettings } from "../../shared/rewards"
import { settingsAtOrder, claimedChoices, flagGiftReview } from "./rewardHistory"
// Adds the custom gifts a shopper chose to their order as free items, so packing slips and invoices list them with the
// rest of the order. The shopper's choice is a cart attribute, which no printout shows. See docs/rewards.md.

const orderGiftsQuery = `#graphql
  query OrderGifts($id: ID!, $after: String) {
    shop {
      currencyCode
      rewardsSettings: metafield(namespace: "$app", key: "rewards-settings") {
        updatedAt
        jsonValue
      }
    }
    order(id: $id) {
      createdAt
      cancelledAt
      presentmentCurrencyCode
      merchantEditable
      merchantEditableErrors
      customAttributes {
        key
        value
      }
      lineItems(first: 250, after: $after) {
        pageInfo {
          hasNextPage
          endCursor
        }
        nodes {
          title
          variant {
            id
          }
        }
      }
    }
  }
`

type OrderGifts = {
  shop: { currencyCode: string; rewardsSettings: { updatedAt: string; jsonValue: unknown } | null }
  order: {
    createdAt: string
    cancelledAt: string | null
    presentmentCurrencyCode: string
    /** False for an order Shopify won't edit, such as a cancelled or archived one. */
    merchantEditable: boolean
    /** Why Shopify won't edit the order. */
    merchantEditableErrors: string[]
    customAttributes: OrderAttribute[]
    lineItems: {
      pageInfo: { hasNextPage: boolean; endCursor: string | null }
      nodes: { title: string; variant: { id: string } | null }[]
    }
  } | null
}

const beginEditMutation = `#graphql
  mutation BeginGiftEdit($id: ID!) {
    orderEditBegin(id: $id) {
      calculatedOrder {
        id
      }
      userErrors {
        message
      }
    }
  }
`

type BeginEdit = {
  orderEditBegin: { calculatedOrder: { id: string } | null; userErrors: { message: string }[] }
}

const addGiftMutation = `#graphql
  mutation AddGift($id: ID!, $title: String!, $price: MoneyInput!) {
    orderEditAddCustomItem(
      id: $id
      title: $title
      quantity: 1
      price: $price
      taxable: false
      requiresShipping: true
    ) {
      userErrors {
        message
      }
    }
  }
`

type AddGift = { orderEditAddCustomItem: { userErrors: { message: string }[] } }

const commitEditMutation = `#graphql
  mutation CommitGiftEdit($id: ID!) {
    orderEditCommit(id: $id, notifyCustomer: false) {
      userErrors {
        message
      }
    }
  }
`

type CommitEdit = { orderEditCommit: { userErrors: { message: string }[] } }

/** The order, with the titles of every line that isn't a product variant: custom items, such as gifts already added. */
async function readOrder(query: AdminQuery, id: string) {
  const customTitles = new Set<string>()
  const seen = new Set<string>()
  let after: string | null = null
  for (;;) {
    const { shop, order }: OrderGifts = await request<OrderGifts>(query, orderGiftsQuery, { id, after })
    if (!order) {
      return null
    }
    for (const line of order.lineItems.nodes) {
      if (!line.variant) {
        customTitles.add(line.title)
      }
    }
    if (!order.lineItems.pageInfo.hasNextPage) {
      return { shop, order, customTitles }
    }
    after = order.lineItems.pageInfo.endCursor
    if (!after || seen.has(after)) {
      throw new Error("Incomplete order lines")
    }
    seen.add(after)
  }
}

/**
 * Adds each custom gift the order's shopper chose as a free, untaxed item that ships, in one order edit that doesn't
 * email the shopper. A gift the order already has as a custom item isn't added again, so an event the queue delivers
 * twice adds it once. An order Shopify won't edit, such as a cancelled one, never will, so it gets a warning and no
 * gifts rather than an error that would retry the event.
 */
export async function addCustomGiftsToOrder(query: AdminQuery, orderId: string, unavailable: ReadonlySet<string>) {
  const found = await readOrder(query, orderId)
  if (!found) {
    return
  }
  const { shop, order, customTitles } = found
  const { gifts } = parseRewardsSettings(shop.rewardsSettings?.jsonValue)
  const claims = claimedChoices(order.customAttributes)
  if (order.cancelledAt || !claims.length) {
    return
  }
  if (!settingsAtOrder(shop.rewardsSettings, order.createdAt)) {
    await flagGiftReview(query, orderId)
    return
  }
  const choices = chosenCustomGifts(gifts, shop.currencyCode, claims)
  if (!gifts.on || choices.length !== claims.length || choices.some((g) => !g.on)) {
    await flagGiftReview(query, orderId)
    return
  }
  if (choices.some((g) => unavailable.has(g.id))) {
    await flagGiftReview(query, orderId)
  }
  if (!gifts.addCustomGiftsToOrders) {
    return
  }
  const missing = orderCustomGifts(gifts, shop.currencyCode, order.customAttributes, unavailable).filter(
    (name) => ![...customTitles].some((title) => title.endsWith(name.slice(name.lastIndexOf(" [mk_rewards:"))))
  )
  if (missing.length === 0) {
    return
  }
  if (!order.merchantEditable) {
    await flagGiftReview(query, orderId)
    const reasons = order.merchantEditableErrors.join(" ")
    console.warn(`Added no custom gifts to ${orderId}, which Shopify won't let the app edit: ${reasons}`)
    return
  }
  const { orderEditBegin } = await request<BeginEdit>(query, beginEditMutation, { id: orderId })
  assertNoUserErrors(orderEditBegin.userErrors)
  const editId = orderEditBegin.calculatedOrder?.id
  if (!editId) {
    throw new Error(`Shopify started no edit of ${orderId}`)
  }
  const price = { amount: "0", currencyCode: order.presentmentCurrencyCode }
  for (const title of missing) {
    const { orderEditAddCustomItem } = await request<AddGift>(query, addGiftMutation, { id: editId, title, price })
    assertNoUserErrors(orderEditAddCustomItem.userErrors)
  }
  const { orderEditCommit } = await request<CommitEdit>(query, commitEditMutation, { id: editId })
  assertNoUserErrors(orderEditCommit.userErrors)
}
