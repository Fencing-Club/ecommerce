import { expect, it } from "vitest"
import { defaultRestockSettings } from "../../shared/restockSettings"
import { approvedRecipients, failedSubmission, groupProgress, pendingGroup, type Round } from "../src/restockRounds"

const approved = Array.from({ length: 101 }, (_, i) => i + 1)
const round: Round = {
  shop: "shop.example",
  variantId: "variant",
  market: "",
  stock: 1,
  manual: false,
  run: "run",
  rule: "rule",
  started: new Date(0),
  updated: new Date(1),
  status: "sending",
  approved,
  submitted: 50,
  groups: [{ at: 1, count: 50 }]
}

it("requires the approved prefix in signup order even with a manual limit", () => {
  const rows = [{ id: 7 }, { id: 3 }, { id: 5 }]
  const conditions = { eligible: true, stock: 1, minimum: 1, settings: defaultRestockSettings, rule: "rule" }
  const approval = { market: "", stock: 1, override: true, recipients: [7, 3] }
  expect(approvedRecipients(rows, conditions, approval)).toEqual([7, 3])
  expect(approvedRecipients(rows, conditions, { ...approval, recipients: [3, 7] })).toEqual([])
  expect(approvedRecipients(rows.slice(1), conditions, approval)).toEqual([])
})

it("only splits a refused batch, never an unknown outcome", () => {
  expect(failedSubmission("refused", 50)).toBe("split")
  expect(failedSubmission("refused", 1)).toBe("failed")
  expect(failedSubmission("retryable", 50)).toBe("waiting")
  expect(failedSubmission("unknown", 50)).toBe("uncertain")
})

it("advances only confirmed groups and holds incomplete recovery for a fresh stock check", () => {
  expect(pendingGroup(round)).toEqual(approved.slice(50, 100))
  const next = groupProgress(round, { kind: "settled", sent: 50, failed: 0, stock: 1 }, 2)
  expect(next.status).toBe("ready")
  expect(pendingGroup({ ...round, ...next })).toEqual([101])
  expect(groupProgress(round, { kind: "settled", sent: 49, failed: 1, stock: 1 }, 2)).toMatchObject({
    status: "paused",
    submitted: 99
  })
  expect(groupProgress(round, { kind: "reconciled", sent: 50 }, 2)).toMatchObject({ status: "paused", submitted: 100 })
  expect(groupProgress({ ...round, ...next }, { kind: "reconciled", sent: 1 }, 3)).toMatchObject({
    status: "done",
    submitted: 101,
    groups: [
      { at: 1, count: 50 },
      { at: 2, count: 50 },
      { at: 3, count: 1 }
    ]
  })
})
