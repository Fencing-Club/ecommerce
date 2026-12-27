import {
  type FixedIssue,
  type Issue,
  type IssuePage,
  localDate,
  type PublishRow,
  type SourceRow
} from "../../../../shared/issueReport"
import { markupRules, type RuleId } from "../../../../shared/markupRules"
import type { PageKind } from "../../../../shared/pageMarkup"
import { type GoogleFinding, googleTally } from "../../../../shared/searchConsole"
// How the Issues page words and links each issue: its title, how many pages it's on, where it comes from, and where
// staff go to fix it. The words themselves are in admin/locales under structuredData.issues. See
// docs/structured-data-issues-page.md.
import type { Translate } from "../../../../shared/translate"
import type { I18n } from "../../adminApi"

/** What an issue's words are made from: its rule, what its sources sent, and the kinds of page it's on. */
type IssueWords = {
  rule: RuleId
  sources: readonly SourceRow[]
  pages: readonly (Pick<IssuePage, "kind"> & Partial<Pick<IssuePage, "sources">>)[]
}

export const propertyRule = (rule: RuleId) =>
  rule === "matching-properties" || rule === "conflicting-properties" || rule === "duplicate-key"

/** Rows an issue shows before Show all. */
export const visibleRows = 10

/** An app's name from its handle in Shopify's app block markers, such as Judge Me Reviews for judge-me-reviews. */
export const appName = (handle: string) =>
  handle
    .split("-")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ")

/** Without a file match, storefront markup may come from the theme or an unmarked app. */
export function sourceName(t: Translate, source: Pick<SourceRow, "kind" | "app">) {
  if (source.kind === "app") {
    return t("sources.app", { app: appName(source.app ?? "") })
  }
  if (source.kind === "unknown") {
    return t("sources.unconfirmed")
  }
  return t(source.kind === "embed" ? "sources.embed" : "sources.theme")
}

/** A source as a short label beside its value. */
export function sourceLabel(t: Translate, source: Pick<SourceRow, "kind" | "app">) {
  if (source.kind === "app") {
    return appName(source.app ?? "")
  }
  if (source.kind === "unknown") {
    return t("sources.unknownLabel")
  }
  return t(source.kind === "embed" ? "sources.embedLabel" : "sources.themeLabel")
}

/** The sources of an issue, each once, in the order the finding gives them. */
export function distinctSources(sources: readonly SourceRow[]) {
  const seen = new Set<string>()
  return sources.filter(({ kind, app }) => {
    const key = `${kind}:${app ?? ""}`
    if (seen.has(key)) {
      return false
    }
    seen.add(key)
    return true
  })
}

/** Name specific theme files only when the check located them. */
export const themeName = (t: Translate, i18n: Pick<I18n, "formatList">, files: readonly string[]) =>
  files.length > 0 ? t("sources.themeFiles", { files: i18n.formatList(files) }) : t("sources.theme")

/**
 * "From your theme's sections/main-product.liquid and the Judge Me Reviews app", or undefined when the fix is in the
 * store's own data.
 */
export function sourceLine(
  t: Translate,
  i18n: Pick<I18n, "formatList">,
  issue: Pick<Issue, "rule" | "sources" | "files">
) {
  if (markupRules[issue.rule].fixIn === "data") {
    return undefined
  }
  const names = distinctSources(issue.sources).map((source) => {
    if (source.kind !== "theme") {
      return sourceName(t, source)
    }
    return (propertyRule(issue.rule) || issue.rule === "listing-image-gap") && !issue.files.length
      ? t("sources.unconfirmed")
      : themeName(t, i18n, issue.files)
  })
  return names.length > 0 ? t("sources.from", { sources: i18n.formatList(names) }) : undefined
}

/** The one kind of page an issue is on, or undefined when it's on several kinds. */
export function sharedKind(pages: readonly Pick<IssuePage, "kind">[]): PageKind | undefined {
  const [first] = pages
  return first && pages.every(({ kind }) => kind === first.kind) ? first.kind : undefined
}

/** "3 products", "1 blog post" or "Home page", for the pages an issue is on. */
export function pagesPhrase(t: Translate, pages: readonly Pick<IssuePage, "kind">[], of?: number) {
  const kind = sharedKind(pages)
  if (kind === "home") {
    return t("counts.home")
  }
  const noun = kind ?? "mixed"
  return of === undefined
    ? t(`counts.${noun}`, { count: pages.length })
    : t(`counts.${noun}Of`, { count: pages.length, total: of })
}

/** A date as the page says it: today, yesterday, tomorrow, or a short date in the shop's time zone. */
export function dayPhrase(t: Translate, i18n: Pick<I18n, "formatDate">, time: number, now: number, timeZone: string) {
  const date = (value: number) =>
    i18n.formatDate(new Date(value), { timeZone, year: "numeric", month: "numeric", day: "numeric" })
  if (date(time) === date(now)) {
    return t("when.todayShort")
  }
  if (date(time) === date(now - 24 * 60 * 60 * 1000)) {
    return t("when.yesterdayShort")
  }
  if (date(time) === date(now + 24 * 60 * 60 * 1000)) {
    return t("when.tomorrowShort")
  }
  return i18n.formatDate(new Date(time), { timeZone, month: "short", day: "numeric" })
}

/** "today at 6:00 AM", "yesterday at 6:00 AM", "tomorrow at 6:00 AM" or "on Dec 11 at 6:00 AM". */
export function whenPhrase(t: Translate, i18n: Pick<I18n, "formatDate">, time: number, now: number, timeZone: string) {
  const clock = i18n.formatDate(new Date(time), { timeZone, hour: "numeric", minute: "2-digit" })
  const day = dayPhrase(t, i18n, time, now, timeZone)
  if (day === t("when.todayShort")) {
    return t("when.today", { time: clock })
  }
  if (day === t("when.yesterdayShort")) {
    return t("when.yesterday", { time: clock })
  }
  if (day === t("when.tomorrowShort")) {
    return t("when.tomorrow", { time: clock })
  }
  return t("when.date", { date: day, time: clock })
}

/** "3 products, first found Dec 10", with "of 96" once the list is long enough to be cut short. */
export function issueMeta(
  t: Translate,
  i18n: Pick<I18n, "formatDate">,
  issue: Pick<Issue, "pages" | "firstFoundAt"> & Partial<Pick<Issue, "rule">>,
  checkedOfKind: number,
  now: number,
  timeZone: string
) {
  const of = issue.pages.length > visibleRows && checkedOfKind > issue.pages.length ? checkedOfKind : undefined
  return t("meta", {
    pages:
      (issue.rule &&
        propertyRule(issue.rule) &&
        issue.pages.length === 1 &&
        (issue.pages[0]?.title || issue.pages[0]?.path)) ||
      pagesPhrase(t, issue.pages, of),
    date: dayPhrase(t, i18n, issue.firstFoundAt, now, timeZone)
  })
}

/** The price an issue is about, in its currency, such as $0.00. */
export function priceText(
  i18n: Pick<I18n, "formatCurrency" | "formatNumber">,
  value: string | null,
  currency: string | null
) {
  const amount = Number(value)
  if (!Number.isFinite(amount)) {
    return value ?? ""
  }
  return currency ? i18n.formatCurrency(amount, { currency }) : i18n.formatNumber(amount, { minimumFractionDigits: 2 })
}

/** An issue's title. Some name the price or kind of page they're about. */
export function issueTitle(t: Translate, i18n: Pick<I18n, "formatCurrency" | "formatNumber">, issue: IssueWords) {
  if (issue.rule === "price-zero") {
    const [source] = issue.sources
    return t("rules.price-zero.title", { price: priceText(i18n, source?.value ?? "0", source?.currency ?? null) })
  }
  if (issue.rule === "unreadable-script") {
    return t(
      sharedKind(issue.pages) === "product" ? "rules.unreadable-script.title" : "rules.unreadable-script.titleOther"
    )
  }
  return t(`rules.${issue.rule}.title`)
}

/** What an issue means and what to do, naming its sources where the words need them. */
export function issueBody(
  t: Translate,
  i18n: Pick<I18n, "formatCurrency" | "formatNumber" | "formatList">,
  issue: IssueWords
) {
  if (propertyRule(issue.rule)) {
    const fields = new Set<string>()
    for (const page of issue.pages) {
      for (const source of page.sources ?? issue.sources) {
        if (source.value) {
          source.value.split(", ").forEach((field) => fields.add(field))
        }
      }
    }
    if (!fields.size && issue.rule === "duplicate-key") {
      return t("rules.duplicate-key.unknown")
    }
    return t(`rules.${issue.rule}.body`, { properties: i18n.formatList([...fields]) })
  }
  const sources = distinctSources(issue.sources)
  const theirs = sources.find(({ kind }) => kind !== "embed") ?? sources[0]
  const names = sources.map((source) => sourceName(t, source))
  const options = {
    sources: capitalize(i18n.formatList(names)),
    source: theirs ? sourceName(t, theirs) : t("sources.theme"),
    price: priceText(i18n, issue.sources[0]?.value ?? "0", issue.sources[0]?.currency ?? null)
  }
  if (issue.rule === "unreadable-script" && sharedKind(issue.pages) !== "product") {
    return t("rules.unreadable-script.bodyOther")
  }
  return t(`rules.${issue.rule}.body`, options)
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/** The numeric ID in a Shopify resource's ID, as the admin's links take it. */
const numericId = (id: string | null) => id?.match(/(\d+)$/)?.[1]

/** The resource IDs of an issue's pages, for links that act on all of them at once. */
export const resourceIds = (pages: readonly Pick<IssuePage, "resourceId">[]) =>
  pages.flatMap(({ resourceId }) => {
    const id = numericId(resourceId)
    return id ? [id] : []
  })

/** The admin page of one page's resource, such as a product or blog post, or undefined. */
export function resourceLink(page: Pick<IssuePage, "kind" | "resourceId">) {
  const id = numericId(page.resourceId)
  if (!id) {
    return undefined
  }
  if (page.kind === "product") {
    return `shopify://admin/products/${id}`
  }
  if (page.kind === "article") {
    return `shopify://admin/articles/${id}`
  }
  if (page.kind === "collection") {
    return `shopify://admin/collections/${id}`
  }
  if (page.kind === "page") {
    return `shopify://admin/pages/${id}`
  }
  return undefined
}

/** The theme's code editor at a file, `layout/theme.liquid` unless given, in the live theme when the check knows it. */
export const codeEditorLink = (themeId: string | null | undefined, file = "layout/theme.liquid") =>
  themeId ? `shopify://admin/themes/${themeId}?key=${file}` : "shopify://admin/themes"

/**
 * The bulk editor for the given products with one field open: a product's, such as `vendor`, or their variants', such
 * as `variants.barcode`. The variant editor's own address ignores the products it's given and opens every variant, so
 * variant fields open through the products too.
 */
export function bulkEditorLink(field: string, productIds: readonly string[]) {
  return `shopify://admin/bulk?resource_name=Product&edit=${field}&ids=${productIds.join(",")}`
}

/**
 * What fixes an issue: a link to the right place in the admin, the code dialog, or the code editor. Data fixes act on
 * all its products at once where the bulk editor can.
 */
export type IssueAction =
  | { kind: "link"; label: string; href: string; bulk?: string }
  | { kind: "code"; label: string }
  | { kind: "editor"; label: string; href: string }

export function issueAction(
  t: Translate,
  issue: Pick<Issue, "rule" | "pages">,
  themeId: string | null | undefined
): IssueAction {
  const ids = resourceIds(issue.pages)
  const one = issue.pages.length === 1 ? issue.pages[0] : undefined
  const single = one ? resourceLink(one) : undefined
  if (
    ["price-zero", "no-barcode", "no-brand"].includes(issue.rule) &&
    (ids.length !== issue.pages.length || ids.length > 250)
  ) {
    return { kind: "code", label: t("actions.viewCode") }
  }
  const counted = (key: string) => t(`actions.${key}`, { count: issue.pages.length })
  switch (issue.rule) {
    case "price-zero":
      return single
        ? { kind: "link", label: counted("editPrices"), href: single }
        : { kind: "link", label: counted("editPrices"), href: bulkEditorLink("variants.price", ids) }
    case "no-barcode": {
      const bulk = bulkEditorLink("variants.barcode", ids)
      return { kind: "link", label: counted("addBarcodes"), href: single ?? bulk, bulk }
    }
    case "no-brand":
      return { kind: "link", label: counted("editVendors"), href: single ?? bulkEditorLink("vendor", ids) }
    case "no-image":
      return { kind: "link", label: counted("addImages"), href: single ?? "shopify://admin/products" }
    case "article-no-image":
      return { kind: "link", label: counted("editPosts"), href: single ?? "shopify://admin/articles" }
    case "store-two-names":
    case "store-two-emails":
    case "store-two-phones":
      return { kind: "link", label: t("actions.editStoreDetails"), href: "shopify://admin/settings/general" }
    case "no-product-markup":
      return { kind: "editor", label: t("actions.openCodeEditor"), href: codeEditorLink(themeId) }
    default:
      return { kind: "code", label: t("actions.viewCode") }
  }
}

/** The fix for one page's row, such as Edit price, when there is one. */
export function rowAction(t: Translate, rule: RuleId, page: Pick<IssuePage, "kind" | "resourceId">) {
  const href = resourceLink(page)
  if (!href || markupRules[rule].fixIn !== "data") {
    return undefined
  }
  if (rule === "price-zero") {
    return { label: t("actions.editPrice"), href }
  }
  return { label: t(page.kind === "article" ? "actions.editPost" : "actions.editProduct"), href }
}

/** The rules whose fix in the admin has its own question beside Check pages. */
const recheckRules: ReadonlySet<RuleId> = new Set([
  "price-zero",
  "two-prices",
  "no-barcode",
  "no-brand",
  "no-image",
  "article-no-image"
])

/** The question beside Check pages under an opened issue, such as "Changed the prices?". */
export const recheckPrompt = (t: Translate, rule: RuleId) =>
  t(recheckRules.has(rule) ? `recheck.${rule}` : "recheck.default")

/** The noun for an issue's pages, such as "products", for menu items like "Ignore for these 3 products". */
export const pagesNoun = (t: Translate, pages: readonly Pick<IssuePage, "kind">[]) =>
  t(`nouns.${sharedKind(pages) ?? "mixed"}`, { count: pages.length })

/** The issue's "Since 2.5 was published at 5:42 AM" line, when a theme publish brought it. */
export function sinceLine(
  t: Translate,
  i18n: Pick<I18n, "formatDate">,
  issue: Pick<Issue, "since">,
  now: number,
  timeZone: string
) {
  return issue.since
    ? t("sources.since", {
        theme: issue.since.themeName,
        when: whenPhrase(t, i18n, issue.since.publishedAt, now, timeZone)
      })
    : undefined
}

/** What one page's row shows of its finding, such as `price: 0.00` or both prices. */
export function rowValue(
  t: Translate,
  i18n: Pick<I18n, "formatCurrency" | "formatNumber" | "formatList">,
  rule: RuleId,
  sources: readonly SourceRow[]
): { text: string; code: boolean } | undefined {
  if (rule === "price-zero") {
    const [source] = sources
    return source?.value ? { text: `price: ${source.value}`, code: true } : undefined
  }
  if (rule === "two-prices") {
    return {
      text: i18n.formatList(
        sources.map((source) => `${sourceLabel(t, source)} ${priceText(i18n, source.value, source.currency)}`),
        { type: "unit" }
      ),
      code: false
    }
  }
  if (rule === "store-two-names" || rule === "store-two-emails" || rule === "store-two-phones") {
    return {
      text: i18n.formatList(
        sources.map((source) => `${sourceLabel(t, source)} ${source.value ?? ""}`),
        { type: "unit" }
      ),
      code: false
    }
  }
  return undefined
}

/** "Found Nov 21 on 96 products. Fixed Nov 24 with Storefront 2.4.1.", or "Fixed on 3 products today." */
export function fixedLine(
  t: Translate,
  i18n: Pick<I18n, "formatDate">,
  issue: Pick<FixedIssue, "foundAt" | "fixedAt" | "pages" | "fixedWith">,
  now: number,
  timeZone: string
) {
  const pages = pagesPhrase(t, issue.pages)
  const fixed = dayPhrase(t, i18n, issue.fixedAt, now, timeZone)
  if (fixed === t("when.todayShort") && !issue.fixedWith) {
    return t("fixed.today", { pages })
  }
  const options = { pages, found: dayPhrase(t, i18n, issue.foundAt, now, timeZone), fixed }
  return issue.fixedWith
    ? t("fixed.lineWith", { ...options, theme: issue.fixedWith.themeName })
    : t("fixed.line", options)
}

/** A theme's name shortened against the one before it, such as 2.4.1 after Storefront 2.4. */
export function shortThemeName(name: string, previous: string | undefined) {
  if (!previous) {
    return name
  }
  const words = name.split(" ")
  const before = previous.split(" ")
  let shared = 0
  while (shared < words.length - 1 && words[shared] === before[shared]) {
    shared += 1
  }
  return words.slice(shared).join(" ")
}

/** The publish marks the chart shows, by the day each falls on. */
export function publishMarks(publishes: readonly PublishRow[], timeZone: string) {
  const sorted = [...publishes].sort((a, b) => a.publishedAt - b.publishedAt)
  return sorted.map((publish, index) => ({
    ...publish,
    date: localDate(publish.publishedAt, timeZone),
    label: shortThemeName(publish.themeName, sorted[index - 1]?.themeName)
  }))
}

/** "today", "yesterday" or "on Dec 9", for when Google last answered or stopped answering. */
export function onDayPhrase(t: Translate, i18n: Pick<I18n, "formatDate">, time: number, now: number, timeZone: string) {
  const day = dayPhrase(t, i18n, time, now, timeZone)
  return day === t("when.todayShort") || day === t("when.yesterdayShort") ? day : t("when.onDate", { date: day })
}

/**
 * The line under an issue saying what Google found on its pages, or null when Google can't say about any of them.
 * `found` is whether Google found the problem on at least one page.
 */
export function googleLine(
  t: Translate,
  pages: readonly IssuePage[],
  results: ReadonlyMap<number, GoogleFinding>
): { found: boolean; text: string } | null {
  const judged = pages.filter(({ findingId }) => results.has(findingId))
  const tally = googleTally(judged.map(({ findingId }) => results.get(findingId)))
  const total = judged.length
  if (total === 0) {
    return null
  }
  const home = sharedKind(judged) === "home"
  if (tally.found === total) {
    return {
      found: true,
      text: home ? t("google.line.foundHome") : t("google.line.foundAll", { pages: pagesPhrase(t, judged) })
    }
  }
  if (tally.found > 0) {
    const found = judged.filter(({ findingId }) => results.get(findingId) === "found")
    const rest = tally.notFound === 0 ? ` ${t("google.line.notCrawledRest", { count: tally.notCrawled })}` : ""
    return { found: true, text: `${t("google.line.foundSome", { pages: pagesPhrase(t, found, total) })}${rest}` }
  }
  if (tally.notCrawled === total) {
    return {
      found: false,
      text: home
        ? t("google.line.notCrawledHome")
        : t("google.line.notCrawled", { count: total, noun: pagesNoun(t, judged) })
    }
  }
  const missed = judged.filter(({ findingId }) => results.get(findingId) === "notFound")
  return {
    found: false,
    text: home
      ? t("google.line.notFoundHome")
      : t("google.line.notFound", { pages: pagesPhrase(t, missed, missed.length < total ? total : undefined) })
  }
}
