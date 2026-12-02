import { describe, expect, test } from "bun:test"
import { leanPart } from "../../src/session/lean-parts"

const bash = (metadata: Record<string, unknown>, output = "ok") =>
  ({
    type: "tool",
    tool: "bash",
    state: {
      status: "completed",
      input: { command: "Get-ChildItem" },
      output,
      metadata,
    },
  }) as never

describe("lean-parts: ce que la TUI affiche survit a la projection", () => {
  test("la sortie bash reste lisible : sans metadata.output, Shell retombe sur la commande brute", () => {
    const part = leanPart(bash({ output: "fichier1\nfichier2", snapshot: "x".repeat(50_000) })) as never as {
      state: { metadata: Record<string, unknown> }
    }
    expect(part.state.metadata.output).toBe("fichier1\nfichier2")
    // Le poids invisible, lui, disparait toujours.
    expect(part.state.metadata.snapshot).toBeUndefined()
  })

  test("une sortie geante est bornee, pas supprimee", () => {
    const big = "a".repeat(20_000)
    const part = leanPart(bash({ output: big })) as never as { state: { metadata: Record<string, unknown> } }
    const kept = part.state.metadata.output as string
    expect(kept.length).toBeLessThan(big.length)
    expect(kept).toContain("tronqué")
  })

  test("les diagnostics d'ecriture restent attaches, bornes", () => {
    const part = leanPart({
      type: "tool",
      tool: "write",
      state: {
        status: "completed",
        input: { filePath: "a.ts" },
        output: "ok",
        metadata: {
          diagnostics: Array.from({ length: 120 }, (_, index) => ({ message: "m".repeat(2_000), severity: 1, index })),
        },
      },
    } as never) as never as { state: { metadata: { diagnostics?: Array<{ message: string }> } } }
    expect(part.state.metadata.diagnostics?.length).toBe(50)
    expect(part.state.metadata.diagnostics?.[0]?.message.length).toBeLessThan(2_000)
  })

  test("le diff d'edition reste present et borne", () => {
    const part = leanPart({
      type: "tool",
      tool: "edit",
      state: { status: "completed", input: {}, output: "ok", metadata: { diff: "d".repeat(20_000) } },
    } as never) as never as { state: { metadata: { diff?: string } } }
    expect(part.state.metadata.diff).toBeDefined()
    expect((part.state.metadata.diff as string).length).toBeLessThan(20_000)
  })

  test("les compteurs et identifiants des outils restent lisibles", () => {
    const part = leanPart({
      type: "tool",
      tool: "grep",
      state: { status: "completed", input: {}, output: "ok", metadata: { matches: 12, loaded: 3, count: 2 } },
    } as never) as never as { state: { metadata: Record<string, unknown> } }
    expect(part.state.metadata.matches).toBe(12)
    expect(part.state.metadata.loaded).toBe(3)
    expect(part.state.metadata.count).toBe(2)
  })
})
