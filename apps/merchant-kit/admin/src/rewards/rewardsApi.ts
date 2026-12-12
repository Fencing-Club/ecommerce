import { type AdminQuery, assertNoUserErrors, numericId, request } from "../../../shared/adminApi"
import type { GiftStock } from "../../../shared/rewards"
import type { ResultPeriod, RewardResults } from "../../../shared/rewardsResults"
import type { AdminApi } from "../adminApi"
import { callWorker, sendJson, workerJson } from "../workerApi"

/** What only the Rewards page reads: customer tags, other discounts, custom gift photos, results and gift stock. */

/** The period's results, from the app's Worker, which records each order that got a reward. */
export const loadResults = (api: Pick<AdminApi, "idToken">, days: ResultPeriod, signal?: AbortSignal) =>
  workerJson<RewardResults>(api, `/api/rewards/results?days=${days}`, { signal })

/** The custom gifts' stock, from the app's Worker, which takes one for each order and keeps the count. */
export async function loadGiftStock(api: Pick<AdminApi, "idToken">): Promise<GiftStock> {
  const { stock } = await workerJson<{ stock: Record<string, number> }>(api, "/api/rewards/stock")
  return new Map(Object.entries(stock))
}

/** Sets the counts staff changed, and stops tracking a gift with null. */
export async function saveGiftStock(api: Pick<AdminApi, "idToken">, changes: Record<string, number | null>) {
  if (Object.keys(changes).length > 0) {
    await callWorker(api, "/api/rewards/stock", sendJson("PUT", { stock: changes }))
  }
}

const customerTagsQuery = `#graphql
  query RewardsCustomerTags {
    shop {
      customerTags(first: 250) {
        nodes
      }
    }
  }
`

type CustomerTagsData = { shop: { customerTags: { nodes: string[] } } }

/** The store's customer tags, which the tags fields suggest and check typed tags against. */
export async function fetchCustomerTags(query: AdminQuery) {
  const { shop } = await request<CustomerTagsData>(query, customerTagsQuery)
  return shop.customerTags.nodes
}

const otherDiscountsQuery = `#graphql
  query RewardsOtherDiscounts($after: String) {
    discountNodes(first: 100, after: $after, query: "status:active") {
      pageInfo {
        hasNextPage
        endCursor
      }
      nodes {
        id
        rewards: metafield(namespace: "$app", key: "rewards-configuration") {
          id
        }
        discount {
          __typename
          ... on DiscountAutomaticApp {
            title
            combinesWith {
              productDiscounts
            }
          }
          ... on DiscountAutomaticBasic {
            title
            combinesWith {
              productDiscounts
            }
          }
          ... on DiscountAutomaticBxgy {
            title
            combinesWith {
              productDiscounts
            }
          }
          ... on DiscountAutomaticFreeShipping {
            title
            combinesWith {
              productDiscounts
            }
          }
          ... on DiscountCodeApp {
            title
            combinesWith {
              productDiscounts
            }
            codes(first: 1) {
              nodes {
                code
              }
            }
          }
          ... on DiscountCodeBasic {
            title
            combinesWith {
              productDiscounts
            }
            codes(first: 1) {
              nodes {
                code
              }
            }
          }
          ... on DiscountCodeBxgy {
            title
            combinesWith {
              productDiscounts
            }
            codes(first: 1) {
              nodes {
                code
              }
            }
          }
          ... on DiscountCodeFreeShipping {
            title
            combinesWith {
              productDiscounts
            }
            codes(first: 1) {
              nodes {
                code
              }
            }
          }
        }
      }
    }
  }
`

type OtherDiscountsData = {
  discountNodes: {
    pageInfo: { hasNextPage: boolean; endCursor: string | null }
    nodes: {
      id: string
      rewards: { id: string } | null
      discount: {
        __typename: string
        title?: string
        combinesWith?: { productDiscounts: boolean }
        codes?: { nodes: { code: string }[] }
      }
    }[]
  }
}

/** An active discount, named by its code when it has one, with a link to it in Discounts. */
export type OtherDiscount = { id: string; name: string; href: string }

export type OtherDiscounts = {
  /** Discounts that don't combine with product discounts, so shoppers who use them get no gift. */
  blockingGifts: OtherDiscount[]
  /** Free shipping discounts, which can give free shipping below the minimum. */
  freeShipping: OtherDiscount[]
}

/** Active discounts that work against Rewards. */
export async function fetchOtherDiscounts(query: AdminQuery): Promise<OtherDiscounts> {
  const found: OtherDiscounts = { blockingGifts: [], freeShipping: [] }
  let after: string | null = null
  do {
    const { discountNodes }: OtherDiscountsData = await request<OtherDiscountsData>(query, otherDiscountsQuery, {
      after
    })
    for (const { id, rewards, discount } of discountNodes.nodes) {
      if (rewards || discount.title === undefined) {
        continue
      }
      const other = {
        id,
        name: discount.codes?.nodes[0]?.code ?? discount.title,
        href: `shopify://admin/discounts/${numericId(id)}`
      }
      if (discount.combinesWith?.productDiscounts === false) {
        found.blockingGifts.push(other)
      }
      if (discount.__typename.endsWith("FreeShipping")) {
        found.freeShipping.push(other)
      }
    }
    after = discountNodes.pageInfo.hasNextPage ? discountNodes.pageInfo.endCursor : null
  } while (after)
  return found
}

/** The photo types and size a custom gift's photo can have. */
export const photoTypes = ["image/jpeg", "image/png", "image/webp"]
export const maxPhotoBytes = 20 * 1024 * 1024

export const isPhotoAllowed = (file: { type: string; size: number }) =>
  photoTypes.includes(file.type) && file.size < maxPhotoBytes

const stagedUploadMutation = `#graphql
  mutation RewardsStagedUpload($input: [StagedUploadInput!]!) {
    stagedUploadsCreate(input: $input) {
      stagedTargets {
        url
        resourceUrl
        parameters {
          name
          value
        }
      }
      userErrors {
        message
      }
    }
  }
`

type StagedUploadData = {
  stagedUploadsCreate: {
    stagedTargets: { url: string; resourceUrl: string; parameters: { name: string; value: string }[] }[]
    userErrors: { message: string }[]
  }
}

const fileCreateMutation = `#graphql
  mutation RewardsFileCreate($files: [FileCreateInput!]!) {
    fileCreate(files: $files) {
      files {
        id
      }
      userErrors {
        message
      }
    }
  }
`

type FileCreateData = { fileCreate: { files: { id: string }[]; userErrors: { message: string }[] } }

const fileQuery = `#graphql
  query RewardsFile($id: ID!) {
    node(id: $id) {
      ... on MediaImage {
        fileStatus
        image {
          url
        }
      }
    }
  }
`

type FileData = { node: { fileStatus?: string; image?: { url: string } | null } | null }

/** How often, and how many times, an upload checks the file is ready: a minute in all. */
const filePollMs = 1000
const filePollAttempts = 60

/** Uploads a custom gift's photo to the store's Files, and gives its ID and address once Shopify has processed it. */
export async function uploadPhoto(query: AdminQuery, file: File, upload = fetch) {
  const { stagedUploadsCreate } = await request<StagedUploadData>(query, stagedUploadMutation, {
    input: [
      { filename: file.name, mimeType: file.type, fileSize: String(file.size), resource: "IMAGE", httpMethod: "POST" }
    ]
  })
  assertNoUserErrors(stagedUploadsCreate.userErrors)
  const [target] = stagedUploadsCreate.stagedTargets
  const body = new FormData()
  for (const { name, value } of target.parameters) {
    body.append(name, value)
  }
  body.append("file", file)
  const response = await upload(target.url, { method: "POST", body })
  if (!response.ok) {
    throw new Error(`The upload answered ${response.status}`)
  }
  const { fileCreate } = await request<FileCreateData>(query, fileCreateMutation, {
    files: [{ originalSource: target.resourceUrl, contentType: "IMAGE", alt: file.name }]
  })
  assertNoUserErrors(fileCreate.userErrors)
  const id = fileCreate.files[0].id
  for (let attempt = 0; attempt < filePollAttempts; attempt++) {
    const { node } = await request<FileData>(query, fileQuery, { id })
    if (node?.fileStatus === "FAILED") {
      throw new Error("Shopify couldn't process the photo")
    }
    if (node?.fileStatus === "READY" && node.image) {
      return { id, url: node.image.url }
    }
    await new Promise((resolve) => setTimeout(resolve, filePollMs))
  }
  throw new Error("The photo took too long to process")
}
