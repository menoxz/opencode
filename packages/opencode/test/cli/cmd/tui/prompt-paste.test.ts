import { describe, expect, test } from "bun:test"
import {
  PASTE_SUMMARY_MIN_CHARS,
  PASTE_SUMMARY_MIN_LINES,
  pasteSummaryBadge,
} from "../../../../src/cli/cmd/tui/component/prompt/part"

const lines = (count: number) => Array.from({ length: count }, (_, index) => `line ${index + 1}`).join("\n")

describe("pasteSummaryBadge", () => {
  // The reported bug: a four-line paste became `[Pasted ~4 lines]` in a buffer that no longer
  // held the text, so the prompt could not be edited at all.
  test("keeps a short multi-line paste inline so it stays editable", () => {
    expect(pasteSummaryBadge(lines(4), true)).toBeUndefined()
    expect(pasteSummaryBadge(lines(12), true)).toBeUndefined()
    expect(pasteSummaryBadge(lines(40), true)).toBeUndefined()
  })

  test("keeps a whole pasted file or stack trace inline", () => {
    expect(pasteSummaryBadge(lines(PASTE_SUMMARY_MIN_LINES - 1), true)).toBeUndefined()
    expect(pasteSummaryBadge("x".repeat(PASTE_SUMMARY_MIN_CHARS - 1), true)).toBeUndefined()
  })

  test("collapses only a paste too large to be edited in the box", () => {
    expect(pasteSummaryBadge(lines(PASTE_SUMMARY_MIN_LINES), true)).toBe(`[Pasted ${PASTE_SUMMARY_MIN_LINES} lines]`)
    expect(pasteSummaryBadge("x".repeat(PASTE_SUMMARY_MIN_CHARS), true)).toBe("[Pasted 1 lines]")
    expect(pasteSummaryBadge(lines(5000), true)).toBe("[Pasted 5000 lines]")
  })

  test("the user's switch always wins", () => {
    expect(pasteSummaryBadge(lines(5000), false)).toBeUndefined()
  })

  test("thresholds are overridable for callers that want a different bar", () => {
    expect(pasteSummaryBadge(lines(5), true, { lines: 5, chars: 1000 })).toBe("[Pasted 5 lines]")
  })
})
