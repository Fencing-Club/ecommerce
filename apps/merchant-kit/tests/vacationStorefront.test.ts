import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { Liquid } from "liquidjs"
import { afterEach, describe, expect, it, vi } from "vitest"
import { localDate, vacationPhase } from "../shared/vacation"
import { dispatchConflict } from "../shared/vacationDispatch"

const folder = fileURLToPath(new URL("../extensions/storefront/", import.meta.url))
const liquid = new Liquid({ root: folder + "snippets", extname: ".liquid" })
liquid.registerFilter("t", (key, ...options) => [key, ...options].join(" "))
const vacation = {
  version: 1,
  startsOn: "2027-03-13",
  endsOn: "2027-03-15",
  shipsOn: "2027-03-17",
  orders: "keep",
  notice: { daysBefore: 2, message: "Dispatch & returns", link: "/fr/pages/dates" }
}
function render(handle: string, context: Record<string, unknown> = {}, value: unknown = vacation, facts?: unknown) {
  const block = { id: "sample", settings: { text: "#ffffff", background: "#222222" } }
  const globals = {
    shop: { metafields: { $app: { vacation: { value }, store_facts: { value: facts } } } },
    request: { page_type: "cart" },
    cart: { requires_shipping: true },
    block,
    ...context
  }
  const source = readFileSync(folder + "blocks/vacation-" + handle + ".liquid", "utf8").split("{% schema %}")[0] ?? ""
  return liquid.parseAndRenderSync(source, { block }, { globals }).trim()
}
function at(day: string) {
  vi.useFakeTimers({ toFake: ["Date"] })
  vi.setSystemTime(new Date(day + "T12:00:00"))
}
afterEach(() => vi.useRealTimers())
describe("Vacation Liquid", () => {
  it.each([
    ["2027-03-10", "upcoming"],
    ["2027-03-11", "soon"],
    ["2027-03-13", "away"],
    ["2027-03-15", "away"],
    ["2027-03-16", "over"]
  ])("matches the shop calendar on %s", (day, phase) => {
    at(day)
    expect(vacationPhase(vacation, day)).toBe(phase)
    for (const orders of ["keep", "pause"]) {
      const value = { ...vacation, orders }
      for (const handle of ["notice", "announcement"]) {
        const html = render(handle, {}, value)
        const visible = phase === "soon" || phase === "away"
        expect(html.length > 0).toBe(visible)
        if (!visible) {
          continue
        }
        expect(html).toContain('data-phase="' + phase + '"')
        expect(html).toContain("vacation.notice." + (orders === "keep" ? "keep" : "paused") + "_" + phase)
        expect(html).toContain('href="/fr/pages/dates"')
        expect(html).toContain("Dispatch &amp; returns")
      }
      expect(render("ship-date", {}, value) !== "").toBe(phase === "away")
    }
  })
  it("never shows live dates on a digital order or gift card", () => {
    at("2027-03-13")
    expect(render("ship-date", { cart: { requires_shipping: false } })).toBe("")
    for (const gift of [true, false]) {
      const product = { "gift_card?": gift, selected_or_first_available_variant: { requires_shipping: gift } }
      expect(render("ship-date", { request: { page_type: "product" }, product })).toBe("")
    }
    const cart = { requires_shipping: true, items: [{ requires_shipping: false }, { requires_shipping: true }] }
    expect(render("ship-date", { cart })).toContain("vacation.ship_date.ships")
    expect(render("ship-date", { cart }, { ...vacation, orders: "pause" })).toContain("vacation.ship_date.opens")
  })
  it("can switch between physical and digital variants from either selection", () => {
    at("2027-03-14")
    const variants = [
      { id: 15, requires_shipping: true },
      { id: 16, requires_shipping: false }
    ]
    for (const selected of variants) {
      const product = { id: 8, variants, selected_or_first_available_variant: selected }
      const html = render("ship-date", { request: { page_type: "product" }, product })
      expect(html).toContain('data-product="8" data-physical="15')
      expect(html.includes(" hidden")).toBe(!selected.requires_shipping)
      expect(render("ship-date", { request: { page_type: "product" }, product }, null)).toBe("")
    }
  })
  it("uses safe previews with no active dates or link", () => {
    at("2027-03-09")
    for (const handle of ["ship-date", "announcement", "notice"]) {
      expect(render(handle, {}, null)).toBe("")
      const html = render(handle, { request: { design_mode: true } }, null)
      expect(html).toContain(".preview")
      expect(html).not.toContain("href=")
    }
  })
  it("uses the dispatch weekday in shop time, including the day after a DST change", () => {
    at("2027-03-14")
    const facts = (day: string) => ({ version: 1, shipping: { days: [day] } })
    const schedule = { ...vacation, endsOn: "2027-03-14", shipsOn: "2027-03-15" }
    expect(render("ship-date", {}, schedule, facts("Monday"))).toContain("vacation.ship_date.ships")
    expect(render("ship-date", {}, schedule, facts("Sunday"))).toContain("vacation.notice.delay")
    expect(render("notice", {}, schedule, facts("Tuesday"))).toContain("vacation.notice.delay")
    expect(render("notice", {}, schedule, facts("Monday"))).toContain("Mar 15")
  })
  it("suppresses unsafe saved links and conflicting dates", () => {
    at("2027-03-14")
    for (const link of ["javascript:alert(1)", "//example.org", "/\\example.org"]) {
      expect(render("notice", {}, { ...vacation, notice: { ...vacation.notice, link } })).not.toContain("href=")
    }
    const facts = { version: 1, closures: [{ startsOn: "2027-03-15", endsOn: "2027-03-18" }] }
    expect(dispatchConflict(vacation.shipsOn, facts)).toBe(true)
    expect(render("notice", {}, vacation, facts)).toContain("vacation.notice.delay")
    expect(render("ship-date", {}, vacation, facts)).not.toContain("vacation.ship_date.ships")
  })
  it.each([
    ["2027-03-14T07:59:59Z", "2027-03-13"],
    ["2027-03-14T08:00:00Z", "2027-03-14"],
    ["2027-11-07T08:30:00Z", "2027-11-07"],
    ["2027-11-07T09:30:00Z", "2027-11-07"]
  ])("uses local calendar boundaries for %s", (iso, date) => {
    expect(localDate(new Date(iso), "America/Los_Angeles")).toBe(date)
  })
})
