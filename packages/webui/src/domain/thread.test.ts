import { describe, expect, test } from "vitest"
import { lastIsAssistant, threadTurns } from "./thread"
import type { ApiMessage } from "../transport/session"

/**
 * La projection du fil. Le cas qui a motivé ces tests est mesuré : le dernier message d'une session
 * réelle porte **14 parties**, dont un raisonnement de 1 800 mots pour deux paragraphes de réponse.
 * Afficher tout doublerait la longueur du fil sans rien ajouter à la décision.
 */
const message = (role: "user" | "assistant", parts: Array<{ type: string; text?: string }>, created = 1): ApiMessage => ({
  info: { id: `msg-${role}-${created}`, role, time: { created } },
  parts,
})

describe("threadTurns", () => {
  test("garde le texte, dans l'ordre, avec le rôle", () => {
    const turns = threadTurns([
      message("user", [{ type: "text", text: "bonjour" }], 1),
      message("assistant", [{ type: "text", text: "voici" }], 2),
    ])
    expect(turns.map((turn) => [turn.role, turn.text])).toEqual([
      ["user", "bonjour"],
      ["assistant", "voici"],
    ])
  })

  test("le raisonnement n'est pas affiché", () => {
    const turns = threadTurns([
      message("assistant", [
        { type: "reasoning", text: "je réfléchis longuement" },
        { type: "text", text: "la réponse" },
      ]),
    ])
    expect(turns).toHaveLength(1)
    expect(turns[0].text).toBe("la réponse")
  })

  test("les appels d'outils sont comptés, pas déroulés", () => {
    const turns = threadTurns([
      message("assistant", [
        { type: "tool", text: "bash" },
        { type: "tool", text: "read" },
        { type: "text", text: "fait" },
      ]),
    ])
    expect(turns[0].tools).toBe(2)
    expect(turns[0].text).toBe("fait")
  })

  test("un tour sans texte mais avec des outils reste : l'action a eu lieu", () => {
    const turns = threadTurns([message("assistant", [{ type: "tool" }])])
    expect(turns).toHaveLength(1)
    expect(turns[0].text).toBe("")
    expect(turns[0].tools).toBe(1)
  })

  test("un tour sans texte ni outil disparaît", () => {
    expect(threadTurns([message("assistant", [{ type: "step-start" }])])).toEqual([])
  })

  test("plusieurs textes dans un message sont joints", () => {
    const turns = threadTurns([
      message("assistant", [
        { type: "text", text: "premier" },
        { type: "text", text: "second" },
      ]),
    ])
    expect(turns[0].text).toBe("premier\n\nsecond")
  })

  test("les textes vides ne produisent pas de ligne", () => {
    expect(threadTurns([message("user", [{ type: "text", text: "   " }])])).toEqual([])
  })

  test("un horodatage manquant donne 0, jamais NaN", () => {
    const turns = threadTurns([{ info: { id: "a", role: "user" }, parts: [{ type: "text", text: "x" }] }])
    expect(turns[0].at).toBe(0)
  })
})

describe("lastIsAssistant", () => {
  test("vrai quand la dernière ligne est une réponse", () => {
    const turns = threadTurns([
      message("user", [{ type: "text", text: "q" }]),
      message("assistant", [{ type: "text", text: "r" }]),
    ])
    expect(lastIsAssistant(turns)).toBe(true)
  })

  test("faux sur un fil vide ou qui finit par l'utilisateur", () => {
    expect(lastIsAssistant([])).toBe(false)
    expect(lastIsAssistant(threadTurns([message("user", [{ type: "text", text: "q" }])]))).toBe(false)
  })
})
