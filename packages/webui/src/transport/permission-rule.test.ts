import { describe, expect, test } from "vitest"
import { normalizeRule, sameRule } from "./permission-rule"

/**
 * La normalisation d'une règle, testée sur ce qui peut mentir sans bruit : les deux formes que le
 * serveur rend pour la même règle — le raccourci scalaire et la table `{ "*": action }` — doivent
 * se comparer égales, sinon une écriture pourtant gardée est refusée (`not-persisted`) ou une ligne
 * de la feuille s'affiche sans valeur alors qu'elle en a une.
 */

describe("normalizeRule", () => {
  test("un scalaire est le joker `*`, sans motif nommé", () => {
    expect(normalizeRule("allow")).toEqual({ star: "allow", patterns: {} })
  })

  test("une table qui porte `*` rend l'action du joker et les motifs nommés", () => {
    expect(normalizeRule({ "*": "allow", "git push*": "ask", "rm *": "deny" })).toEqual({
      star: "allow",
      patterns: { "git push*": "ask", "rm *": "deny" },
    })
  })

  test("une table sans `*` ne rend que des motifs — aucune action effective inventée", () => {
    expect(normalizeRule({ "git push*": "ask" })).toEqual({ patterns: { "git push*": "ask" } })
  })

  test("une règle absente ne dit rien : ni joker, ni motif", () => {
    expect(normalizeRule(undefined)).toEqual({ patterns: {} })
  })

  test("le joker n'est jamais compté comme un motif", () => {
    expect(Object.keys(normalizeRule({ "*": "deny" }).patterns)).toEqual([])
  })
})

describe("sameRule", () => {
  test("le raccourci scalaire et `{ \"*\": action }` disent la même chose", () => {
    expect(sameRule("ask", { "*": "ask" })).toBe(true)
  })

  test("deux tables identiques disent la même chose, quel que soit l'ordre des motifs", () => {
    expect(sameRule({ "*": "allow", "git *": "ask", "rm *": "deny" }, { "rm *": "deny", "*": "allow", "git *": "ask" })).toBe(
      true,
    )
  })

  test("un joker différent n'est pas la même règle", () => {
    expect(sameRule("allow", "deny")).toBe(false)
    expect(sameRule({ "*": "allow" }, { "*": "deny" })).toBe(false)
    expect(sameRule(undefined, "ask")).toBe(false)
  })

  test("un motif différent n'est pas la même règle", () => {
    expect(sameRule({ "*": "allow", "git *": "ask" }, { "*": "allow", "git *": "deny" })).toBe(false)
    expect(sameRule({ "*": "allow", "git *": "ask" }, { "*": "allow" })).toBe(false)
    expect(sameRule({ "git *": "ask" }, { "git *": "ask", "rm *": "ask" })).toBe(false)
  })
})
