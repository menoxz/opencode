import { describe, expect, test } from "bun:test"
import {
  clearCancelCause,
  peekCancelCause,
  resetCancelCauses,
  setCancelCause,
  takeCancelCause,
} from "@/session/cancel-cause"

describe("cancel cause", () => {
  test("names the abort, then consumes it once", () => {
    resetCancelCauses()
    setCancelCause("ses_child", "cancelled because its parent session ses_parent was stopped", 1_000)
    expect(peekCancelCause("ses_child", 1_000)).toBe("cancelled because its parent session ses_parent was stopped")
    expect(takeCancelCause("ses_child", 1_000)).toBe("cancelled because its parent session ses_parent was stopped")
    expect(takeCancelCause("ses_child", 1_000)).toBeUndefined()
  })

  test("an unknown session has no cause", () => {
    resetCancelCauses()
    expect(peekCancelCause("ses_none", 1_000)).toBeUndefined()
  })

  test("a stale cause cannot label a later, unrelated abort", () => {
    resetCancelCauses()
    setCancelCause("ses_child", "old", 0)
    expect(peekCancelCause("ses_child", 6 * 60_000)).toBeUndefined()
  })

  test("clear removes the pending cause", () => {
    resetCancelCauses()
    setCancelCause("ses_child", "cancelled", 1_000)
    clearCancelCause("ses_child")
    expect(peekCancelCause("ses_child", 1_000)).toBeUndefined()
  })
})
