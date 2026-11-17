import { describe, expect, test } from "bun:test"
import {
  clearCancelCause,
  isWakeSuppressed,
  peekCancelCause,
  resetCancelCauses,
  setCancelCause,
  suppressWake,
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

describe("wake suppression", () => {
  test("suppresses the parent wake right after an explicit stop, then expires", () => {
    resetCancelCauses()
    expect(isWakeSuppressed("ses_parent", 1_000)).toBe(false)
    suppressWake("ses_parent", 10_000, 1_000)
    expect(isWakeSuppressed("ses_parent", 1_500)).toBe(true)
    expect(isWakeSuppressed("ses_parent", 12_000)).toBe(false)
  })
})

describe("pending subagents", () => {
  test("counts only running background jobs whose parent is the session", async () => {
    const { countPendingSubagents } = await import("@/session/run-state")
    const jobs = [
      { id: "ses_a", status: "running", metadata: { parentSessionId: "ses_parent" } },
      { id: "ses_b", status: "running", metadata: { parentSessionId: "ses_parent" } },
      { id: "ses_c", status: "cancelled", metadata: { parentSessionId: "ses_parent" } },
      { id: "ses_d", status: "running", metadata: { parentSessionId: "ses_other" } },
    ] as never
    expect(countPendingSubagents(jobs, "ses_parent")).toBe(2)
  })
})
