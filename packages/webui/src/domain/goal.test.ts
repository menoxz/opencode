import { describe, expect, test } from "vitest"
import { canSave, draftFrom, nextGoal, type Goal } from "./goal"

/**
 * Ce qu'on **écrit** au serveur quand l'utilisateur enregistre.
 *
 * Ces tests portent sur les trois décisions qui ne sont pas visibles à l'écran et qui se trompent
 * silencieusement : le statut, la version, et l'effacement du résumé dérivé.
 */
function goal(over: Partial<Goal> = {}): Goal {
  return {
    status: "draft",
    source: "auto",
    goal: "ancien objectif",
    dod: ["critère A"],
    outOfScope: [],
    version: 3,
    updatedAt: 1000,
    ...over,
  }
}

describe("nextGoal", () => {
  test("une edition humaine se declare : statut edited, source user", () => {
    const next = nextGoal(goal(), { goal: "nouvel objectif", dod: [], outOfScope: [] })
    expect(next.status).toBe("edited")
    expect(next.source).toBe("user")
    expect(next.goal).toBe("nouvel objectif")
  })

  test("la version est incrementee, sinon l ecriture passerait pour un etat inchange", () => {
    expect(nextGoal(goal({ version: 3 }), { goal: "x", dod: [], outOfScope: [] }).version).toBe(4)
  })

  test("sans contrat existant, la version part de 1", () => {
    expect(nextGoal(null, { goal: "x", dod: [], outOfScope: [] }).version).toBe(1)
  })

  test("le resume derive n est jamais conserve : il decrirait l ancien objectif", () => {
    // `compressed` vaut « GOAL: … DOD: … ». Le garder ferait lire a l agent un objectif qui n existe plus.
    const next = nextGoal(goal({ compressed: "GOAL: ancien objectif" }), {
      goal: "nouvel objectif",
      dod: [],
      outOfScope: [],
    })
    expect(next.compressed).toBeUndefined()
  })

  test("les lignes vides sont retirees, pas ecrites comme des criteres vides", () => {
    const next = nextGoal(null, { goal: "x", dod: ["a", "  ", ""], outOfScope: ["", "b"] })
    expect(next.dod).toEqual(["a"])
    expect(next.outOfScope).toEqual(["b"])
  })

  test("les entrees sont rognees de leurs espaces", () => {
    const next = nextGoal(null, { goal: "  x  ", dod: ["  a  "], outOfScope: [] })
    expect(next.goal).toBe("x")
    expect(next.dod).toEqual(["a"])
  })

  test("l ancre de la session d origine est conservee", () => {
    // Elle distingue « meme tour, juste termine » d'un nouveau prompt : la perdre ressusciterait un
    // objectif clos.
    const next = nextGoal(goal({ anchorUserID: "msg_1" }), { goal: "x", dod: [], outOfScope: [] })
    expect(next.anchorUserID).toBe("msg_1")
  })
})

describe("draftFrom", () => {
  test("un contrat existant remplit le brouillon", () => {
    const draft = draftFrom(goal({ goal: "g", dod: ["a"], outOfScope: ["b"], deliverable: "audit" }))
    expect(draft).toEqual({ goal: "g", dod: ["a"], outOfScope: ["b"], deliverable: "audit" })
  })

  test("sans contrat, le brouillon est vide mais jamais undefined", () => {
    // Un champ `undefined` dans un textarea de Solid affiche « undefined ».
    expect(draftFrom(null)).toEqual({ goal: "", dod: [], outOfScope: [], deliverable: undefined })
  })
})

describe("canSave", () => {
  test("un objectif vide ne s enregistre pas", () => {
    expect(canSave({ goal: "", dod: [], outOfScope: [] })).toBe(false)
    expect(canSave({ goal: "   ", dod: [], outOfScope: [] })).toBe(false)
  })

  test("un objectif non vide s enregistre, meme sans critere de done", () => {
    expect(canSave({ goal: "faire", dod: [], outOfScope: [] })).toBe(true)
  })
})
