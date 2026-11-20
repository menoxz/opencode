import { describe, expect, test } from "bun:test"
import { formatGuardFiringsBlock } from "@/session/injection-format"
import { childTranscriptText, subagentReply } from "@/tool/task"

// Reproduit le retour « Guards fired · 2 tir(s) » reçu par l'orchestrateur à la place de la réponse :
// prompt.ts ajoute le bloc de gardes en DERNIÈRE part texte du message assistant (synthetic + ignored).
const reply: any = { type: "text", text: "SOUS-AGENT-OK" }
const guards: any = {
  type: "text",
  text: formatGuardFiringsBlock([
    { origin: "project", name: "render-check", reason: "since_last_tokens>=0 (0)" },
    { origin: "global", name: "agents-md-recall", reason: "step=1 (1)" },
  ]),
  synthetic: true,
  ignored: true,
  metadata: { injection: "guard" },
}

describe("subagentReply", () => {
  test("le bloc de gardes final n'écrase pas la réponse du sous-agent", () => {
    expect(guards.text.startsWith("Guards fired")).toBe(true)
    expect(subagentReply([reply, guards])).toBe("SOUS-AGENT-OK")
  })

  test("sans part réelle, rien plutôt que la trace", () => {
    expect(subagentReply([guards])).toBe("")
  })

  test("garde la dernière part réelle", () => {
    expect(subagentReply([{ type: "text", text: "a" } as any, reply])).toBe("SOUS-AGENT-OK")
  })

  test("la lecture de progression exclut aussi la trace", () => {
    const text = childTranscriptText([{ info: {}, parts: [reply, guards] } as any])
    expect(text).toBe("SOUS-AGENT-OK")
  })
})
