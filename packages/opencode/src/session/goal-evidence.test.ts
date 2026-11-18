import { describe, expect, test } from "bun:test"
import {
  mergeGoalFindings,
  namesFile,
  proofIsSubstantive,
  proofVerdict,
  touchedFiles,
  unaccountedFiles,
  type GoalFinding,
} from "./goal-evidence"

const open: GoalFinding = {
  id: "SEC-001", severity: "high", status: "open", summary: "tenant filter missing",
  evidence: ["audit ses_a"], firstSeenAt: 1, updatedAt: 1,
}

describe("sticky goal findings", () => {
  test("a narrower empty pass never erases an existing finding", () => {
    expect(mergeGoalFindings([open], [], 10)).toEqual([open])
  })

  test("refuses to close without evidence and closes monotonically with evidence", () => {
    const refused = mergeGoalFindings([open], [{ ...open, status: "closed", evidence: [] }], 10)
    expect(refused[0]?.status).toBe("open")
    const closed = mergeGoalFindings([open], [{ ...open, status: "closed", evidence: ["independent re-audit ses_b PASS"] }], 10)
    expect(closed[0]?.status).toBe("closed")
    expect(closed[0]?.evidence).toEqual(["audit ses_a", "independent re-audit ses_b PASS"])
  })

  test("deduplicates retries and preserves first-seen ordering", () => {
    const result = mergeGoalFindings([open], [{ ...open, evidence: ["audit ses_a", "new proof"] }], 20)
    expect(result).toHaveLength(1)
    expect(result[0]?.firstSeenAt).toBe(1)
    expect(result[0]?.evidence).toEqual(["audit ses_a", "new proof"])
  })
})

describe("proof verdict", () => {
  const accepted = [
    "bun test src/session/goal-evidence.test.ts → exit 0",
    "bun test test/tool/read.test.ts: 62 pass, 0 fail",
    "src/session/goal-evidence.ts:35",
    "36 pass / 0 fail after the change",
    "commit 48930aab8 reintroduces the guard",
    "measured 12.4 % faster than the baseline",
    "https://code.climate.copernicus.eu/docs/era5",
  ]

  const refused: Array<[string, string]> = [
    ["the tests pass and everything is fine", "contains the word test but no artifact"],
    ["tests pass", "too short to be an artifact"],
    ["exit 0", "an exit code with no command in front of it proves nothing"],
    ["voir plus haut, la mesure du 12 est bonne", "points at earlier words"],
    ["as I said above, the 3 files are correct", "points at earlier words"],
    ["<chemin>:12", "a slot filled with the name of a slot"],
    ["done, verified, no issues anywhere", "an approval sentence"],
  ]

  test("accepts a proof that names a re-observable anchor", () => {
    for (const proof of accepted) expect([proof, proofVerdict(proof)]).toEqual([proof, { ok: true }])
  })

  test("refuses an assertion, and says which anchor is missing", () => {
    for (const [proof, why] of refused) {
      const verdict = proofVerdict(proof)
      expect([proof, verdict.ok, why.length > 0]).toEqual([proof, false, true])
      if (!verdict.ok) expect(verdict.reason.length).toBeGreaterThan(10)
    }
  })

  test("the boolean and the verdict cannot disagree", () => {
    for (const proof of [...accepted, ...refused.map(([proof]) => proof)]) {
      expect(proofIsSubstantive(proof)).toBe(proofVerdict(proof).ok)
    }
  })
})

describe("derived debt", () => {
  const edit = (filePath: string) => ({ type: "tool", tool: "edit", state: { input: { filePath } } })
  const write = (filePath: string) => ({ type: "tool", tool: "write", state: { input: { filePath } } })
  const read = (filePath: string) => ({ type: "tool", tool: "read", state: { input: { filePath } } })
  const patch = (text: string) => ({ type: "tool", tool: "apply_patch", state: { input: { patchText: text } } })

  test("derives the written files from the tool calls, not from a claim", () => {
    const parts = [
      edit("/repo/src/a.ts"),
      write("/repo/b.md"),
      read("/repo/c.ts"),
      edit("/repo/src/a.ts"),
      patch("*** Begin Patch\n*** Update File: /repo/d.ts\n@@\n-x\n+y\n*** End Patch"),
    ]
    expect(touchedFiles(parts)).toEqual(["/repo/src/a.ts", "/repo/b.md", "/repo/d.ts"])
  })

  test("a file is named by its path or its basename, never by a look-alike", () => {
    expect(namesFile("ran src/a.ts:12 and saw the guard", "/repo/src/a.ts")).toBe(true)
    expect(namesFile("read /repo/b.md at line 4", "/repo/b.md")).toBe(true)
    // A test file is not the file it tests: `a.test.ts` does not name `a.ts`.
    expect(namesFile("bun test src/a.test.ts → exit 0", "/repo/src/a.ts")).toBe(false)
    expect(namesFile("the file was fine", "/repo/zz.ts")).toBe(false)
    expect(namesFile("bun test → exit 0", "/repo/a.ts")).toBe(false)
  })

  test("counts a file as accounted for only through a valid proof", () => {
    const parts = [edit("/repo/src/a.ts"), write("/repo/b.md")]
    expect(unaccountedFiles(parts, [{ proof: "ran src/a.ts:12 and saw the guard" }])).toEqual(["/repo/b.md"])
    expect(
      unaccountedFiles(parts, [
        { proof: "ran src/a.ts:12 and saw the guard" },
        { proof: "b.md:4 the heading is present" },
      ]),
    ).toEqual([])
    // An invalid proof naming the file changes nothing: the assertion does not count.
    expect(unaccountedFiles(parts, [{ proof: "b.md was verified and everything is fine" }])).toEqual([
      "/repo/src/a.ts",
      "/repo/b.md",
    ])
  })

  test("an objective that wrote nothing owes nothing", () => {
    expect(unaccountedFiles([read("/repo/a.ts")], [])).toEqual([])
  })
})

describe("residual and out_of_scope are terminal", () => {
  test("a scope decision is recorded with a written justification", () => {
    const residual = mergeGoalFindings([open], [{ ...open, status: "residual", evidence: ["décision: hors périmètre de cette passe"] }], 10)
    expect(residual[0]?.status).toBe("residual")
    const outOfScope = mergeGoalFindings([open], [{ ...open, status: "out_of_scope", evidence: ["portail externe, hors lot"] }], 10)
    expect(outOfScope[0]?.status).toBe("out_of_scope")
  })

  test("without a justification the status does not change", () => {
    expect(mergeGoalFindings([open], [{ ...open, status: "residual", evidence: [] }], 10)[0]?.status).toBe("open")
    expect(mergeGoalFindings([open], [{ ...open, status: "out_of_scope", evidence: [] }], 10)[0]?.status).toBe("open")
  })
})

describe("proof verdict accepts a path with a directory", () => {
  test("a cited document is re-observable", () => {
    for (const proof of [
      "docs/architecture/headless-sessions/01-BESOIN.md",
      "packages/opencode/src/tool/goal-contract.ts",
      "voir docs/architecture/headless-sessions/02-ARCHITECTURE.md",
    ])
      expect([proof, proofVerdict(proof).ok]).toEqual([proof, true])
  })

  test("a lone filename inside an approval sentence is still refused", () => {
    expect(proofVerdict("b.md was verified and everything is fine").ok).toBe(false)
    expect(proofVerdict("tests pass").ok).toBe(false)
  })
})
