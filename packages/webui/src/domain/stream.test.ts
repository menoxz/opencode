import { describe, expect, test } from "vitest"
import { applyEvent, withHistory, type ChatState } from "./stream"

/**
 * Les **deltas** du flux, et le défaut qui a coûté une session de diagnostic (2026-11-08).
 *
 * Constat à l'écran : le bloc de raisonnement n'apparaissait qu'au moment où un outil démarrait, et
 * déjà complet — donc rien pendant que le modèle réfléchissait. Cause relevée dans cette réduction :
 * elle n'appliquait les deltas qu'aux parties `text`, alors que le serveur publie aussi les deltas de
 * raisonnement (`processor.ts:472`, `updatePartDelta` sur la partie de raisonnement). Chaque delta de
 * raisonnement était donc jeté, et la partie ne se remplissait qu'à son `part.updated` final.
 */
const state = (parts: unknown[]): ChatState =>
  ({
    sessionId: "ses_1",
    connected: true,
    status: "busy",
    order: ["msg_1"],
    messages: { msg_1: { id: "msg_1", role: "assistant", parts } },
    permissions: [],
    questions: [],
  }) as unknown as ChatState

const delta = (partID: string, text: string) =>
  ({ type: "delta", sessionID: "ses_1", messageID: "msg_1", partID, delta: text }) as const

describe("applyEvent — deltas", () => {
  test("un delta de raisonnement remplit la partie", () => {
    const start = state([{ kind: "reasoning", id: "prt_1", text: "je " }])
    const next = applyEvent(start, delta("prt_1", "réfléchis"))
    expect(next.messages.msg_1.parts[0]).toMatchObject({ kind: "reasoning", text: "je réfléchis" })
  })

  test("un delta de texte remplit la partie texte", () => {
    const start = state([{ kind: "text", id: "prt_2", text: "bon" }])
    const next = applyEvent(start, delta("prt_2", "jour"))
    expect(next.messages.msg_1.parts[0]).toMatchObject({ kind: "text", text: "bonjour" })
  })

  test("un delta d'une autre session est ignoré", () => {
    const start = state([{ kind: "reasoning", id: "prt_1", text: "" }])
    const foreign = { ...delta("prt_1", "x"), sessionID: "ses_2" } as const
    expect(applyEvent(start, foreign)).toBe(start)
  })

  test("un delta sur une partie inconnue ne casse rien", () => {
    const start = state([{ kind: "reasoning", id: "prt_1", text: "a" }])
    const next = applyEvent(start, delta("prt_9", "b"))
    expect(next.messages.msg_1.parts[0]).toMatchObject({ text: "a" })
  })
})

/**
 * Défaut signalé le 2026-11-11 : « le modèle affiché n'est pas celui de la session ». `putMessage`
 * reconstruisait le message avec cinq champs et jetait `agent`/`model`, que seul l'historique porte —
 * le compositeur retombait donc sur les valeurs par défaut du serveur. Ce test tient le maillon.
 */
describe("putMessage — métadonnées de session", () => {
  test("agent et modèle survivent à l'hydratation", () => {
    const empty = {
      sessionId: "ses_1",
      connected: true,
      status: "idle",
      order: [],
      messages: {},
      permissions: [],
      questions: [],
    } as unknown as ChatState

    const next = withHistory(empty, [
      {
        id: "msg_1",
        role: "user",
        parts: [],
        agent: "build",
        model: { providerID: "opencode-go", modelID: "deepseek-v4.1-flash", variant: "high" },
      },
    ])

    expect(next.messages.msg_1).toMatchObject({
      agent: "build",
      model: { providerID: "opencode-go", modelID: "deepseek-v4.1-flash", variant: "high" },
    })
  })
})
