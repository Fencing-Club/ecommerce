// The Trust signals page's Admin API calls: the list and the store values its sentences use, saving the list, and
// what the live theme shows. See docs/trust-signals-page.md.
import { type AdminQuery, assertNoUserErrors, request } from "../../../shared/adminApi"
import { parseTrustSignals, type TrustSignal, toStoredTrustSignals } from "../../../shared/trustSignals"
import { type ThemeFile, type ThemeStatus, themeStatus } from "./themeStatus"

/** A language the store publishes, by the ISO code Liquid's `request.locale.iso_code` gives. */
export type ShopLocale = { locale: string; name: string; primary: boolean }

export type TrustSignalsData = {
  shopId: string
  /** The list, or undefined when a newer version of the app saved it, so this page mustn't overwrite it. */
  signals: TrustSignal[] | undefined
  /** The saved list's digest, which a save checks so it never overwrites someone else's change. Null before the first. */
  digest: string | null
  /** Rewards' storefront copy and Structured data's store facts, as saved, for the store values. */
  rewards: unknown
  facts: unknown
  /** The store details' email and phone, which Liquid's `shop.email` and `shop.phone` give. */
  shopEmail: string
  shopPhone: string
  /** The store's own country, which the preview starts with. */
  shopCountry: string
  currency: string
  /** The store's time zone, which schedule dates use. */
  timeZone: string
  /** The countries the store ships to, as ISO codes. */
  countries: string[]
  locales: ShopLocale[]
}

type Metafield = { jsonValue: unknown; compareDigest: string } | null

type Loaded = {
  shop: {
    id: string
    contactEmail: string | null
    shopAddress: { phone: string | null; countryCodeV2: string | null }
    currencyCode: string
    ianaTimezone: string
    shipsToCountries: string[]
    trustSignals: Metafield
    rewards: Metafield
    facts: Metafield
  }
  shopLocales: ShopLocale[]
}

const loadQuery = `#graphql
  query TrustSignals {
    shop {
      id
      contactEmail
      shopAddress { phone countryCodeV2 }
      currencyCode
      ianaTimezone
      shipsToCountries
      trustSignals: metafield(namespace: "$app", key: "trust_signals") { jsonValue compareDigest }
      rewards: metafield(namespace: "$app", key: "storefront-rewards") { jsonValue compareDigest }
      facts: metafield(namespace: "$app", key: "store_facts") { jsonValue compareDigest }
    }
    shopLocales(published: true) { locale name primary }
  }
`

export async function loadTrustSignals(query: AdminQuery): Promise<TrustSignalsData> {
  const { shop, shopLocales } = await request<Loaded>(query, loadQuery)
  return {
    shopId: shop.id,
    signals: parseTrustSignals(shop.trustSignals?.jsonValue),
    digest: shop.trustSignals?.compareDigest ?? null,
    rewards: shop.rewards?.jsonValue ?? null,
    facts: shop.facts?.jsonValue ?? null,
    shopEmail: shop.contactEmail ?? "",
    shopPhone: shop.shopAddress.phone ?? "",
    shopCountry: shop.shopAddress.countryCodeV2 ?? "",
    currency: shop.currencyCode,
    timeZone: shop.ianaTimezone,
    countries: shop.shipsToCountries.filter((code) => /^[A-Z]{2}$/.test(code)),
    locales: shopLocales
  }
}

/** Someone else saved the list after this page loaded it. */
export class StaleListError extends Error {}

type Saved = {
  metafieldsSet: {
    metafields: { compareDigest: string }[] | null
    userErrors: { message: string; code: string | null }[]
  }
}

const saveMutation = `#graphql
  mutation SaveTrustSignals($metafields: [MetafieldsSetInput!]!) {
    metafieldsSet(metafields: $metafields) {
      metafields { compareDigest }
      userErrors { message code }
    }
  }
`

/** Saves the whole list in one write, if no one else saved it since `digest`, and gives the new digest. */
export async function saveTrustSignals(
  query: AdminQuery,
  shopId: string,
  signals: readonly TrustSignal[],
  digest: string | null
): Promise<string> {
  const { metafieldsSet } = await request<Saved>(query, saveMutation, {
    metafields: [
      {
        ownerId: shopId,
        namespace: "$app",
        key: "trust_signals",
        type: "json",
        value: JSON.stringify(toStoredTrustSignals(signals)),
        compareDigest: digest
      }
    ]
  })
  if (metafieldsSet.userErrors.some(({ code }) => code === "STALE_OBJECT")) {
    throw new StaleListError()
  }
  assertNoUserErrors(metafieldsSet.userErrors)
  const saved = metafieldsSet.metafields?.[0]?.compareDigest
  if (!saved) {
    throw new Error("Shopify didn't return the saved list")
  }
  return saved
}

type ThemeFiles = {
  themes: {
    nodes: {
      name: string
      files: {
        nodes: { filename: string; body: { content?: string } }[]
        pageInfo: { hasNextPage: boolean; endCursor: string | null }
      }
    }[]
  }
}

const themeQuery = `#graphql
  query ThemeFiles($filenames: [String!]!, $after: String) {
    themes(first: 1, roles: [MAIN]) {
      nodes {
        name
        files(filenames: $filenames, first: 50, after: $after) {
          nodes {
            filename
            body { ... on OnlineStoreThemeFileBodyText { content } }
          }
          pageInfo { hasNextPage endCursor }
        }
      }
    }
  }
`

/** The live theme's name and every file matching the patterns, read a page at a time. */
async function themeFiles(query: AdminQuery, filenames: string[]): Promise<{ name: string; files: ThemeFile[] }> {
  const files: ThemeFile[] = []
  let name = ""
  let after: string | null = null
  do {
    const result: ThemeFiles = await request<ThemeFiles>(query, themeQuery, { filenames, after })
    const theme: ThemeFiles["themes"]["nodes"][number] | undefined = result.themes.nodes[0]
    if (!theme) {
      break
    }
    name = theme.name
    files.push(...theme.files.nodes.map(({ filename, body }) => ({ filename, content: body.content ?? "" })))
    after = theme.files.pageInfo.hasNextPage ? theme.files.pageInfo.endCursor : null
  } while (after)
  return { name, files }
}

/**
 * What the live theme shows: whether its own code reads the list, whether it can hold app blocks at all, and which
 * places have the app's blocks.
 */
export async function loadThemeStatus(query: AdminQuery): Promise<ThemeStatus> {
  const [templates, code] = await Promise.all([
    themeFiles(query, ["templates/*", "sections/*.json"]),
    themeFiles(query, ["snippets/*.liquid", "sections/*.liquid", "blocks/*.liquid"])
  ])
  return themeStatus(templates.name, [...templates.files, ...code.files])
}
