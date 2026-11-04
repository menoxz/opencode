import { describe, expect, test } from "vitest"
import { hasInternalWord, welcomeCopy } from "./model"

/**
 * La copie de l'écran d'accueil est une **règle**, pas une décoration : c'est ici qu'on empêche le
 * retour du vocabulaire interne à l'écran.
 *
 * Deux libellés depuis le 2026-11-04 : un titre et une phrase. L'écran ne raconte plus ce qu'est une
 * session (« Start a session », puis trois lignes d'explication) — il propose d'écrire.
 */
describe("welcomeCopy", () => {
  const copy = welcomeCopy()

  test("aucun mot du harnais dans les deux libellés", () => {
    expect([copy.title, copy.hint].filter(hasInternalWord)).toEqual([])
  })

  test("les deux libellés existent et ne sont pas vides", () => {
    expect([copy.title, copy.hint].every((value) => value.trim().length > 0)).toBe(true)
  })

  test("la phrase tient en une ligne : au-delà, ce n'est plus une accroche", () => {
    expect(copy.hint.length).toBeLessThanOrEqual(140)
  })
})

describe("hasInternalWord", () => {
  test("reconnaît un mot interne, quelle que soit la casse", () => {
    expect(hasInternalWord("The Busy state")).toBe(true)
    expect(hasInternalWord("webui")).toBe(true)
    expect(hasInternalWord("a TOKENS count")).toBe(true)
  })

  test("ne mord pas sur un mot qui le contient", () => {
    expect(hasInternalWord("particularité")).toBe(false)
    expect(hasInternalWord("tokenize")).toBe(false)
  })
})
