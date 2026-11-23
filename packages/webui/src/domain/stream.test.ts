import { describe, expect, test } from "vitest"
import { applyEvent, emptyChatState, toStreamEvent, withHistory, withInterrupted, withRevert, type ChatState } from "./stream"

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

/**
 * D-0036 — la fin du tour doit **atteindre** le store.
 *
 * Défaut mesuré en QA (F-QA-30) : `Working for 1m 42s` restait affiché 92 s après `time.completed`.
 * Le serveur publie `time.completed`, `toStreamEvent` l'extrait (`completed`), et la réduction
 * `case "message"` reconstruisait le message avec cinq champs en le **jetant** — `putMessage` le
 * conservait pourtant (`colle`). Le test passe par la chaîne réelle, jamais par un état fabriqué :
 * un message fabriqué avec `completed` aurait été vert avant le correctif.
 */
describe("D-0036 — la fin du tour atteint le store", () => {
  const updated = (time: Record<string, number>, summary = false) =>
    toStreamEvent({
      type: "message.updated",
      properties: {
        sessionID: "ses_1",
        info: { id: "msg_1", role: "assistant", time, ...(summary ? { summary: true } : {}) },
      },
    })

  test("AC-1 completed et compaction traversent message.updated jusqu'au message réduit", () => {
    const next = applyEvent(emptyChatState("ses_1"), updated({ created: 1_000, completed: 9_000 }, true))

    expect(next.messages.msg_1.completed).toBe(9_000)
    expect(next.messages.msg_1.compaction).toBe(true)
  })

  test("AC-1 un message.updated tardif sans completed n'efface pas la valeur déjà posée", () => {
    const once = applyEvent(emptyChatState("ses_1"), updated({ created: 1_000, completed: 9_000 }))
    const later = applyEvent(once, updated({ created: 1_000 }))

    expect(later.messages.msg_1.completed).toBe(9_000)
  })
})

/**
 * L'état de reprise (ADR-017 §H L4, `AC-11` / `Q1`-b) : deux champs et deux poseurs purs.
 *
 * Ce que ces tests tiennent, et pourquoi chacun existe : une valeur vide ne désigne rien (un `"  "`
 * posé tel quel deviendrait un point de reprise qui n'existe pas), la pose **ne mute pas** l'état
 * précédent (l'écran lit les deux pendant la transition), et un état vide ne prétend pas porter un
 * point de reprise — c'est ce qui distingue « rien à reprendre » de « reprise au début du fil ».
 */
describe("état de reprise", () => {
  test("emptyChatState ne porte ni revert ni interruptedAt", () => {
    const state = emptyChatState("ses_1")
    expect("revert" in state).toBe(false)
    expect("interruptedAt" in state).toBe(false)
    expect(state.revert).toBeUndefined()
    expect(state.interruptedAt).toBeUndefined()
  })

  test("withRevert rend un état neuf sans muter l'ancien", () => {
    const before = emptyChatState("ses_1")
    const after = withRevert(before, { messageID: "msg_2", partID: "prt_3" })

    expect(after).not.toBe(before)
    expect(after.revert).toEqual({ messageID: "msg_2", partID: "prt_3" })
    expect(before.revert).toBeUndefined()
  })

  test("withRevert d'un point identique rend le même état", () => {
    const once = withRevert(emptyChatState("ses_1"), { messageID: "msg_2" })
    expect(withRevert(once, { messageID: "msg_2" })).toBe(once)
  })

  test("withRevert sans point efface le marqueur", () => {
    const marked = withRevert(emptyChatState("ses_1"), { messageID: "msg_2" })
    expect(withRevert(marked).revert).toBeUndefined()
  })

  test("withRevert ignore un message vide ou fait d'espaces", () => {
    const state = emptyChatState("ses_1")
    expect(withRevert(state, { messageID: "   " })).toBe(state)
    expect(withRevert(state, { messageID: "" }).revert).toBeUndefined()
  })

  test("withRevert omet un partID vide", () => {
    const after = withRevert(emptyChatState("ses_1"), { messageID: "msg_2", partID: "  " })
    expect(after.revert).toEqual({ messageID: "msg_2" })
  })

  test("withInterrupted pose puis efface le message interrompu", () => {
    const before = emptyChatState("ses_1")
    const after = withInterrupted(before, "msg_2")

    expect(after).not.toBe(before)
    expect(after.interruptedAt).toBe("msg_2")
    expect(before.interruptedAt).toBeUndefined()
    expect(withInterrupted(after).interruptedAt).toBeUndefined()
  })

  test("withInterrupted ignore une valeur vide", () => {
    const state = emptyChatState("ses_1")
    expect(withInterrupted(state, "  ")).toBe(state)
  })
})
