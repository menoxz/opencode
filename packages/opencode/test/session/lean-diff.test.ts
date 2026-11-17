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

describe("leanSessionDiffs", () => {
  test("caps per-file and total patch volume, marking the cut", async () => {
    const { leanSessionDiffs } = await import("@/session/lean-diff")
    const big = "x".repeat(500) + "\n" + "y".repeat(5_000)
    const diffs = [
      { file: "a.ts", additions: 3, deletions: 1, status: "modified" as const, patch: big },
      { file: "b.ts", additions: 2, deletions: 0, status: "added" as const, patch: big },
      { file: "c.ts", additions: 1, deletions: 1, status: "modified" as const },
    ]
    const out = leanSessionDiffs(diffs, { fileBudget: 600, totalBudget: 900 })!
    expect(out).toHaveLength(3)
    expect(out[0]!.file).toBe("a.ts")
    expect(out[0]!.patch!.length).toBeLessThanOrEqual(600)
    expect(out[0]).toMatchObject({ truncated: true, additions: 3, deletions: 1 })
    expect(out[0]!.patch).toContain("diff tronqué")
    expect(out[1]!.patch === undefined || out[1]!.patch.length < 600).toBe(true)
    expect(out[2]).toEqual({ file: "c.ts", additions: 1, deletions: 1, status: "modified" })
  })

  test("returns undefined for an absent diff and keeps small ones intact", async () => {
    const { leanSessionDiffs } = await import("@/session/lean-diff")
    expect(leanSessionDiffs(undefined)).toBeUndefined()
    const small = [{ file: "x.ts", additions: 1, deletions: 0, patch: "diff --git a/x b/x\n" }]
    expect(leanSessionDiffs(small)?.[0]).toEqual(small[0] as never)
  })
})

describe("leanParts", () => {
  test("drops tool metadata, clips big outputs and inputs", async () => {
    const { leanParts } = await import("@/session/lean-parts")
    const big = "x".repeat(20_000)
    const parts = [
      {
        type: "tool",
        tool: "read",
        state: { status: "completed", input: { filePath: "a", content: big }, output: big, metadata: { big } },
      },
      { type: "reasoning", text: big },
      { type: "text", text: "court" },
    ] as never
    const out = leanParts(parts) as unknown as Array<Record<string, unknown>>
    const tool = out[0] as { state: { metadata?: unknown; output: string; input: { content: string } } }
    expect(tool.state.metadata).toEqual({})
    expect(tool.state.output.length).toBeLessThan(9_000)
    expect(tool.state.input.content.length).toBeLessThan(3_000)
    expect((out[1] as { text: string }).text.length).toBeLessThan(3_000)
    expect((out[2] as { text: string }).text).toBe("court")
  })
})
