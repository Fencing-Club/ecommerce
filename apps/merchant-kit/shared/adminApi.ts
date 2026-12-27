/** The Admin API version the Worker and the embedded admin call: the one the app's webhooks use. */
export const adminApiVersion = "2026-10"

/** The Admin GraphQL client the admin gives every extension: `shopify.query`. */
export type AdminQuery = <Data>(
  query: string,
  options?: { variables?: Record<string, unknown> }
) => Promise<{ data?: Data; errors?: { message: string }[] }>

/** Runs an Admin API operation and gives its data, or throws with Shopify's messages. */
export async function request<Data>(query: AdminQuery, document: string, variables?: Record<string, unknown>) {
  const { data, errors } = await query<Data>(document, { variables })
  if (errors?.length || !data) {
    throw new Error(errors?.map(({ message }) => message).join(" ") || "No data")
  }
  return data
}

/** Throws with the messages of a mutation's user errors, when it has any. */
export function assertNoUserErrors(userErrors: readonly { message: string }[]) {
  if (userErrors.length > 0) {
    throw new Error(userErrors.map(({ message }) => message).join(" "))
  }
}

/** The number at the end of a global ID, which Liquid and admin URLs use. */
export const numericId = (gid: string) => gid.slice(gid.lastIndexOf("/") + 1)

/** A Bundle and save discount as the Admin API lists it. `config` is the raw JSON of its offer metafield. */
export type BundleDiscount = {
  /** The discount node, which admin URLs and discount mutations take. */
  id: string
  discountId: string
  title: string
  status: "ACTIVE" | "EXPIRED" | "SCHEDULED"
  startsAt: string
  endsAt: string | null
  createdAt: string
  updatedAt: string
  /** How many orders used the discount. Shopify updates it a little after each order. */
  usageCount: number
  functionId: string
  /** Whether the discount applies together with shipping discounts, such as free shipping. */
  combinesWithShipping: boolean
  /** Whether the discount applies together with order discounts, such as a code for 10% off the order. */
  combinesWithOrderDiscounts: boolean
  config: unknown
}

type AutomaticAppDiscount = { __typename: "DiscountAutomaticApp" } & Omit<
  BundleDiscount,
  "id" | "config" | "usageCount" | "functionId" | "combinesWithShipping" | "combinesWithOrderDiscounts"
> & {
    asyncUsageCount: number
    appDiscountType: { functionId: string }
    combinesWith: { shippingDiscounts: boolean; orderDiscounts: boolean }
  }

const isAutomaticAppDiscount = (discount: { __typename: string }): discount is AutomaticAppDiscount =>
  discount.__typename === "DiscountAutomaticApp"

type BundleDiscountsPage = {
  discountNodes: {
    pageInfo: { hasNextPage: boolean; endCursor: string | null }
    nodes: { id: string; configuration: { jsonValue: unknown } | null; discount: { __typename: string } }[]
  }
}

const bundleDiscountsQuery = `#graphql
  query BundleDiscounts($after: String) {
    discountNodes(first: 100, after: $after, query: "method:automatic AND type:app") {
      pageInfo {
        hasNextPage
        endCursor
      }
      nodes {
        id
        configuration: metafield(namespace: "$app", key: "function-configuration") {
          jsonValue
        }
        discount {
          __typename
          ... on DiscountAutomaticApp {
            discountId
            title
            status
            startsAt
            endsAt
            createdAt
            updatedAt
            asyncUsageCount
            appDiscountType {
              functionId
            }
            combinesWith {
              shippingDiscounts
              orderDiscounts
            }
          }
        }
      }
    }
  }
`

/**
 * Every automatic discount that carries a Bundle and save offer, whatever its status. Other apps' discounts have no
 * offer metafield, as the app's namespace is its own.
 */
export async function fetchBundleDiscounts(query: AdminQuery): Promise<BundleDiscount[]> {
  const discounts: BundleDiscount[] = []
  let after: string | null = null
  do {
    const { discountNodes }: BundleDiscountsPage = await request<BundleDiscountsPage>(query, bundleDiscountsQuery, {
      after
    })
    for (const { id, configuration, discount } of discountNodes.nodes) {
      if (!configuration || !isAutomaticAppDiscount(discount)) {
        continue
      }
      const { __typename, asyncUsageCount, appDiscountType, combinesWith, ...fields } = discount
      discounts.push({
        ...fields,
        id,
        usageCount: asyncUsageCount,
        functionId: appDiscountType.functionId,
        combinesWithShipping: combinesWith.shippingDiscounts,
        combinesWithOrderDiscounts: combinesWith.orderDiscounts,
        config: configuration.jsonValue
      })
    }
    after = discountNodes.pageInfo.hasNextPage ? discountNodes.pageInfo.endCursor : null
  } while (after)
  return discounts
}

/** How often, and how many times, `waitForDiscounts` reads the discounts: half a minute in all. */
const discountPollMs = 2000
const discountPollAttempts = 15

/**
 * Shopify lists a saved discount a few seconds after the save. This reads the discounts until `isDone` accepts them
 * and gives them; after half a minute it gives whatever Shopify lists.
 */
export async function waitForDiscounts(
  query: AdminQuery,
  isDone: (discounts: readonly BundleDiscount[]) => boolean
): Promise<BundleDiscount[]> {
  for (let attempt = 0; attempt < discountPollAttempts; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, discountPollMs))
    const listed = await fetchBundleDiscounts(query).catch(() => undefined)
    if (listed && isDone(listed)) {
      return listed
    }
  }
  return fetchBundleDiscounts(query)
}

const titlesQuery = `#graphql
  query OfferResourceTitles($ids: [ID!]!) {
    nodes(ids: $ids) {
      ... on Collection {
        id
        title
      }
      ... on Product {
        id
        title
      }
    }
  }
`

type TitlesData = { nodes: ({ id?: string; title?: string } | null)[] }

/** The titles of collections and products by ID. Deleted ones are missing. */
export async function fetchTitles(query: AdminQuery, ids: readonly string[]) {
  const titles = new Map<string, string>()
  const unique = [...new Set(ids)]
  for (let start = 0; start < unique.length; start += 250) {
    const { nodes } = await request<TitlesData>(query, titlesQuery, { ids: unique.slice(start, start + 250) })
    for (const node of nodes) {
      if (node?.id && node.title !== undefined) {
        titles.set(node.id, node.title)
      }
    }
  }
  return titles
}
