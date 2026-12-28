import { describe, expect, it } from "vitest"
import { countsVisits, expiredCookies, trafficSource } from "../src/lib/analytics"

const live = "https://copacker.ai"

describe("which visits count", () => {
  it("counts the live site's marketing pages", () => {
    for (const pathname of ["/", "/suppliers", "/contact", "/privacy", "/terms"]) {
      expect(countsVisits({ origin: live, pathname })).toBe(true)
    }
  })

  it("never counts the app, sign-in or links that carry tokens", () => {
    for (const pathname of [
      "/overview",
      "/orders/1",
      "/login",
      "/signup",
      "/invite",
      "/reset-password",
      "/unsubscribe"
    ]) {
      expect(countsVisits({ origin: live, pathname })).toBe(false)
    }
  })

  it("never counts staging or a local copy", () => {
    for (const origin of ["https://staging.copacker.ai", "https://copacker.localhost"]) {
      expect(countsVisits({ origin, pathname: "/" })).toBe(false)
    }
  })
})

describe("where a visitor came from", () => {
  it("leaves out the rest of our own addresses, which can hold a token", () => {
    expect(trafficSource(`${live}/signup?invitation_token=secret`, live)).toBe(live)
  })

  it("keeps other sites' addresses", () => {
    expect(trafficSource("https://www.google.com/", live)).toBe("https://www.google.com/")
    expect(trafficSource("https://copacker.ai.example/", live)).toBe("https://copacker.ai.example/")
    expect(trafficSource("", live)).toBe("")
  })
})

it("expires only Google's cookies, on the host and the domain", () => {
  expect(expiredCookies("_ga=GA1.1; tz=UTC; _ga_ABC=GS2; _gallery=1", "copacker.ai")).toEqual([
    "_ga=; Max-Age=0; Path=/",
    "_ga=; Max-Age=0; Path=/; Domain=copacker.ai",
    "_ga_ABC=; Max-Age=0; Path=/",
    "_ga_ABC=; Max-Age=0; Path=/; Domain=copacker.ai"
  ])
})
