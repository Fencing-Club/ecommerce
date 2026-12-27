import { DomUtils, parseDocument } from "htmlparser2"
import { isStringList } from "../../../shared/valueGuards"
import { CrawlFailure, normalizeLink } from "./publication"

type Node = ReturnType<typeof parseDocument>["children"][number]
type Element = Extract<Node, { attribs: Record<string, string> }>
const noise =
  /\b(?:nav(?:igation)?|banner|comments?|related(?:-posts)?|social|sharing|share-buttons|breadcrumbs?|sidebar|newsletter|signup|subscribe|cookies?|consent|promo|advert(?:isements?|ising)?|ads?|sponsored-links|recommended|pagination|author-bio|post-footer|read-next|paywall|site-header|masthead|menu|sharedaddy|recent-post-list-item|recent-posts|post-navigation|social-share|entry-meta|post-meta|site-info|outbrain|taboola)\b/iu
const skip = new Set(
  "script style noscript nav footer aside template svg iframe dialog canvas button form input select head video audio".split(
    " "
  )
)
const block = new Set(
  "p li h1 h2 h3 h4 h5 h6 blockquote pre div tr figcaption section br hr article main dl dt dd".split(" ")
)
function words(node: Node) {
  return DomUtils.textContent(node).replace(/\s+/gu, " ").trim()
}
function hidden(n: Element) {
  const { attribs: a } = n
  return (
    skip.has(n.name) ||
    "hidden" in a ||
    a["aria-hidden"] === "true" ||
    /(?:display\s*:\s*none|visibility\s*:\s*hidden)/iu.test(a.style ?? "") ||
    (n.name !== "body" &&
      n.name !== "html" &&
      noise.test([a.class, a.id, a.role, a["data-testid"], a["data-hook"]].join(" ").replaceAll("_", "-")))
  )
}
function blocks(root: Node, preview = false) {
  const lines: string[] = []
  let linkLength = 0,
    links = 0
  let current = ""
  const flush = () => {
    const text = current.replace(/\s+/gu, " ").trim()
    if (text) {
      lines.push(text)
    }
    current = ""
  }
  function walk(n: Node, depth: number) {
    if (depth > 120) {
      throw new CrawlFailure("size")
    }
    if (n.type === "text") {
      current += n.data
      return
    }
    if (
      n.type !== "tag" ||
      (!preview && hidden(n)) ||
      (preview && ["template", "noscript", "script", "style", "svg", "iframe", "head", "input"].includes(n.name))
    ) {
      return
    }
    if (n.name === "a") {
      links++
      linkLength += words(n).length
    }
    if (block.has(n.name) || (preview && ["a", "header", "footer", "nav", "button"].includes(n.name))) {
      flush()
    }
    if (n.name === "header" && !preview) {
      const heading = DomUtils.findOne((el) => el.name === "h1", n.children)
      if (heading) {
        walk(heading, depth + 1)
      }
    } else {
      for (const child of n.children) {
        walk(child, depth + 1)
      }
    }
    if (block.has(n.name)) {
      flush()
    }
  }
  walk(root, 0)
  flush()
  return { lines, links, linkLength }
}
export type Extraction = {
  title: string
  blocks: string[]
  status: "clean" | "uncertain" | "listing"
  reason: string
  sample: string
}
export function extractArticle(html: string, url: URL, requireCanonical = false): Extraction {
  const doc = parseDocument(html)
  const find = (tag: string) => DomUtils.findAll((n) => n.name === tag, doc.children)
  const meta = find("meta")
  if (
    meta.some(
      (n) =>
        /^(?:robots|merchantkitbot)$/iu.test(n.attribs.name ?? "") &&
        /\b(?:noindex|none|noai)\b/iu.test(n.attribs.content ?? "")
    )
  ) {
    throw new CrawlFailure("restricted")
  }
  const canonical = find("link").find((n) => n.attribs.rel?.toLowerCase() === "canonical")?.attribs.href
  // Literal Unicode and percent-encoded UTF-8 can identify the same page. Only
  // hex digits in escapes are case-insensitive, not the rest of the path.
  const identity = (href: string) =>
    normalizeLink(url, href)
      ?.replace(/\/$/u, "")
      .replace(/%[\da-f]{2}/giu, (escape) => escape.toUpperCase())
  if (
    (requireCanonical && !canonical) ||
    (canonical && (!identity(canonical) || identity(canonical) !== identity(url.href)))
  ) {
    throw new CrawlFailure("canonical")
  }
  const body = find("body")[0] ?? find("html")[0] ?? parseDocument("<body>" + html + "</body>").children[0]
  const articles = find("article").filter((n) => !hidden(n))
  const semantic =
    DomUtils.findOne(
      (n) =>
        n.attribs.itemprop === "articleBody" ||
        n.attribs["data-hook"] === "post" ||
        /(?:^|\s)(?:article-body|entry-content|(?:[\w-]+-)?post-content|blog-content-box|postbody|contenu-article)(?:$|\s)/iu.test(
          n.attribs.class?.replaceAll("_", "-") ?? ""
        ),
      doc.children
    ) ??
    DomUtils.findOne(
      (n) =>
        /(?:^|\s)(?:entry-content|post-content|article-body|article-content|et_pb_post_content|post-body|rich-text-block|body\s+markup)(?:$|\s)/iu.test(
          n.attribs.class ?? ""
        ),
      doc.children
    )
  const root = semantic ?? (articles.length === 1 ? articles[0] : undefined) ?? find("main")[0] ?? body
  if (!root) {
    throw new CrawlFailure("empty")
  }
  const { lines, links, linkLength } = blocks(root)
  const heading =
    [...find("h1"), ...find("h2"), ...find("h3")].find((n) =>
      /entry-title|post-title|headline/iu.test([n.attribs.class, n.attribs.itemprop, n.attribs["data-hook"]].join(" "))
    ) ??
    find("h1").find(
      (n) =>
        !!words(n) &&
        !/^429 too many requests$/iu.test(words(n)) &&
        !/site-title|blog-title/iu.test(n.attribs.class ?? "")
    ) ??
    find("title")[0]
  const title = (
    heading ? words(heading) : (meta.find((n) => n.attribs.property === "og:title")?.attribs.content ?? lines[0] ?? "")
  ).slice(0, 250)
  const sample = body ? blocks(body, true).lines.join("\n").slice(0, 3500) : ""
  const text = lines.join("\n")
  const declared = meta.some((m) => m.attribs.property === "og:type" && m.attribs.content === "article")
  const multiple =
    !declared &&
    articles.length >= 2 &&
    (!semantic ||
      articles.filter((a) =>
        DomUtils.findOne((n) => n.attribs.class === semantic.attribs.class && n.name === semantic.name, a.children)
      ).length > 1) &&
    !articles.some((a) => DomUtils.findOne((n) => n.name === "article", a.children))
  const listing =
    multiple ||
    (!declared && links > 5 && linkLength > text.length * 0.66) ||
    lines.filter((l) => /^(?:read more|continue reading|learn more)\b/iu.test(l)).length >= 3
  if (listing) {
    return { title, blocks: lines, status: "listing", reason: "listing", sample }
  }
  const hasMarkup = !!semantic || articles.length === 1 || (declared && !!find("main").length)
  const review =
    (!semantic && articles.length > 1) ||
    !hasMarkup ||
    !title ||
    text.length < 220 ||
    lines.length < 2 ||
    linkLength > text.length * 0.32 ||
    suspect(text)
  return { title, blocks: lines, status: review ? "uncertain" : "clean", reason: review ? "uncertain" : "", sample }
}
function suspect(text: string) {
  return /(?:^book a trial class|^want to start competing|share on facebook|want to read more\?|keep reading this exclusive|all rights reserved|leave a (?:reply|comment)|cookie (?:policy|settings)|subscribe to (?:our|the) newsletter|accept all cookies|sign in to continue|subscribe to (?:continue|read)|^advertisement$|^related posts$)/imu.test(
    text
  )
}
export function selectedBlocks(lines: string[], output: Record<string, unknown>) {
  if (output.status === "listing" || output.status === "unavailable") {
    throw new CrawlFailure(output.status)
  }
  if (output.status !== "article" || !isStringList(output.ranges) || !output.ranges.length) {
    throw new CrawlFailure("uncertain")
  }
  const selected: string[] = []
  let last = -1
  for (const value of output.ranges) {
    const m = /^(\d+)-(\d+)$/u.exec(value)
    if (!m || Number(m[1]) <= last || Number(m[1]) > Number(m[2]) || Number(m[2]) >= lines.length) {
      throw new CrawlFailure("uncertain")
    }
    last = Number(m[2])
    selected.push(...lines.slice(Number(m[1]), last + 1))
  }
  const text = selected.join("\n\n")
  if (text.length < 100 || suspect(text)) {
    throw new CrawlFailure("uncertain")
  }
  return text
}
