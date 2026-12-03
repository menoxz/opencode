import { describe, expect, test } from "bun:test"
import { leanPart } from "../../src/session/lean-parts"

const big = "x".repeat(20_000)

const tool = (state: Record<string, unknown>) =>
  ({ type: "tool", tool: "edit", state: { status: "completed", input: {}, output: "ok", ...state } }) as never

describe("lean-parts: la projection ne modifie pas ce que la TUI affiche", () => {
  test("la sortie bash est conservee telle quelle, sans marqueur de troncature", () => {
    const output = "fichier1\nfichier2\n" + big
    const part = leanPart(tool({ metadata: { output } })) as never as { state: { metadata: Record<string, unknown> } }
    expect(part.state.metadata.output).toBe(output)
    expect(part.state.metadata.output as string).not.toContain("tronqué")
  })

  test("le diff est conserve tel quel : un diff coupe n'est plus un diff", () => {
    const diff = "--- a/x\n+++ b/x\n@@ -1,3 +1,3 @@\n" + " context\n- old\n+ new\n".repeat(400)
    const part = leanPart(tool({ metadata: { diff } })) as never as { state: { metadata: Record<string, unknown> } }
    expect(part.state.metadata.diff).toBe(diff)
    expect(part.state.metadata.diff as string).not.toContain("tronqué")
  })

  test("tous les diagnostics restent attaches, sans coupe", () => {
    const diagnostics = Array.from({ length: 120 }, (_, index) => ({ message: "m".repeat(2_000), index }))
    const part = leanPart(tool({ metadata: { diagnostics } })) as never as {
      state: { metadata: { diagnostics?: Array<{ message: string }> } }
    }
    expect(part.state.metadata.diagnostics?.length).toBe(120)
    expect(part.state.metadata.diagnostics?.[0]?.message.length).toBe(2_000)
  })

  test("les compteurs et identifiants des outils restent lisibles", () => {
    const part = leanPart(tool({ metadata: { matches: 12, loaded: 3, count: 2, sessionId: "ses_x" } })) as never as {
      state: { metadata: Record<string, unknown> }
    }
    expect(part.state.metadata.matches).toBe(12)
    expect(part.state.metadata.loaded).toBe(3)
    expect(part.state.metadata.count).toBe(2)
    expect(part.state.metadata.sessionId).toBe("ses_x")
  })

  test("les metadonnees invisibles (snapshot, gros fichiers) disparaissent toujours", () => {
    const part = leanPart(tool({ metadata: { output: "ok", snapshot: big, files: [] } })) as never as {
      state: { metadata: Record<string, unknown> }
    }
    expect(part.state.metadata.snapshot).toBeUndefined()
  })
})
