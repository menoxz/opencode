import { describe, expect, test } from "vitest"
import { defaultRailState, parseRailState, RAIL_STORAGE_KEY, serializeRailState } from "./persist"

/**
 * La persistance du rail. Les cas qui comptent sont les **déchets** : stockage corrompu, version
 * antérieure, champ du mauvais type. Un rail qui refuse de s'afficher à cause d'une clé illisible
 * serait une panne fabriquée par un cache — c'est ce que ces tests empêchent.
 */
describe("parseRailState", () => {
  test("vide ou absent : valeurs par défaut", () => {
    expect(parseRailState(undefined)).toEqual(defaultRailState())
    expect(parseRailState(null)).toEqual(defaultRailState())
    expect(parseRailState("")).toEqual(defaultRailState())
  })

  test("JSON invalide : valeurs par défaut, sans jeter", () => {
    expect(parseRailState("{ceci n'est pas du json")).toEqual(defaultRailState())
    expect(parseRailState("42")).toEqual(defaultRailState())
    expect(parseRailState("null")).toEqual(defaultRailState())
  })

  test("lit les trois champs", () => {
    expect(parseRailState('{"scope":"C:/jeanluc","open":["p1","p2"],"hidden":true}')).toEqual({
      scope: "C:/jeanluc",
      range: "all",
      open: ["p1", "p2"],
      closed: [],
      archived: [],
      added: [],
      hidden: true,
    })
  })

  test("lit les projets repliés explicitement", () => {
    expect(parseRailState('{"open":[],"closed":["p9"]}').closed).toEqual(["p9"])
  })

  test("lit les dossiers archivés, et jette les entrées inutilisables", () => {
    expect(parseRailState('{"archived":["c:/jeanluc/opencode-fork","",null,3]}').archived).toEqual(["c:/jeanluc/opencode-fork"])
  })

  test("ignore les champs du mauvais type au lieu de tout perdre", () => {
    expect(parseRailState('{"scope":42,"open":"p1","hidden":"yes"}')).toEqual(defaultRailState())
  })

  test("nettoie les entrées d'ouvertures", () => {
    expect(parseRailState('{"open":["a","",null,7,"b"]}').open).toEqual(["a", "b"])
  })

  test("une portée vide vaut absence de portée", () => {
    expect(parseRailState('{"scope":"   "}').scope).toBeUndefined()
  })

  test("borne le nombre d'ouvertures retenues", () => {
    const many = JSON.stringify({ open: Array.from({ length: 150 }, (_, index) => `p${index}`) })
    expect(parseRailState(many).open).toHaveLength(100)
  })
})

describe("serializeRailState", () => {
  test("aller-retour stable", () => {
    const state = { scope: "C:/x", range: "week" as const, open: ["p1"], closed: ["p2"], archived: ["c:/jeanluc/boutik"], added: ["C:/jeanluc/neuf"], hidden: false }
    expect(parseRailState(serializeRailState(state))).toEqual(state)
  })

  test("la clé porte une version", () => {
    expect(RAIL_STORAGE_KEY).toMatch(/\.v1$/)
  })
})
