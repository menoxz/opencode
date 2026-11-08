import { describe, expect, test } from "vitest"
import { NO_RECALL, newer, older, promptHistory } from "./history"

/**
 * Le rappel des prompts précédents (demande du 2026-11-08).
 *
 * Ce qui est verrouillé : le **brouillon survit** à l'exploration de l'historique, et la navigation ne
 * déborde jamais — deux défauts qui font perdre une saisie et qu'on ne voit qu'en écrivant pour de bon.
 */
const HISTORY = ["premier", "deuxième", "troisième"]

describe("older", () => {
  test("le premier ↑ rend le prompt le plus récent et garde le brouillon", () => {
    const first = older(NO_RECALL, HISTORY, "je suis en train d'écrire")
    expect(first.text).toBe("troisième")
    expect(first.state).toEqual({ index: 0, draft: "je suis en train d'écrire" })
  })

  test("les ↑ suivants remontent, sans écraser le brouillon", () => {
    const first = older(NO_RECALL, HISTORY, "brouillon")
    const second = older(first.state, HISTORY, first.text)
    const third = older(second.state, HISTORY, second.text)
    expect(second.text).toBe("deuxième")
    expect(third.text).toBe("premier")
    expect(third.state.draft).toBe("brouillon")
  })

  test("au plus ancien, un ↑ de plus ne change rien", () => {
    let state = older(NO_RECALL, HISTORY, "").state
    let text = "premier"
    for (let i = 0; i < 5; i++) {
      const step = older(state, HISTORY, text)
      state = step.state
      text = step.text
    }
    expect(text).toBe("premier")
    expect(state.index).toBe(HISTORY.length - 1)
  })

  test("un historique vide laisse le champ tel quel", () => {
    expect(older(NO_RECALL, [], "texte").text).toBe("texte")
  })
})

describe("newer", () => {
  test("↓ redescend l'historique puis rend le brouillon", () => {
    // Deux ↑ depuis le brouillon : on est sur le deuxième prompt le plus récent.
    const up = older(older(NO_RECALL, HISTORY, "brouillon").state, HISTORY, "troisième")
    expect(up.text).toBe("deuxième")
    const down = newer(up.state, HISTORY, up.text)
    expect(down.text).toBe("troisième")
    const draft = newer(down.state, HISTORY, down.text)
    expect(draft.text).toBe("brouillon")
    expect(draft.state).toEqual(NO_RECALL)
  })

  test("↓ sans rappel en cours ne fait rien", () => {
    expect(newer(NO_RECALL, HISTORY, "texte").text).toBe("")
    expect(newer(NO_RECALL, HISTORY, "texte").state).toEqual(NO_RECALL)
  })
})

describe("promptHistory", () => {
  test("garde l'ordre et écarte les textes vides", () => {
    expect(promptHistory(["un", "  ", "deux"])).toEqual(["un", "deux"])
  })

  test("rogne les espaces autour du prompt", () => {
    expect(promptHistory(["  bonjour  "])).toEqual(["bonjour"])
  })
})
