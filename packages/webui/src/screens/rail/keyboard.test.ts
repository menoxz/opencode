import { describe, expect, test } from "vitest"
import { isNavKey, nextIndex, tabbableIndex } from "./keyboard"

/**
 * La navigation au clavier du rail. Ces cas sont ceux qui rendent un rail de 25 lignes utilisable :
 * une seule entrée de tabulation, des flèches bornées, et une touche inconnue qui ne vole rien.
 */
describe("isNavKey", () => {
  test("reconnaît les six touches de déplacement", () => {
    for (const key of ["ArrowDown", "ArrowUp", "Home", "End", "PageDown", "PageUp"] as const) {
      expect(isNavKey(key)).toBe(true)
    }
  })

  test("laisse passer le reste", () => {
    expect(isNavKey("Enter")).toBe(false)
    expect(isNavKey("Tab")).toBe(false)
    expect(isNavKey("a")).toBe(false)
  })
})

describe("nextIndex", () => {
  test("descend et remonte d'un cran", () => {
    expect(nextIndex(0, 5, "ArrowDown")).toBe(1)
    expect(nextIndex(3, 5, "ArrowUp")).toBe(2)
  })

  test("les bornes ne bouclent pas", () => {
    expect(nextIndex(4, 5, "ArrowDown")).toBe(4)
    expect(nextIndex(0, 5, "ArrowUp")).toBe(0)
  })

  test("Home et End", () => {
    expect(nextIndex(3, 5, "Home")).toBe(0)
    expect(nextIndex(1, 5, "End")).toBe(4)
  })

  test("sans focus, la première flèche entre dans la liste", () => {
    expect(nextIndex(-1, 5, "ArrowDown")).toBe(0)
    expect(nextIndex(-1, 5, "ArrowUp")).toBe(0)
  })

  test("les pages avancent de cinq par défaut", () => {
    expect(nextIndex(0, 20, "PageDown")).toBe(5)
    expect(nextIndex(10, 20, "PageUp")).toBe(5)
    expect(nextIndex(18, 20, "PageDown")).toBe(19)
  })

  test("une liste vide ne rend aucun index", () => {
    expect(nextIndex(0, 0, "ArrowDown")).toBeUndefined()
  })
})

describe("tabbableIndex", () => {
  test("le focus courant reste tabulable", () => {
    expect(tabbableIndex(2, 5)).toBe(2)
  })

  test("hors bornes ou sans focus, c'est le premier", () => {
    expect(tabbableIndex(-1, 5)).toBe(0)
    expect(tabbableIndex(9, 5)).toBe(0)
  })

  test("liste vide : aucun arrêt de tabulation", () => {
    expect(tabbableIndex(0, 0)).toBe(-1)
  })
})
