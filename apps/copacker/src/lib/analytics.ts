// Google Analytics for the marketing pages. Nothing loads from Google until a visitor accepts its cookies.

// The pages anyone can read, which search engines list and visits count on.
const marketingPages: readonly string[] = ["/", "/suppliers", "/contact", "/privacy", "/terms"]
export const isMarketingPage = (pathname: string) => marketingPages.includes(pathname)

// Copacker's stream in Google Analytics. Every page that counts visits carries it, so it isn't a secret.
const measurementId = "G-4709F0ZJVR"

const liveOrigin = "https://copacker.ai"
const storageKey = "analytics-cookies"
const choices = ["accepted", "declined"] as const
type Choice = (typeof choices)[number]

// Google's script sends nothing and sets no cookies while this is true on the page.
const disabled = `ga-disable-${measurementId}` as const

declare global {
  interface Window {
    dataLayer?: unknown[]
    [disabled]?: boolean
  }
}

// Only the live site's marketing pages count: never the app, sign-in, an invitation, staging or a local copy.
export function countsVisits({ origin, pathname }: Pick<Location, "origin" | "pathname">) {
  return origin === liveOrigin && isMarketingPage(pathname)
}

// Where a visitor came from. A page of ours is cut to its origin, because its address can hold an invitation's token.
export function trafficSource(referrer: string, origin: string) {
  return referrer === origin || referrer.startsWith(`${origin}/`) ? origin : referrer
}

// Lines that expire Google's cookies, which it sets on the site's domain.
export function expiredCookies(cookies: string, host: string) {
  return cookies.split(";").flatMap((cookie) => {
    const name = cookie.split("=")[0]?.trim() ?? ""
    return name === "_ga" || name.startsWith("_ga_")
      ? [`${name}=; Max-Age=0; Path=/`, `${name}=; Max-Age=0; Path=/; Domain=${host}`]
      : []
  })
}

let answered: Choice | undefined
const listeners = new Set<() => void>()

export function subscribeToCookieChoice(listener: () => void) {
  // The visitor may answer in another tab, or on a later page before they come back to this one.
  const followSavedChoice = () => {
    answered = undefined
    const choice = cookieChoice()
    if (choice === "declined" || choice === "ask") {
      stopAnalytics()
    }
    listener()
  }
  const onStorage = ({ key }: StorageEvent) => {
    if (key === storageKey || key === null) {
      followSavedChoice()
    }
  }
  const onPageShow = ({ persisted }: PageTransitionEvent) => {
    if (persisted) {
      followSavedChoice()
    }
  }
  listeners.add(listener)
  window.addEventListener("storage", onStorage)
  window.addEventListener("pageshow", onPageShow)
  return () => {
    listeners.delete(listener)
    window.removeEventListener("storage", onStorage)
    window.removeEventListener("pageshow", onPageShow)
  }
}

// The visitor's answer: "ask" until they give one, and "off" where nothing is counted.
export function cookieChoice(): Choice | "ask" | "off" {
  if (!countsVisits(window.location)) {
    return "off"
  }
  if (answered) {
    return answered
  }
  try {
    const saved = localStorage.getItem(storageKey)
    return choices.find((choice) => choice === saved) ?? "ask"
  } catch {
    return "ask"
  }
}

export function answerCookies(choice: Choice) {
  answered = choice
  try {
    localStorage.setItem(storageKey, choice)
  } catch {
    // Without storage the answer lasts until the visitor leaves the page.
  }
  if (choice === "declined") {
    stopAnalytics()
  }
  for (const listener of listeners) {
    listener()
  }
}

// Google's script only reads commands that arrive as an `arguments` object.
function gtag(..._command: unknown[]) {
  // oxlint-disable-next-line prefer-rest-params
  window.dataLayer?.push(arguments)
}

// Counts the page being read, loading Google Analytics the first time. The address is set here instead of read by
// Google, so moving on to a page of the app can't send that page's address.
export function countVisit() {
  const { origin, pathname, search } = window.location
  const first = window[disabled] === undefined
  window[disabled] = false
  if (first) {
    window.dataLayer ??= []
    // Google's tag ignores `send_page_view` on `config`, though its docs put it there.
    gtag("set", { allow_google_signals: false, allow_ad_personalization_signals: false, send_page_view: false })
    gtag("set", { page_referrer: trafficSource(document.referrer, origin) })
  }
  gtag("set", { page_location: `${origin}${pathname}${search}`, page_title: document.title })
  if (first) {
    gtag("js", new Date())
    gtag("config", measurementId)
    const script = document.createElement("script")
    script.async = true
    script.src = `https://www.googletagmanager.com/gtag/js?id=${measurementId}`
    document.head.appendChild(script)
  }
  gtag("event", "page_view")
}

export function pauseAnalytics() {
  if (window[disabled] !== undefined) {
    window[disabled] = true
  }
}

// Without the visitor's consent, Google's cookies go too.
function stopAnalytics() {
  pauseAnalytics()
  for (const cookie of expiredCookies(document.cookie, window.location.hostname)) {
    document.cookie = cookie
  }
}
