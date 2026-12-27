import { isNode, liveTheme, pageResource, pageScripts, readMarkup } from "../../shared/pageMarkup"
import type { Env } from "./shopify"
import { pageBytes, readDocument } from "./structuredDataResponse"

// Browser Run executes this fixed Playwright function in a new, anonymous session. No request
// headers, cookies or staff credentials are copied. Keep the URL a serialized string literal.
export function browserScript(url: URL) {
  return `async ({page,browser})=>{
    const target=${JSON.stringify(url.href)}
    try {
      let failed=false
      const pending=new Set()
      const material=request=>{
        if(!["script","xhr","fetch"].includes(request.resourceType()))return false
        const url=new URL(request.url())
        return !(request.method()==="POST"&&url.origin===new URL(target).origin&&url.pathname==="/.well-known/shopify/monorail/unstable/produce_batch")
      }
      page.on("request",r=>{if(material(r))pending.add(r)})
      page.on("requestfinished",r=>pending.delete(r))
      page.on("requestfailed",r=>{if(material(r))failed=true})
      page.on("response",r=>{if(material(r.request())&&r.status()>=400)failed=true})
      page.on("pageerror",()=>{failed=true})
      await page.route("**/*", route=>{
        const request=route.request()
        if(request.method()!=="GET" || (request.isNavigationRequest()&&(request.url()!==target||request.redirectedFrom()||request.frame()!==page.mainFrame())))return route.abort()
        return route.fallback()
      })
      const response=await page.goto(target,{waitUntil:"load",timeout:9000})
      if(!response||response.request().redirectedFrom()||response.status()!==200||response.url()!==target||page.url()!==target)return null
      if(Number(response.headers()["content-length"])>${pageBytes}||response.headers()["content-range"])return null
      const bytes=await response.body()
      if(bytes.byteLength>${pageBytes}||(!response.headers()["content-encoding"]&&response.headers()["content-length"]!==undefined&&Number(response.headers()["content-length"])!==bytes.byteLength))return null
      const raw=new TextDecoder("utf-8",{fatal:true}).decode(bytes)
      if(!raw.trim()||raw.length>${pageBytes})return null
      const snapshot=html=>page.evaluate(source=>{
        const doc=source?new DOMParser().parseFromString(source,"text/html"):document
        const scripts=[]
        let remaining=512000
        for(const s of doc.scripts){
          if(s.type.split(";")[0].trim().toLowerCase()!=="application/ld+json")continue
          if(scripts.length>=80)return null
          const text=s.textContent
          remaining-=text.length
          if(remaining<0||text.toLowerCase().includes("</script"))return null
          scripts.push(s)
        }
        const tags=Array.from(doc.querySelectorAll('base[href],link[rel="canonical"],meta[name="store-schema-facts"]'))
        if(tags.length>3)return null
        let markup=""
        // Exclude vendor data attributes and unrelated IDs from the browser response.
        const fields={link:["rel","href"],base:["href"],meta:["name","content","data-template","data-country","data-locale"]}
        for(const el of [...tags,...scripts]){
          const copy=doc.createElement(el.localName)
          if(el.localName==="script"){
            copy.type="application/ld+json"
            copy.textContent=el.textContent
            const marker=el.getAttribute("data-store-schema")
            if((el.id==="store-schema-supplement"&&marker==="coverage-v1")||
               (el.id==="store-schema-publisher"&&marker==="store-facts-v1")){
              copy.id=el.id
              copy.setAttribute("data-store-schema",marker)
            }
            if(el.getAttribute("data-store-schema-references")==="v1"){
              copy.setAttribute("data-store-schema-references","v1")
              if(el.id==="store-schema-offer-links")copy.id=el.id
            }
          }else{
            for(const key of fields[el.localName])if(el.hasAttribute(key))copy.setAttribute(key,el.getAttribute(key))
          }
          const tag=copy.outerHTML
          if(tag.length+markup.length+1>530000)return null
          markup+=tag+"\\n"
        }
        if(markup.length>530000||doc.querySelector('[itemscope],[itemtype],[itemprop],[typeof],[vocab],[property^="schema:"]'))return null
        const meta=window.ShopifyAnalytics?.meta
        const type=meta?.page?.resourceType
        const id=meta?.page?.resourceId
        if(window.Shopify?.theme?.role!=="main")return null
        for(const form of doc.forms){
          const action=form.getAttribute("action")
          if(action&&/(?:^|\\/)password\\/?$/i.test(new URL(action,location.href).pathname))return null
        }
        if((type||id)&&(!type||!id))return null
        if(meta?.product?.id&&String(meta.product.id)!==String(id))return null
        return {markup,theme:String(window.Shopify.theme.id||""),shop:window.Shopify.shop,
          resource:type?[String(type),String(id)]:null}
      },html)
      const before=await snapshot(raw)
      await page.waitForLoadState("networkidle",{timeout:3000})
      const first=await snapshot(null)
      await page.waitForTimeout(750)
      const last=await snapshot(null)
      if(failed||pending.size||!before||!first||!last||page.url()!==target||JSON.stringify(first)!==JSON.stringify(last))return null
      if(before.shop!==last.shop||before.theme!==last.theme||JSON.stringify(before.resource)!==JSON.stringify(last.resource))return null
      // Compare the original response with the runtime without copying theme metadata.
      const shop=raw.match(/Shopify\\.shop\\s*=\\s*"([a-z0-9-]+\\.myshopify\\.com)"/)?.[1]
      const match=raw.match(/Shopify\\.theme\\s*=\\s*(\\{[^;\\n]*\\})\\s*;/)?.[1]
      if(!shop||shop!==last.shop||!match||match.length>4096)return null
      const theme=JSON.parse(match)
      if(theme?.role!=="main"||!/^\\d+$/.test(last.theme)||String(theme.id)!==last.theme)return null
      const resource=raw.match(/"resourceType"\\s*:\\s*"(\\w+)"\\s*,\\s*"resourceId"\\s*:\\s*(\\d+)/)
      if(JSON.stringify(resource?resource.slice(1):null)!==JSON.stringify(last.resource))return null
      return {source:before.markup,inline:false,url:target,status:response.status(),...last}
    }finally{await browser.close()}
  }`
}

function identity(html: string, url: URL) {
  const { canonical, market, baseHref, exceeded } = readMarkup(html)
  if (
    exceeded ||
    canonical !== url.href ||
    !market ||
    (baseHref !== undefined && (!URL.canParse(baseHref, url) || new URL(baseHref, url).href !== url.href))
  ) {
    return null
  }
  return market
}

function samePublication(a: string, b: string) {
  // Browser snapshots omit Shopify's wrapper comments. Only our own markers carry across both reads.
  const signature = (html: string) => pageScripts(html).map((s) => [s.source.kind === "embed", !!s.supplement, s.body])
  return JSON.stringify(signature(a)) === JSON.stringify(signature(b))
}

export async function renderedMarkup(
  env: Pick<Env, "COVERAGE_BROWSER" | "COVERAGE_LIMIT">,
  shop: string,
  url: URL,
  html: string
) {
  const browser = env.COVERAGE_BROWSER
  if (
    !browser?.script ||
    !env.COVERAGE_LIMIT ||
    url.protocol !== "https:" ||
    /(?:^|\/)password\/?$/i.test(url.pathname) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    return
  }
  const theme = liveTheme(html)?.id
  const market = identity(html, url)
  const matchesShop = (document: string) => document.match(/Shopify\.shop\s*=\s*"([^"]+)"/)?.[1] === shop
  const resource = pageResource(html)
  if (
    !theme ||
    !market ||
    !matchesShop(html) ||
    (/\/products\/[^/]+\/?$/.test(url.pathname) && resource?.type !== "product") ||
    !(await env.COVERAGE_LIMIT.limit({ key: shop })).success
  ) {
    return
  }
  const requestedAt = Date.now()
  const response = await browser.script(browserScript(url), { library: "playwright", timeout: 16000, keepAlive: 10000 })
  if (!response.ok) {
    return
  }
  const body = await readDocument(response, 2_400_000)
  if (!body) {
    return
  }
  // Browser Run wraps the function's return value. HTTP 200 alone is not a successful observation.
  let envelope: unknown
  try {
    envelope = JSON.parse(body)
  } catch {
    return
  }
  if (!isNode(envelope) || envelope.success !== true) {
    return
  }
  const result = envelope.result
  const observedAt = Date.now()
  // Match the actual browser navigation to the original resource. A product page without
  // identity evidence cannot certify a fill, even if the canonical link stayed put.
  if (
    !isNode(result) ||
    result.url !== url.href ||
    result.status !== 200 ||
    observedAt < requestedAt ||
    observedAt - requestedAt > 30000 ||
    JSON.stringify(result.resource) !== JSON.stringify(resource ? [resource.type, resource.id] : null) ||
    result.shop !== shop ||
    result.theme !== theme ||
    result.inline !== false ||
    typeof result.source !== "string" ||
    result.source.length > 530000 ||
    typeof result.markup !== "string" ||
    result.markup.length > 530000
  ) {
    return
  }
  const { source, markup } = result
  if (identity(source, url) !== market || identity(markup, url) !== market || !samePublication(html, source)) {
    return
  }
  return { source, markup, observedAt }
}
