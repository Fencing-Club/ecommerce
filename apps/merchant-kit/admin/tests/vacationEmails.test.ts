import { describe, expect, it } from "vitest"
import type { Vacation } from "../../shared/vacation"
import { emailedVacation, emailsSent } from "../src/vacation/vacationApi"

const vacation: Vacation = {
  version: 1,
  startsOn: "2026-12-24",
  endsOn: "2027-01-04",
  shipsOn: "2027-01-06",
  timeZone: "America/Los_Angeles",
  orders: "keep",
  notice: { daysBefore: 7, message: "", link: "" },
  email: true
}

describe("the vacation whose emails the page lists", () => {
  it("is the one under way or over that kept taking orders", () => {
    expect(emailedVacation(vacation, "2026-12-24")).toBe("2026-12-24")
    expect(emailedVacation(vacation, "2027-02-01")).toBe("2026-12-24")
  })

  it("is none before the vacation starts, while orders are paused, or without a vacation", () => {
    expect(emailedVacation(vacation, "2026-12-20")).toBeNull()
    expect(emailedVacation({ ...vacation, orders: "pause" }, "2026-12-28")).toBeNull()
    expect(emailedVacation(null, "2026-12-28")).toBeNull()
  })
})

describe("how many emails the page counts", () => {
  const page = (total: number) => ({ total, emails: [] })

  it("counts what the vacation sent, none included while the email is on", () => {
    expect(emailsSent(vacation, page(13))).toBe(13)
    expect(emailsSent(vacation, page(0))).toBe(0)
  })

  it("counts what went out before staff turned the email off, and nothing when none did", () => {
    expect(emailsSent({ ...vacation, email: false }, page(4))).toBe(4)
    expect(emailsSent({ ...vacation, email: false }, page(0))).toBeNull()
  })

  it("counts nothing when the app's server couldn't say", () => {
    expect(emailsSent(vacation, "failed")).toBeNull()
    expect(emailsSent(vacation, undefined)).toBeNull()
  })
})
