import { and, eq } from "drizzle-orm"
import { adminApiVersion } from "../../shared/adminApi"
import { readableColors, type ColorPair, type StoreBrand } from "../../shared/emailColors"
import { type EmailIdentity, publicMailbox } from "../../shared/sender"
import { isRecord } from "../../shared/valueGuards"
import { database } from "./db"
import { emailIdentities } from "./db/schema"
import { shopDomain, type Env } from "./shopify"

// These literals go into editable Liquid source, so keep template delimiters out as well as HTML.
function destination(path?: string) {
  return path && /^\/[a-z\d][a-z\d/_-]*$/i.test(path) ? path : undefined
}

function validIdentity(entry?: EmailIdentity): EmailIdentity {
  if (!entry) {
    return {}
  }
  const { foreground, background, address, logo } = entry
  const result: EmailIdentity = {
    style: entry.style === "monochrome" ? "monochrome" : undefined,
    contact: destination(entry.contact),
    replyTo: publicMailbox(entry.replyTo),
    showAddress: (entry.showAddress === true && !!address) || undefined,
    privacy: destination(entry.privacy)
  }
  if (logo && /^https:\/\/[a-z\d.-]+\/[a-z\d_./?%=&-]+$/i.test(logo) && URL.canParse(logo)) {
    result.logo = logo
  }
  if (address && address.length < 300 && !/[{}<>\r\n]/.test(address)) {
    result.address = address
  }
  if (background && foreground && readableColors({ background, foreground })) {
    result.background = background
    result.foreground = foreground
  }
  return result
}

async function savedIdentity(env: Env, shop: string) {
  const saved = await database(env).select().from(emailIdentities).where(eq(emailIdentities.shop, shop)).get()
  return { profile: validIdentity(saved?.profile), revision: saved?.revision ?? null }
}

export async function replyAddress(env: Env, shop: string, contact?: string | null) {
  const { profile } = await savedIdentity(env, shop)
  return profile.replyTo ?? publicMailbox(contact)
}

// Only public brand assets are requested. No order information or Admin token goes to the storefront.
async function storeIdentity(
  shop: string
): Promise<{ assets: EmailIdentity; unavailable?: boolean; rejectedColors?: boolean; palette?: ColorPair[] }> {
  if (!shopDomain.test(shop)) {
    return { assets: {}, unavailable: true }
  }
  try {
    const reply = await fetch("https://" + shop + "/api/" + adminApiVersion + "/graphql.json", {
      method: "POST",
      redirect: "error",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        query:
          "query StoreIdentity {shop{brand{logo{image{url}} colors{primary{background foreground} secondary{background foreground}}}}}"
      }),
      signal: AbortSignal.timeout(2500)
    })
    if (!reply.ok) {
      return { assets: {}, unavailable: true }
    }
    const payload: {
      errors?: unknown[]
      data?: {
        shop?: {
          brand?: {
            logo?: { image?: { url?: string } }
            colors?: { primary?: ColorPair[]; secondary?: ColorPair[] }
          }
        }
      }
    } = await reply.json()
    if (payload.errors?.length || !payload.data?.shop) {
      return { assets: {}, unavailable: true }
    }
    const brand = payload.data.shop.brand
    const primary = brand?.colors?.primary?.[0]
    const palette = [...(brand?.colors?.primary ?? []), ...(brand?.colors?.secondary ?? [])].filter(readableColors)
    const assets = validIdentity({
      logo: brand?.logo?.image?.url,
      background: primary?.background,
      foreground: primary?.foreground
    })
    return { assets, palette, rejectedColors: !!primary && !assets.background }
  } catch {
    return { assets: {}, unavailable: true }
  }
}

export const brandKey = (shop: string) => "email-brand:" + shop

function validPair(value: unknown): value is ColorPair {
  return (
    isRecord(value) &&
    typeof value.background === "string" &&
    typeof value.foreground === "string" &&
    readableColors({ background: value.background, foreground: value.foreground })
  )
}

/** Only the signed shop's public assets go in the cache. Owner overrides stay in D1. */
export async function syncStoreBrand(env: Env, shop: string, refresh = false): Promise<StoreBrand> {
  const key = brandKey(shop)
  if (!refresh) {
    const cached = await env.TOKENS.get(key, "json").catch(() => null)
    if (
      isRecord(cached) &&
      cached.shop === shop &&
      typeof cached.checkedAt === "number" &&
      Array.isArray(cached.palette)
    ) {
      return {
        checkedAt: cached.checkedAt,
        unavailable: cached.unavailable === true,
        rejectedColors: cached.rejectedColors === true,
        logo: typeof cached.logo === "string" ? validIdentity({ logo: cached.logo }).logo : undefined,
        primary: validPair(cached.primary) ? cached.primary : undefined,
        palette: cached.palette.filter(validPair)
      }
    }
  }
  const { assets, palette, rejectedColors, unavailable } = await storeIdentity(shop)
  const { logo, background, foreground } = assets
  const store: StoreBrand = {
    checkedAt: Date.now(),
    unavailable: !!unavailable,
    rejectedColors: !!rejectedColors,
    logo,
    primary: background && foreground ? { background, foreground } : undefined,
    palette: palette ?? []
  }
  // A cache write failure must not prevent delivery. The next request will check again.
  await env.TOKENS.put(key, JSON.stringify({ ...store, shop }), { expirationTtl: unavailable ? 900 : 86400 }).catch(
    () => console.warn("Could not cache email branding")
  )
  return store
}

export async function getBranding(env: Env, shop: string, refresh = false) {
  const [saved, store] = await Promise.all([savedIdentity(env, shop), syncStoreBrand(env, shop, refresh)])
  return { ...saved, store }
}

export async function emailIdentity(env: Env, shop: string) {
  const { profile } = await savedIdentity(env, shop)
  const lookup = !profile.logo || !profile.background ? await syncStoreBrand(env, shop) : undefined
  let logo = lookup?.unavailable ? "Store name only. Brand unavailable." : "Store name only. No usable logo."
  if (lookup?.logo) {
    logo = "Store logo"
  }
  if (profile.logo) {
    logo = "Saved logo"
  }
  let colors = lookup?.unavailable ? "Neutral colors. Brand unavailable." : "Neutral colors. No color pair."
  if (lookup?.rejectedColors) {
    colors = "Neutral colors. Check color format and contrast."
  }
  if (lookup?.primary?.background) {
    colors = "Store colors"
  }
  if (profile.background) {
    colors = "Saved colors"
  }
  const brandStatus = { logo, colors, palette: lookup?.palette ?? [] }
  profile.logo ??= lookup?.logo
  profile.background ??= lookup?.primary?.background
  profile.foreground ??= lookup?.primary?.foreground
  return {
    brandStatus,
    ...profile,
    address: profile.showAddress && profile.style === "monochrome" ? profile.address : undefined,
    logo: profile.logo?.replaceAll("&", "&amp;")
  }
}

export async function updateIdentity(env: Env, shop: string, input: Record<string, unknown>) {
  const profile: EmailIdentity = {}
  const invalid = () => Response.json({ error: "invalid-brand" }, { status: 400 })
  for (const key of ["contact", "privacy", "address", "background", "foreground", "logo", "replyTo"] as const) {
    const raw = input[key]
    if (raw !== undefined && typeof raw !== "string") {
      return invalid()
    }
    if (raw?.trim()) {
      profile[key] = raw.trim()
    }
  }
  if (input.style === "monochrome") {
    profile.style = input.style
  }
  if (input.showAddress === true && profile.address && profile.style === "monochrome") {
    profile.showAddress = true
  }
  const safe = validIdentity(profile)
  if (Object.entries(profile).some(([field, value]) => Reflect.get(safe, field) !== value)) {
    return invalid()
  }
  const db = database(env),
    revision = crypto.randomUUID()
  const rows =
    input.revision === null
      ? await db.insert(emailIdentities).values({ shop, profile, revision }).onConflictDoNothing().returning()
      : await db
          .update(emailIdentities)
          .set({ profile, revision })
          .where(and(eq(emailIdentities.shop, shop), eq(emailIdentities.revision, String(input.revision))))
          .returning()
  if (!rows.length) {
    return Response.json({ error: "changed" }, { status: 409 })
  }
  return Response.json({ profile, revision, store: await syncStoreBrand(env, shop) })
}
