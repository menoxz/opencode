import { describe, expect, test } from "bun:test"
import { selectActive, toCandidate, type Candidate } from "../../src/session/active"

function candidate(id: string, updated: number, busy = false): Candidate {
  return { id, updated, busy }
}

describe("session.active", () => {
  test("sans session, aucun choix", () => {
    expect(selectActive([])).toBeUndefined()
  })

  test("à défaut de génération en cours, la plus récemment mise à jour l'emporte", () => {
    const chosen = selectActive([candidate("a", 100), candidate("b", 300), candidate("c", 200)])
    expect(chosen?.id).toBe("b")
  })

  test("une génération en cours gagne, même plus ancienne", () => {
    const chosen = selectActive([candidate("recent", 900), candidate("running", 100, true)])
    expect(chosen?.id).toBe("running")
  })

  test("deux générations en cours : la plus récente des deux", () => {
    const chosen = selectActive([candidate("old", 100, true), candidate("new", 500, true), candidate("idle", 900)])
    expect(chosen?.id).toBe("new")
  })

  test("le choix est stable à liste égale", () => {
    const list = [candidate("a", 200), candidate("b", 200)]
    expect(selectActive(list)?.id).toBe(selectActive(list)?.id)
  })

  test("une session sans horodatage ne gagne jamais", () => {
    const chosen = selectActive([candidate("undated", 0), candidate("dated", 1)])
    expect(chosen?.id).toBe("dated")
  })

  test("le statut serveur décide de « en cours »", () => {
    expect(toCandidate({ id: "x", time: { updated: 5 } }, { type: "busy" }).busy).toBe(true)
    expect(toCandidate({ id: "x", time: { updated: 5 } }, { type: "idle" }).busy).toBe(false)
    expect(toCandidate({ id: "x" }, undefined)).toEqual({ id: "x", updated: 0, busy: false })
  })
})
