/**
 * Which storefront pages a structured data check reads: the store's pages come from its sitemap, and each check takes
 * the home page and one page of each kind, then the pages checked longest ago, up to a daily limit, so a large store
 * has every page checked in turn. See docs/structured-data-issues.md.
 */
import { decodeHtml, type PageKind, pageKind, pageKinds } from "./pageMarkup"

/** The most pages one check reads. */
export const pagesPerCheck = 250

/** Sitemap files a store may have before the rest are left out, such as a catalog of 250,000 products. */
export const maxSitemaps = 50

/** A page a sitemap lists: its path on the storefront and, for products, its title and first image. */
export type ListedPage = { path: string; kind: PageKind; title: string | undefined; image: string | undefined }

/** What a sitemap file lists: other sitemap files, as in Shopify's sitemap index, or pages. */
export type Sitemap = { sitemaps: string[]; pages: ListedPage[] }

const tag = (xml: string, name: string) => xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, "i"))?.[1]

const unwrap = (value: string) => decodeHtml(value.replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, "$1")).trim()

/** The path of a URL on the store, or undefined for another site's. */
function storePath(location: string, origin: string) {
  try {
    const url = new URL(location, origin)
    return url.origin === new URL(origin).origin ? `${url.pathname}${url.search}` : undefined
  } catch {
    return undefined
  }
}

/** Reads a sitemap file, keeping only the store's own pages of the kinds the checks know. */
export function readSitemap(xml: string, origin: string): Sitemap {
  const sitemaps = [...xml.matchAll(/<sitemap\b[^>]*>([\s\S]*?)<\/sitemap>/gi)].flatMap(([, entry = ""]) => {
    const location = tag(entry, "loc")
    return location ? [unwrap(location)] : []
  })
  const pages = [...xml.matchAll(/<url\b[^>]*>([\s\S]*?)<\/url>/gi)].flatMap(([, entry = ""]) => {
    const location = tag(entry, "loc")
    const path = location ? storePath(unwrap(location), origin) : undefined
    const kind = path ? pageKind(path) : undefined
    if (!path || !kind) {
      return []
    }
    const image = tag(entry, "image:image")
    const title = image ? tag(image, "image:title") : undefined
    const imageLocation = image ? tag(image, "image:loc") : undefined
    return [
      {
        path,
        kind,
        title: title ? unwrap(title) || undefined : undefined,
        image: imageLocation ? unwrap(imageLocation) : undefined
      }
    ]
  })
  return { sitemaps, pages }
}

/** A page the checks know, and when it was last read. */
export type KnownPage = { id: number; kind: PageKind; lastCheckedAt: number | null }

/** The least recently read page of each kind, home first. */
export function templatePages<Page extends KnownPage>(pages: readonly Page[]): Page[] {
  return pageKinds.flatMap((kind) => {
    const oldest = pages
      .filter((page) => page.kind === kind)
      .reduce<Page | undefined>((found, page) => (!found || readBefore(page, found) ? page : found), undefined)
    return oldest ? [oldest] : []
  })
}

/** Whether a page was read before another, or never. */
const readBefore = (page: KnownPage, other: KnownPage) =>
  (page.lastCheckedAt ?? -1) < (other.lastCheckedAt ?? -1) ||
  ((page.lastCheckedAt ?? -1) === (other.lastCheckedAt ?? -1) && page.id < other.id)

/**
 * The pages a check reads: the home page and one of each kind, so a broken template shows every day, then the pages
 * read longest ago, never read first, up to the limit.
 */
export function choosePages<Page extends KnownPage>(pages: readonly Page[], limit = pagesPerCheck): Page[] {
  const chosen = templatePages(pages)
  const taken = new Set(chosen.map(({ id }) => id))
  const rest = pages.filter(({ id }) => !taken.has(id)).sort((page, other) => (readBefore(page, other) ? -1 : 1))
  return [...chosen, ...rest].slice(0, limit)
}

/** How many days it takes to read every page once. */
export const daysToReadAll = (pageCount: number, limit = pagesPerCheck) => Math.max(1, Math.ceil(pageCount / limit))

/**
 * The sitemap files to read from a sitemap index: the store's own, in its default language. A store selling in other
 * languages lists the same pages again under paths such as /fr, which checks leave out.
 */
export function ownSitemaps(sitemaps: readonly string[], origin: string) {
  return sitemaps.filter((location) => {
    const path = storePath(location, origin)
    return path !== undefined && !/^\/[a-z]{2}(-[a-z]{2,4})?\//i.test(path)
  })
}

/** The hour of the day, in the shop's time zone, the daily check starts. */
export const checkHour = 6

/** The hour and date at a time in a time zone. */
function localParts(time: number, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric"
  }).formatToParts(time)
  const part = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((each) => each.type === type)?.value ?? 0)
  return { year: part("year"), month: part("month"), day: part("day"), hour: part("hour"), minute: part("minute") }
}

/** Whether the daily check is due at a time: the hour it starts, in the shop's time zone. */
export const isCheckHour = (time: number, timeZone: string) => localParts(time, timeZone).hour === checkHour

/** How far a time zone's clock is ahead of UTC at a time. */
function offsetAt(time: number, timeZone: string) {
  const local = localParts(time, timeZone)
  return Date.UTC(local.year, local.month - 1, local.day, local.hour, local.minute) - Math.floor(time / 60000) * 60000
}

/** The time a local date and hour fall at in a time zone. The offset is read twice, for a day the clocks change. */
function zonedTime(year: number, month: number, day: number, hour: number, timeZone: string) {
  const asUtc = Date.UTC(year, month - 1, day, hour)
  const first = asUtc - offsetAt(asUtc, timeZone)
  return asUtc - offsetAt(first, timeZone)
}

/** When the next daily check starts: 6 AM in the shop's time zone, today if it's still to come, else tomorrow. */
export function nextCheckAt(now: number, timeZone: string) {
  const { year, month, day } = localParts(now, timeZone)
  const today = zonedTime(year, month, day, checkHour, timeZone)
  if (today > now) {
    return today
  }
  const tomorrow = localParts(today + 26 * 60 * 60 * 1000, timeZone)
  return zonedTime(tomorrow.year, tomorrow.month, tomorrow.day, checkHour, timeZone)
}
