import { describe, expect, it } from "vitest"
import type { Vacation } from "../../shared/vacation"
import { draftErrors, draftOf, emptyDraft, endedToday, vacationOf, withDate } from "../../shared/vacationDraft"
import { orderSearch } from "../src/vacation/vacationApi"

const vacation: Vacation = {
  version: 1,
  startsOn: "2026-12-24",
  endsOn: "2027-01-04",
  shipsOn: "2027-01-06",
  timeZone: "America/Los_Angeles",
  orders: "keep",
  notice: { daysBefore: 7, message: "Traveling to our factories", link: "/pages/shipping" },
  email: true
}

describe("the vacation form", () => {
  it("saves the vacation it was filled from", () => {
    expect(vacationOf(draftOf(vacation), vacation.timeZone)).toEqual(vacation)
  })

  it("suggests shipping the day after the last day away, until a ship date is chosen", () => {
    expect(withDate(emptyDraft, "endsOn", "2027-01-04").shipsOn).toBe("2027-01-05")
    expect(withDate(draftOf(vacation), "endsOn", "2027-01-02").shipsOn).toBe("2027-01-06")
  })

  it("won't start a new vacation in the past", () => {
    const draft = { ...draftOf(vacation), startsOn: "2026-12-10" }
    expect(draftErrors(draft, { today: "2026-12-12" }).startsOn).toBe("past")
  })

  it("keeps the first day of a vacation that has started", () => {
    expect(draftErrors(draftOf(vacation), { today: "2026-12-28", savedStart: "2026-12-24" })).toEqual({})
  })

  it("checks the ship date only while orders keep coming in", () => {
    const draft = { ...draftOf(vacation), shipsOn: "2027-01-03" }
    expect(draftErrors(draft, { today: "2026-12-12" }).shipsOn).toBe("notAfterEnd")
    expect(draftErrors({ ...draft, orders: "pause" }, { today: "2026-12-12" }).shipsOn).toBeUndefined()
  })

  it("takes 0 to 30 days of notice, in whole days", () => {
    const errors = (daysBefore: string) => draftErrors({ ...draftOf(vacation), daysBefore }, { today: "2026-12-12" })
    expect(errors("0").daysBefore).toBeUndefined()
    expect(errors("30").daysBefore).toBeUndefined()
    expect(errors("31").daysBefore).toBe("days")
    expect(errors("2.5").daysBefore).toBe("days")
    expect(errors("").daysBefore).toBe("days")
  })

  it("ships paused orders the day after the last day away", () => {
    const paused = vacationOf({ ...draftOf(vacation), orders: "pause", shipsOn: "" }, vacation.timeZone)
    expect(paused).toMatchObject({ orders: "pause", shipsOn: "2027-01-05" })
  })
})

describe("ending a vacation early", () => {
  it("makes yesterday the last day away", () => {
    expect(endedToday(vacation, "2026-12-28")).toMatchObject({ endsOn: "2026-12-27", shipsOn: "2027-01-06" })
  })

  it("leaves nothing to keep on its first day", () => {
    expect(endedToday(vacation, "2026-12-24")).toBeNull()
  })
})

it("counts orders over the 23 and 25 hour shop days, down to the exclusive boundary", () => {
  for (const [date, start, end] of [
    ["2027-03-14", "2027-03-14T08:00:00.000Z", "2027-03-15T07:00:00.000Z"],
    ["2027-11-07", "2027-11-07T07:00:00.000Z", "2027-11-08T08:00:00.000Z"]
  ] as const) {
    expect(orderSearch({ ...vacation, startsOn: date, endsOn: date }, vacation.timeZone)).toBe(
      `created_at:>='${start}' created_at:<'${end}'`
    )
  }
})
