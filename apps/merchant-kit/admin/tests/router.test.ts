import { describe, expect, it } from "vitest"
import { matchPath } from "../src/router"

describe("matching a page's path", () => {
  it("matches the same path", () => {
    expect(matchPath("/", "/")).toEqual({})
    expect(matchPath("/emails", "/emails")).toEqual({})
  })

  it("takes a named part from the path", () => {
    expect(matchPath("/emails/:kind", "/emails/back-in-stock")).toEqual({ kind: "back-in-stock" })
  })

  it("ignores a trailing slash", () => {
    expect(matchPath("/emails", "/emails/")).toEqual({})
  })

  it("does not crash the admin for an invalid escaped path", () => {
    expect(matchPath("/emails/:kind", "/emails/%EC")).toBeNull()
  })

  it("decodes a named part", () => {
    expect(matchPath("/emails/:kind", "/emails/vacation%20mode")).toEqual({ kind: "vacation mode" })
  })

  it("doesn't match a different path", () => {
    expect(matchPath("/emails", "/settings")).toBeNull()
    expect(matchPath("/emails/:kind", "/emails")).toBeNull()
    expect(matchPath("/", "/emails")).toBeNull()
  })
})
