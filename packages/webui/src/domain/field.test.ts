import { describe, expect, it } from "vitest"
import { serializeField, splitField, textBefore } from "./field"

/**
 * Le champ de saisie est un document minimal : du texte et des pièces jointes. Ce qui compte ici, c'est
 * l'aller-retour — ce que l'utilisateur tape doit se relire exactement, sinon le message part avec une
 * pièce jointe en trop, ou sans celle qu'il croyait avoir jointe.
 */
describe("champ de saisie", () => {
  it("découpe texte et pièces jointes", () => {
    expect(splitField("voir [[photo.png]] ici")).toEqual([
      { kind: "text", text: "voir " },
      { kind: "attach", name: "photo.png" },
      { kind: "text", text: " ici" },
    ])
  })

  it("relit exactement ce qu'on a écrit", () => {
    const text = "compare [[a.png]] et [[b.pdf]]"
    expect(serializeField(splitField(text))).toBe(text)
  })

  it("deux pièces jointes voisines restent deux nœuds", () => {
    expect(splitField("[[a.png]][[b.png]]")).toEqual([
      { kind: "attach", name: "a.png" },
      { kind: "attach", name: "b.png" },
    ])
    expect(serializeField(splitField("[[a.png]][[b.png]]"))).toBe("[[a.png]][[b.png]]")
  })

  it("un crochet non fermé reste du texte", () => {
    expect(splitField("oublie [[a.png")).toEqual([{ kind: "text", text: "oublie [[a.png" }])
  })

  it("le texte avant le curseur sert aux déclencheurs @ et /", () => {
    const nodes = splitField("regarde [[a.png]] puis /com")
    // 17 = fin du jeton (8 de « regarde » + 9 de « [[a.png]] ») : c'est là que le curseur se trouve
    // après l'insertion d'une pièce jointe.
    expect(textBefore(nodes, 17)).toBe("regarde [[a.png]]")
    expect(textBefore(nodes, nodes.length > 0 ? serializeField(nodes).length : 0)).toContain("/com")
  })

  it("un champ vide ne rend aucun nœud", () => {
    expect(splitField("")).toEqual([])
    expect(serializeField([])).toBe("")
  })
})
