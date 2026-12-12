import { describe, expect, it } from "vitest"
import { addDays, localDate, parseVacation, shortDate, vacationErrors, vacationPhase } from "../shared/vacation"

const vacation = {
  version: 1 as const,
  startsOn: "2026-12-24",
  endsOn: "2027-01-04",
  shipsOn: "2027-01-06",
  timeZone: "America/Los_Angeles",
  orders: "keep" as const,
  notice: { daysBefore: 7, message: "Traveling to our factories", link: "/pages/shipping" },
  email: true
}

describe("vacationErrors", () => {
  it("accepts a vacation that ends on or after it starts and ships after it ends", () => {
    expect(vacationErrors(vacation)).toEqual({})
    expect(vacationErrors({ startsOn: "2026-12-24", endsOn: "2026-12-24", shipsOn: "2026-12-25" })).toEqual({})
  })

  it("names each missing or impossible date", () => {
    expect(vacationErrors({})).toEqual({ startsOn: "missing", endsOn: "missing", shipsOn: "missing" })
    expect(vacationErrors({ ...vacation, startsOn: "2026-02-30" })).toEqual({ startsOn: "missing" })
  })

  it("refuses an end before the start, and shipping on or before the last day away", () => {
    expect(vacationErrors({ ...vacation, endsOn: "2026-12-23" })).toEqual({ endsOn: "beforeStart" })
    expect(vacationErrors({ ...vacation, shipsOn: "2027-01-04" })).toEqual({ shipsOn: "notAfterEnd" })
  })
})

describe("parseVacation", () => {
  it("reads a saved vacation", () => {
    expect(parseVacation({ ...vacation, extra: true })).toEqual(vacation)
  })

  it("fills in what a saved vacation leaves out", () => {
    const { startsOn, endsOn, shipsOn } = vacation
    expect(parseVacation({ version: 1, startsOn, endsOn, shipsOn })).toEqual({
      version: 1,
      startsOn,
      endsOn,
      shipsOn,
      timeZone: "",
      orders: "keep",
      notice: { daysBefore: 7, message: "", link: "" },
      email: true
    })
  })

  it("keeps the notice between 0 and 30 days ahead", () => {
    expect(parseVacation({ ...vacation, notice: { daysBefore: 90 } })?.notice.daysBefore).toBe(30)
    expect(parseVacation({ ...vacation, notice: { daysBefore: -2 } })?.notice.daysBefore).toBe(0)
  })

  it("gives null for anything else", () => {
    expect(parseVacation(null)).toBeNull()
    expect(parseVacation("2026-12-24")).toBeNull()
    expect(parseVacation({ ...vacation, shipsOn: "2027-01-01" })).toBeNull()
    expect(parseVacation({ ...vacation, version: 2 })).toBeNull()
  })
})

describe("vacationPhase", () => {
  it("places a date before the notice, while it shows ahead, during or after the vacation", () => {
    expect(vacationPhase(vacation, "2026-12-16")).toBe("upcoming")
    expect(vacationPhase(vacation, "2026-12-17")).toBe("soon")
    expect(vacationPhase(vacation, "2026-12-23")).toBe("soon")
    expect(vacationPhase(vacation, "2026-12-24")).toBe("away")
    expect(vacationPhase(vacation, "2027-01-04")).toBe("away")
    expect(vacationPhase(vacation, "2027-01-05")).toBe("over")
  })
})

describe("localDate", () => {
  it("gives the calendar date in the store's time zone", () => {
    const instant = new Date("2026-12-24T03:30:00Z")
    expect(localDate(instant, "UTC")).toBe("2026-12-24")
    expect(localDate(instant, "America/Los_Angeles")).toBe("2026-12-23")
  })
})

describe("addDays", () => {
  it("counts across months and years", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01")
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28")
  })
})

describe("shortDate", () => {
  it("writes a date as month and day", () => {
    expect(shortDate("2027-01-06")).toBe("Jan 6")
    expect(shortDate("2026-12-24")).toBe("Dec 24")
  })
})
