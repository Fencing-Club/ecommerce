import { describe, expect, it } from "vitest"
import type { Vacation } from "../../shared/vacation"
import { isOrderPayload, type OrderPayload, vacationEmailFor } from "../src/vacation"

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
const timeZone = "America/Los_Angeles"

const order: OrderPayload = {
  id: 1001,
  name: "#1001",
  email: "customer@example.com",
  created_at: "2026-12-28T10:15:00-08:00",
  order_status_url: "https://example.com/orders/1001",
  total_price: "214.00",
  currency: "USD",
  customer: { first_name: "Sam" },
  line_items: [
    { quantity: 2, requires_shipping: true },
    { quantity: 1, requires_shipping: false }
  ]
}

describe("vacationEmailFor", () => {
  it("emails an order placed while the store is away, with its dates and totals", () => {
    expect(vacationEmailFor(order, vacation, timeZone)).toEqual({
      to: "customer@example.com",
      currency: "USD",
      variables: {
        order: {
          name: "#1001",
          order_status_url: "https://example.com/orders/1001",
          total_price: 21400,
          item_count: 3
        },
        customer: { first_name: "Sam" },
        vacation: { starts_on: "2026-12-24", ends_on: "2027-01-04", ships_on: "2027-01-06" }
      }
    })
  })

  it("goes by the day in the store's time zone", () => {
    // 11:30 pm on Dec 23 in Los Angeles is already Dec 24 in UTC.
    expect(vacationEmailFor({ ...order, created_at: "2026-12-24T07:30:00Z" }, vacation, timeZone)).toBeNull()
    expect(vacationEmailFor({ ...order, created_at: "2026-12-24T08:30:00Z" }, vacation, timeZone)).not.toBeNull()
    expect(vacationEmailFor({ ...order, created_at: "2027-01-05T07:59:00Z" }, vacation, timeZone)).not.toBeNull()
    expect(vacationEmailFor({ ...order, created_at: "2027-01-05T08:00:00Z" }, vacation, timeZone)).toBeNull()
  })

  it("sends nothing for an order without an email or with nothing to ship", () => {
    expect(vacationEmailFor({ ...order, email: null }, vacation, timeZone)).toBeNull()
    const digital = { ...order, line_items: [{ quantity: 1, requires_shipping: false }] }
    expect(vacationEmailFor(digital, vacation, timeZone)).toBeNull()
  })

  it("sends nothing when the store turned the email off", () => {
    expect(vacationEmailFor(order, { ...vacation, email: false }, timeZone)).toBeNull()
  })
})

describe("isOrderPayload", () => {
  it("accepts the order fields the email reads, among the webhook's others", () => {
    expect(isOrderPayload({ ...order, test: false, admin_graphql_api_id: "gid://shopify/Order/1001" })).toBe(true)
    expect(isOrderPayload({ ...order, customer: null, order_status_url: null })).toBe(true)
  })

  it("refuses anything else", () => {
    expect(isOrderPayload({ ...order, line_items: [{ quantity: "2" }] })).toBe(false)
    expect(isOrderPayload(null)).toBe(false)
  })
})
