import { describe, expect, test } from "bun:test"
import { leanDiffs } from "@/session/lean-diff"

describe("leanDiffs", () => {
  test("retire le patch et garde le fichier et les statistiques", () => {
    const diffs = [
      {
        file: "projects/MDCCQ/DCL/STATUS.md",
        patch: "Index: STATUS.md\n" + "x".repeat(4096),
        additions: 12,
        deletions: 3,
        status: "modified" as const,
      },
    ]
    expect(leanDiffs(diffs)).toEqual([
      { file: "projects/MDCCQ/DCL/STATUS.md", additions: 12, deletions: 3, status: "modified" },
    ])
  })

  test("une charge de 11 fichiers ne pèse plus que quelques octets (cas mesuré : 6 Mo)", () => {
    const diffs = Array.from({ length: 11 }, (_, i) => ({
      file: `fichier-${i}.md`,
      patch: "y".repeat(545_000),
      additions: i,
      deletions: 0,
    }))
    const lean = leanDiffs(diffs)!
    expect(JSON.stringify(lean).length).toBeLessThan(1024)
  })

  test("laisse passer undefined et le tableau vide", () => {
    expect(leanDiffs(undefined)).toBeUndefined()
    expect(leanDiffs([])).toEqual([])
  })
})
