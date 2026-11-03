import { describe, expect, test } from "vitest"
import { hasInternalWord, welcomeCopy } from "./model"

/**
 * La copie de l'écran d'accueil est une **règle**, pas une décoration : c'est ici qu'on empêche le
 * retour du vocabulaire interne à l'écran.
 */
describe("welcomeCopy", () => {
  const copy = welcomeCopy()

  test("aucun mot du harnais dans les quatre libellés", () => {
    const all = [copy.title, copy.body, copy.primary, copy.secondary]
    expect(all.filter(hasInternalWord)).toEqual([])
  })

  test("les quatre libellés existent et ne sont pas vides", () => {
    expect([copy.title, copy.body, copy.primary, copy.secondary].every((value) => value.trim().length > 0)).toBe(true)
  })

  test("l'action principale s'appelle comme celle du rail : c'est le même geste", () => {
    expect(copy.primary.toLowerCase()).toBe("new session")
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
    expect(hasInternalWord("a busy bee")).toBe(true)
  })

  test("un texte sans mot interne passe", () => {
    expect(hasInternalWord("Start a session inside a project folder.")).toBe(false)
  })
})
