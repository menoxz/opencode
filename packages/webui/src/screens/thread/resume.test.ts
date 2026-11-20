import { describe, expect, test } from "vitest"
import type { ThreadTurn } from "../../domain/thread"
import { boundaryIndex, resumePoint, revertedTurns } from "./resume"

/**
 * La logique de frontière, testée sur des tours fabriqués — aucun rendu, aucun transport.
 *
 * Les identifiants suivent l'ordre du fil, comme ceux du serveur (`msg_…` croissants) : c'est cet
 * ordre que la comparaison `>=` de `revertedTurns` doit retrouver, et le figer ici évite qu'un test
 * passe sur une liste où l'ordre lexicographique et l'ordre d'affichage coïncideraient par hasard.
 */

function turn(id: string, role: "user" | "assistant", text = ""): ThreadTurn {
  return { id, role, text, entries: [], at: 0, done: true, streaming: false }
}

/** Un fil interrompu : prompt, réponse partielle, puis un second prompt resté sans réponse. */
const FIL = [
  turn("msg_01", "user", "Explique le transport de reprise"),
  turn("msg_02", "assistant", "Le transport est un fichier…"),
  turn("msg_03", "user", "Et l'état ?"),
  turn("msg_04", "assistant", ""),
]

describe("resumePoint", () => {
  test("rend le dernier tour utilisateur avant le tour interrompu", () => {
    expect(resumePoint(FIL, "msg_04")).toEqual({
      messageID: "msg_03",
      turnID: "msg_04",
      label: "Et l'état ?",
    })
  })

  test("remonte au-delà des tours assistant intermédiaires", () => {
    const merged = [turn("msg_01", "user", "un"), turn("msg_02", "assistant", "deux"), turn("msg_03", "assistant", "trois")]
    expect(resumePoint(merged, "msg_03")).toMatchObject({ messageID: "msg_01", turnID: "msg_03" })
  })

  test("aucun point sans interruption connue", () => {
    expect(resumePoint(FIL)).toBeUndefined()
    expect(resumePoint(FIL, "   ")).toBeUndefined()
    expect(resumePoint(FIL, "msg_99")).toBeUndefined()
  })

  test("aucun point quand l'identifiant désigne un tour utilisateur", () => {
    expect(resumePoint(FIL, "msg_03")).toBeUndefined()
  })

  test("aucun point sans tour utilisateur avant l'interruption", () => {
    expect(resumePoint([turn("msg_02", "assistant", "seul")], "msg_02")).toBeUndefined()
  })

  test("l'étiquette est la première ligne non vide, bornée", () => {
    const long = `${"a".repeat(200)}\nsuite`
    const point = resumePoint([turn("msg_01", "user", `\n\n  ${long}`), turn("msg_02", "assistant")], "msg_02")
    expect(point?.label.length).toBe(120)
    expect(point?.label.endsWith("…")).toBe(true)
    expect(point?.label.startsWith("\n")).toBe(false)
  })
})

describe("revertedTurns", () => {
  test("inclut la cible et les tours suivants, pas les précédents", () => {
    const marked = revertedTurns(FIL, { messageID: "msg_03" })
    expect([...marked]).toEqual(["msg_03", "msg_04"])
    expect(marked.has("msg_01")).toBe(false)
  })

  test("un partID ne change pas la comparaison : elle reste au message", () => {
    expect([...revertedTurns(FIL, { messageID: "msg_02", partID: "prt_9" })]).toEqual([
      "msg_02",
      "msg_03",
      "msg_04",
    ])
  })

  test("sans marqueur, aucun tour n'est marqué", () => {
    expect(revertedTurns(FIL).size).toBe(0)
    expect(revertedTurns(FIL, { messageID: "  " }).size).toBe(0)
  })

  test("une cible antérieure au fil marque tout le fil", () => {
    expect(revertedTurns(FIL, { messageID: "msg_00" }).size).toBe(FIL.length)
  })
})

describe("boundaryIndex", () => {
  test("se place après le tour interrompu", () => {
    expect(boundaryIndex(FIL, { turnID: "msg_02" })).toBe(2)
  })

  test("se place après le dernier tour marqué par un revert", () => {
    expect(boundaryIndex(FIL, { revert: { messageID: "msg_03" } })).toBe(4)
  })

  test("un revert qui ne marque rien ne place pas de frontière", () => {
    expect(boundaryIndex(FIL, { revert: { messageID: "msg_99" } })).toBe(-1)
  })

  test("un tour inconnu ne place pas de frontière", () => {
    expect(boundaryIndex(FIL, { turnID: "msg_99" })).toBe(-1)
    expect(boundaryIndex(FIL, {})).toBe(-1)
    expect(boundaryIndex(FIL)).toBe(-1)
  })

  test("un tourID prime sur revert quand les deux sont fournis", () => {
    expect(boundaryIndex(FIL, { turnID: "msg_02", revert: { messageID: "msg_01" } })).toBe(2)
  })
})

describe("aucune suppression", () => {
  test("les trois fonctions laissent la liste intacte", () => {
    const before = FIL.map((entry) => entry.id)
    resumePoint(FIL, "msg_04")
    revertedTurns(FIL, { messageID: "msg_03" })
    boundaryIndex(FIL, { revert: { messageID: "msg_03" } })
    expect(FIL.map((entry) => entry.id)).toEqual(before)
    expect(FIL.length).toBe(before.length)
  })
})
