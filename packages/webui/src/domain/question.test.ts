import { describe, expect, test } from "vitest"
import type { QuestionInfo } from "./stream"
import {
  answeredCount,
  answersFor,
  answerState,
  focusRow,
  isConfirmTab,
  isSingle,
  moveRow,
  moveTab,
  offersCustom,
  onCustomRow,
  pick,
  toggle,
} from "./question"

/**
 * La logique de réponse aux questions, reprise du TUI (2026-11-11).
 *
 * Ce que ces tests tiennent, et que la carte précédente ratait : un choix unique **répond** (il n'y a
 * pas d'étape de validation à trouver), une réponse libre compte comme les autres, et l'envoi n'est
 * possible que si **toutes** les questions ont une réponse.
 */
const one = (over: Partial<QuestionInfo> = {}): QuestionInfo => ({
  question: "Quelle cible ?",
  header: "Cible",
  options: [{ label: "web" }, { label: "mobile" }],
  multiple: false,
  ...over,
})

describe("isSingle", () => {
  test("une question à choix unique n'a pas d'onglets", () => {
    expect(isSingle([one()])).toBe(true)
  })

  test("une question à choix multiple garde l'étape de validation", () => {
    expect(isSingle([one({ multiple: true })])).toBe(false)
  })

  test("deux questions ne sont jamais « single »", () => {
    expect(isSingle([one(), one()])).toBe(false)
  })
})

describe("sélection", () => {
  test("choisir remplace la réponse d'une question", () => {
    const state = pick(answerState([one()]), 0, ["mobile"])
    expect(state.answers[0]).toEqual(["mobile"])
  })

  test("basculer ajoute puis retire, sans toucher aux autres questions", () => {
    const state = answerState([one({ multiple: true }), one()])
    const added = toggle(state, 0, "web")
    expect(added.answers[0]).toEqual(["web"])
    expect(added.answers[1]).toEqual([])
    expect(toggle(added, 0, "web").answers[0]).toEqual([])
  })

  test("la réponse libre est enregistrée à part tant qu'elle n'est pas validée", () => {
    const state = pick(answerState([one()]), 0, ["autre"], "ma réponse")
    expect(state.custom[0]).toBe("ma réponse")
  })
})

describe("lignes et onglets", () => {
  test("la dernière ligne est la réponse libre quand elle est permise", () => {
    const state = focusRow(answerState([one()]), 2)
    expect(onCustomRow(one(), state)).toBe(true)
  })

  test("une question qui refuse la réponse libre n'a pas cette ligne", () => {
    const refused = one({ custom: false })
    expect(offersCustom(refused)).toBe(false)
    expect(onCustomRow(refused, focusRow(answerState([refused]), 2))).toBe(false)
  })

  test("le déplacement aux flèches boucle sur toutes les lignes", () => {
    const state = answerState([one()])
    expect(moveRow(one(), state, -1).selected).toBe(2)
    expect(moveRow(one(), state, 1).selected).toBe(1)
  })

  test("les onglets bouclent et incluent la revue", () => {
    const questions = [one(), one()]
    const state = answerState(questions)
    expect(moveTab(questions, state, -1).tab).toBe(2)
    expect(isConfirmTab(questions, { ...state, tab: 2 })).toBe(true)
    expect(isConfirmTab(questions, { ...state, tab: 0 })).toBe(false)
  })
})

describe("envoi", () => {
  test("aucune réponse tant qu'une question est vide", () => {
    const questions = [one(), one()]
    expect(answersFor(questions, answerState(questions))).toBeUndefined()
    const half = pick(answerState(questions), 0, ["web"])
    expect(answersFor(questions, half)).toBeUndefined()
  })

  test("toutes répondues : la forme du serveur est un tableau par question", () => {
    const questions = [one(), one({ multiple: true })]
    let state = answerState(questions)
    state = pick(state, 0, ["web"])
    state = pick(state, 1, ["a", "b"])
    expect(answersFor(questions, state)).toEqual([["web"], ["a", "b"]])
    expect(answeredCount(state)).toBe(2)
  })
})
