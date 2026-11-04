import { describe, expect, test } from "vitest"
import { hasInternalWord, welcomeCopy } from "./model"

/**
 * La copie de l'écran d'accueil est une **règle**, pas une décoration : c'est ici qu'on empêche le
 * retour du vocabulaire interne à l'écran.
 *
 * Deux libellés depuis le 2026-11-04 : un titre et le texte d'invite du champ. L'écran ne raconte plus ce
 * qu'est une session — il propose d'écrire, et dit `@` et `/` à l'endroit où ils servent.
 */
describe("welcomeCopy", () => {
  const copy = welcomeCopy()

  test("aucun mot du harnais dans les deux libellés", () => {
    expect([copy.title, copy.placeholder].filter(hasInternalWord)).toEqual([])
  })

  test("les deux libellés existent et ne sont pas vides", () => {
    expect([copy.title, copy.placeholder].every((value) => value.trim().length > 0)).toBe(true)
  })

  test("l'invite tient dans le champ : au-delà, elle est coupée par le navigateur", () => {
    expect(copy.placeholder.length).toBeLessThanOrEqual(120)
  })

  test("l'invite dit les deux déclencheurs, sinon ils ne se découvrent pas", () => {
    expect(copy.placeholder).toContain("/")
    expect(copy.placeholder).toContain("@")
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
