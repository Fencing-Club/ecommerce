import { Parser } from "htmlparser2"
import { referenceAttributes, referenceId } from "../../../shared/blogLinks"
import type { DocBody, Evidence } from "../../../shared/blogWriter"
import { isRecord } from "../../../shared/valueGuards"
import { formatChoice } from "./formats"
import { ensure } from "./storage"

export function str(v: unknown, limit = 250, required = false) {
  ensure(typeof v === "string" && v.length <= limit && (!required || v.trim()))
  return v
}
export function web(value: unknown) {
  const href = str(value, 2048, true)
  ensure(URL.canParse(href))
  const url = new URL(href)
  ensure(["https:", "http:"].includes(url.protocol) && !url.username && !url.password)
  return url.href
}
export function plain(html: string) {
  let hide = 0
  let result = ""
  const skip = new Set(["script", "noscript", "style", "template", "svg"])
  new Parser({
    onopentag(name) {
      if (skip.has(name)) {
        hide++
      }
    },
    ontext(text) {
      if (!hide) {
        result += text
      }
    },
    onclosetag(name) {
      if (skip.has(name)) {
        hide--
      }
      if (!["em", "i", "strong", "b", "u", "a", "s", "code"].includes(name)) {
        result += " "
      }
    }
  }).end(html)
  return result.replace(/\s+/gu, " ").trim()
}
const tags = new Set(
  "p br h1 h2 h3 h4 h5 h6 strong b i em u s del strike code pre blockquote ul ol li a img hr table thead tbody tr td th colgroup col".split(
    " "
  )
)
export function escaped(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;")
}
/** Rebuild from permitted tags and attributes. Never send raw imports or arbitrary HTML to Shopify. */
export function clean(html: string, release = false) {
  const links: string[] = []
  const references = new Map<string, string>()
  let body = ""
  new Parser({
    onopentag(name, attrs) {
      ensure(tags.has(name), "markup")
      let attributes = ""
      function add(key: string, value: string) {
        attributes += " " + key + '="' + escaped(value) + '"'
      }
      if (name === "a") {
        const href = web(attrs.href)
        links.push(href)
        add("href", href)
        add("rel", "noopener noreferrer")
        const gid = referenceId(href, (key) => attrs[key])
        const attributes = referenceAttributes(href, gid)
        if (gid && attributes) {
          ensure(!references.has(gid) || references.get(gid) === href, "markup")
          references.set(gid, href)
          for (const [key, value] of Object.entries(attributes)) {
            add(key, value)
          }
        }
      }
      if (name === "img") {
        if (!release && /^data:image\/(?:png|gif|jpeg|webp);base64,[a-zA-Z0-9+/]+=*$/u.test(attrs.src)) {
          add("src", attrs.src)
        } else {
          ensure(attrs.src?.startsWith("https://") && (!release || attrs.alt?.trim()), "image")
          add("src", web(attrs.src))
        }
        add("alt", attrs.alt ?? "")
        if (attrs.title) {
          add("title", attrs.title)
        }
      }
      for (const key of ["colspan", "rowspan", "start", "width", "height"]) {
        if (/^\d{1,5}$/u.test(attrs[key])) {
          add(key, attrs[key])
        }
      }
      if (name === "code" && /^language-[\w-]+$/u.test(attrs.class)) {
        add("class", attrs.class)
      }
      body += "<" + name + attributes + ">"
    },
    ontext(text) {
      body += escaped(text)
    },
    onclosetag(name) {
      if (!["br", "hr", "img", "col"].includes(name)) {
        body += "</" + name + ">"
      }
    }
  }).end(html)
  return { body, links, references }
}
export function documentInput(value: unknown, pins: Evidence[]): DocBody {
  ensure(isRecord(value) && Array.isArray(value.references) && value.references.length <= 60)
  return {
    ...formatChoice(value),
    title: str(value.title, 250, true),
    body: clean(str(value.body, 5000000)).body,
    references: value.references.map((ref: unknown) => {
      ensure(isRecord(ref))
      const kind = ref.kind
      ensure(kind === "products" || kind === "articles" || kind === "pages" || kind === "url")
      const url = web(ref.url)
      const id = kind !== "url" && typeof ref.id === "string" && referenceAttributes(url, ref.id) ? ref.id : undefined
      return { id, title: str(ref.title, 512, true), url, kind }
    }),
    note: str(value.note, 2500),
    author: str(value.author, 150),
    blog: str(value.blog),
    tags: str(value.tags, 500),
    handle: str(value.handle),
    excerpt: str(value.excerpt, 1000),
    pins
  }
}
