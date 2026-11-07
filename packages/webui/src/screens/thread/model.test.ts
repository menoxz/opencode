import { describe, expect, test } from "vitest"
import { hasInternalWord, threadCopy } from "./model"

/**
 * La copie du fil est une règle vérifiable : aucun mot du harnais ne doit atteindre l'écran. C'est le
 * même garde que celui de l'accueil, appliqué au fil — sans lui, un libellé interne revient au premier
 * remaniement.
 */
describe("threadCopy", () => {
  const copy = threadCopy()

  test("aucun libellé ne contient un mot interne", () => {
    const labels = [
      copy.send,
      copy.placeholder,
      copy.sending,
      copy.emptyTitle,
      copy.emptyBody,
      copy.back,
      copy.refresh,
      copy.steps(1),
      copy.steps(4),
    ]
    expect(labels.filter(hasInternalWord)).toEqual([])
  })

  test("le compte d'étapes s'accorde", () => {
    expect(copy.steps(1)).toBe("1 step")
    expect(copy.steps(3)).toBe("3 steps")
  })
})

describe("hasInternalWord", () => {
  test("mord sur un mot entier, pas sur un préfixe", () => {
    expect(hasInternalWord("the transport layer")).toBe(true)
    expect(hasInternalWord("particularité")).toBe(false)
  })
})
