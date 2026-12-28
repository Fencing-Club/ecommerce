import { assertNoUserErrors, request, type AdminQuery } from "../../shared/adminApi"
import type { OrderAttribute } from "../../shared/rewards"

/** A later settings snapshot cannot prove what checkout offered. Equal timestamps are ambiguous. */
export function settingsAtOrder(settings: { updatedAt: string } | null, createdAt: string) {
  return Boolean(settings && Date.parse(settings.updatedAt) < Date.parse(createdAt))
}

export const claimedChoices = (attributes: readonly OrderAttribute[]) =>
  attributes.filter(
    ({ key, value }) => /^mk_rewards:[A-Za-z0-9_-]{1,80}$/.test(key) && value && /^[A-Za-z0-9_-]{1,80}$/.test(value)
  )

/** Preserve raw IDs on the order. An additive, fixed tag never embeds untrusted cart text. */
export async function flagGiftReview(query: AdminQuery, id: string) {
  const { tagsAdd } = await request<{ tagsAdd: { userErrors: { message: string }[] } }>(
    query,
    `#graphql
  mutation RewardsPackingReview($id: ID!, $tags: [String!]!) {
   tagsAdd(id:$id,tags:$tags) {userErrors { message }}
  }`,
    { id, tags: ["Rewards - review gift before packing"] }
  )
  assertNoUserErrors(tagsAdd.userErrors)
}
