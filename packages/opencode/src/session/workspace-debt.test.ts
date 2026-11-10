import { describe, expect, test } from "bun:test"
import { modifiedSince, parseStatus } from "./workspace-debt"

describe("parseStatus", () => {
  test("reads modified, untracked and renamed entries", () => {
    const output = [" M src/a.ts", "?? src/new.ts", "R  src/old.ts -> src/moved.ts", ""].join("\n")
    expect(parseStatus(output)).toEqual([
      { code: "M", filepath: "src/a.ts" },
      { code: "??", filepath: "src/new.ts" },
      { code: "R", filepath: "src/moved.ts" },
    ])
  })

  test("ignores blank and truncated lines", () => {
    expect(parseStatus("\n\n M ok.ts\n")).toEqual([{ code: "M", filepath: "ok.ts" }])
  })

  test("a quoted path is unquoted", () => {
    expect(parseStatus(' M "src/with space.ts"')[0]?.filepath).toBe("src/with space.ts")
  })
})

describe("modifiedSince", () => {
  const entries = [
    { code: "M", filepath: "src/tool/shell-writes.ts" },
    { code: "M", filepath: "does/not/exist.ts" },
  ]

  test("keeps everything when no start time is known", () => {
    expect(modifiedSince(entries, 0)).toHaveLength(2)
  })

  test("keeps files touched after the start and drops the ones it cannot date", () => {
    const fresh = modifiedSince(entries, 1)
    expect(fresh.map((entry) => entry.filepath)).toEqual(["src/tool/shell-writes.ts"])
    expect(modifiedSince(entries, Date.now() + 60_000)).toEqual([])
  })
})
