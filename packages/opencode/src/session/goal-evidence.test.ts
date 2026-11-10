import { describe, expect, test } from "bun:test"
import { mergeGoalFindings, proofIsSubstantive, proofVerdict, type GoalFinding } from "./goal-evidence"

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
