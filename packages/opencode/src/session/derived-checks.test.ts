import { describe, expect, test } from "bun:test"
import { basename, failureReport, planChecks, testsFor } from "./derived-checks"

describe("derived checks", () => {
  test("a file is covered by the tests that mention its basename", () => {
    const checks = testsFor(["src/tool/shell-writes.ts"], () => ["src/tool/shell-writes.test.ts"])
    expect(checks).toEqual([{ file: "src/tool/shell-writes.ts", tests: ["src/tool/shell-writes.test.ts"] }])
  })

  test("a file with no referencing test is not invented", () => {
    expect(testsFor(["src/lonely.ts"], () => [])).toEqual([])
  })

  test("a test file does not cover itself", () => {
    expect(testsFor(["src/a.test.ts"], () => ["src/a.test.ts"])).toEqual([])
  })

  test("two files sharing a basename are searched once", () => {
    const calls: string[] = []
    testsFor(["a/x.ts", "b/x.ts"], (needle) => {
      calls.push(needle)
      return []
    })
    expect(calls).toEqual(["x.ts"])
  })

  test("the whole change is one command, deduplicated and capped", () => {
    const checks = [
      { file: "src/a.ts", tests: ["t/a.test.ts", "t/b.test.ts"] },
      { file: "src/b.ts", tests: ["t/b.test.ts"] },
      { file: "src/c.ts", tests: ["t/c.test.ts", "t/d.test.ts"] },
    ]
    const plan = planChecks(checks, 3)
    expect(plan.files).toEqual(["t/a.test.ts", "t/b.test.ts", "t/c.test.ts"])
    expect(plan.covered).toEqual(["src/a.ts", "src/b.ts", "src/c.ts"])
  })

  test("the refusal names the files, their tests and the tail of the output", () => {
    const report = failureReport([{ file: "src/a.ts", tests: ["t/a.test.ts"] }], 1, "line one\nline two\n")
    expect(report[0]).toContain("exit 1")
    expect(report[1]).toBe("src/a.ts → t/a.test.ts")
    expect(report).toContain("line two")
  })

  test("basename normalises windows separators", () => {
    expect(basename("C:\\repo\\src\\tool\\read.ts")).toBe("read.ts")
  })
})
