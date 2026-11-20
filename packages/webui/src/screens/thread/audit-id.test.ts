import { describe, expect, test } from "vitest"
import { auditId, auditLabel } from "./audit-id"

/**
 * Les identifiants **stables** d'une ligne (`AC-10`a, ADR-017 §H L1).
 *
 * Trois choses s'y décident, et aucune n'est cosmétique : un pas porte l'appel en plus, un
 * raisonnement n'en porte pas, et une partie incomplète est **refusée** plutôt que rendue avec des
 * attributs vides — un `data-part=""` ferait croire à un identifiant qui n'existe pas, et c'est
 * exactement ce qu'on vient chercher dans cette bulle.
 */
describe("auditId — la projection d'une partie", () => {
  test("un pas rend ses trois identifiants : message, partie, appel", () => {
    expect(auditId({ id: "prt_1", messageID: "msg_1", callID: "call_1" })).toEqual({
      messageID: "msg_1",
      partID: "prt_1",
      callID: "call_1",
    })
  })

  test("un raisonnement n'annonce aucun appel", () => {
    const id = auditId({ id: "prt_2", messageID: "msg_1" })
    expect(id).toEqual({ messageID: "msg_1", partID: "prt_2" })
    // La clé est **absente**, pas vide : `callID: undefined` se propagerait dans l'infobulle.
    expect(id !== undefined && "callID" in id).toBe(false)
  })

  test("un message manquant refuse la ligne au lieu d'écrire un attribut vide", () => {
    expect(auditId({ id: "prt_1", callID: "call_1" })).toBeUndefined()
    expect(auditId({ id: "prt_1", messageID: "", callID: "call_1" })).toBeUndefined()
    expect(auditId({ id: "prt_1", messageID: "   " })).toBeUndefined()
  })

  test("une partie manquante refuse la ligne de la même façon", () => {
    expect(auditId({ id: "", messageID: "msg_1" })).toBeUndefined()
    expect(auditId({ id: "  ", messageID: "msg_1", callID: "call_1" })).toBeUndefined()
  })

  test("une partie sans identifiant n'invente rien", () => {
    // Ni message, ni partie : rien à montrer, et surtout rien de fabriqué à partir de l'appel.
    expect(auditId({ id: "" })).toBeUndefined()
    expect(auditId({ id: "", callID: "call_1" })).toBeUndefined()
  })

  test("un appel vide ne remplace pas un appel absent", () => {
    expect(auditId({ id: "prt_1", messageID: "msg_1", callID: "  " })).toEqual({
      messageID: "msg_1",
      partID: "prt_1",
    })
  })
})

describe("auditLabel — le texte de l'infobulle", () => {
  test("contient les identifiants, dans l'ordre message · partie · appel", () => {
    expect(auditLabel({ messageID: "msg_1", partID: "prt_1", callID: "call_1" })).toBe(
      "msg_1 · prt_1 · call call_1",
    )
  })

  test("un raisonnement ne dit pas « call »", () => {
    const label = auditLabel({ messageID: "msg_1", partID: "prt_2" })
    expect(label).toBe("msg_1 · prt_2")
    expect(label).not.toContain("call")
  })

  test("n'est jamais vide et n'est jamais du JSON", () => {
    const label = auditLabel({ messageID: "msg_1", partID: "prt_1", callID: "call_1" })
    expect(label.length).toBeGreaterThan(0)
    expect(label).not.toContain("{")
    expect(label).not.toContain('"')
    // Une valeur surnuméraire (appel direct, sans identifiant) dit qu'il n'y a rien, plutôt que rien.
    expect(auditLabel({ messageID: "", partID: "" }).length).toBeGreaterThan(0)
  })
})
