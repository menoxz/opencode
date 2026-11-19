/**
 * Tests for the diff payload caps (see session/lean-diff.ts).
 *
 * Run: bun test src/session/lean-diff.test.ts
 */
import { describe, expect, test } from "bun:test"
import { leanDiffs, leanSessionDiffs, leanSummary } from "./lean-diff"

const patch = (bytes: number) => "x".repeat(bytes)

describe("leanSummary", () => {
  test("drops the patch and keeps file + counters", () => {
    // Measured on the live database: up to 34.8 MB of patch in one message row.
    const summary = { diffs: [{ file: "a.md", additions: 3, deletions: 1, status: "modified" as const, patch: patch(1_000_000) }] }
    const result = leanSummary(summary)
    expect(result?.diffs?.[0]?.file).toBe("a.md")
    expect(result?.diffs?.[0]?.additions).toBe(3)
    expect(result?.diffs?.[0]?.deletions).toBe(1)
    expect(result?.diffs?.[0]?.status).toBe("modified")
    expect(result?.diffs?.[0]).not.toHaveProperty("patch")
  })

  test("returns the same object when already lean, so a rewrite costs nothing", () => {
    const summary = { diffs: [{ file: "a.md", additions: 1, deletions: 0 }] }
    expect(leanSummary(summary)).toBe(summary)
  })

  test("keeps undefined and empty summaries untouched", () => {
    expect(leanSummary(undefined)).toBeUndefined()
    const empty = { diffs: [] as { file: string; additions: number; deletions: number }[] }
    expect(leanSummary(empty)).toBe(empty)
  })

  test("preserves the optional title and body", () => {
    const summary = {
      title: "Refonte",
      body: "3 fichiers",
      diffs: [{ file: "a.md", additions: 1, deletions: 1, patch: "p" }],
    }
    const result = leanSummary(summary)
    expect(result?.title).toBe("Refonte")
    expect(result?.body).toBe("3 fichiers")
    expect(result?.diffs?.[0]).not.toHaveProperty("patch")
  })
})

describe("leanDiffs", () => {
  test("returns counters only, even for a large patch list", () => {
    const diffs = [
      { file: "a", additions: 10, deletions: 2, status: "added" as const, patch: patch(500_000) },
      { file: "b", additions: 0, deletions: 7, status: "deleted" as const, patch: patch(500_000) },
    ]
    expect(leanDiffs(diffs)).toEqual([
      { file: "a", additions: 10, deletions: 2, status: "added" },
      { file: "b", additions: 0, deletions: 7, status: "deleted" },
    ])
  })
})

describe("leanSessionDiffs", () => {
  test("caps each patch and the total, and marks what was cut", () => {
    const diffs = [
      { file: "a", additions: 1, deletions: 0, patch: patch(50_000) },
      { file: "b", additions: 0, deletions: 1, patch: patch(50_000) },
    ]
    const result = leanSessionDiffs(diffs, { fileBudget: 1_000, totalBudget: 1_500 })
    expect(result?.[0]?.truncated).toBe(true)
    expect(result?.[0]?.patch?.length).toBeLessThan(1_000 + 200)
    expect(result?.[1]?.truncated).toBe(true)
    // The total budget is enforced across files, not per file only.
    const kept = (result ?? []).reduce((total, item) => total + (item.patch?.length ?? 0), 0)
    expect(kept).toBeLessThanOrEqual(1_500 + 400)
  })

  test("keeps a diff without patch as counters only", () => {
    const result = leanSessionDiffs([{ file: "a", additions: 2, deletions: 2 }])
    expect(result).toEqual([{ file: "a", additions: 2, deletions: 2 }])
  })
})
