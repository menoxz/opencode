import { describe, expect, test } from "vitest"
import { turnFoot } from "./foot"

/**
 * Le pied de tour (demande du 2026-11-11) : un débit n'est affiché que s'il repose sur **deux** mesures,
 * les jetons produits et la durée réelle. Un chiffre calculé sur une entrée manquante serait faux, et un
 * chiffre faux est pire qu'une absence — il se lit comme une observation.
 */
describe("turnFoot", () => {
  test("le débit compte la sortie et le raisonnement sur la durée du tour", () => {
    expect(turnFoot({ tokens: { output: 120, reasoning: 30 }, durationMs: 100_000, at: 0 }).rate).toBe("1.5 tok/s")
  })

  test("aucun débit sans jetons comptés", () => {
    expect(turnFoot({ durationMs: 100_000, at: 0 }).rate).toBeUndefined()
  })

  test("aucun débit sans fin datée", () => {
    expect(turnFoot({ tokens: { output: 120, reasoning: 0 }, at: 0 }).rate).toBeUndefined()
  })

  test("un tour de moins d'une seconde n'affiche pas de débit : la mesure serait du bruit", () => {
    expect(turnFoot({ tokens: { output: 5, reasoning: 0 }, durationMs: 400, at: 0 }).rate).toBeUndefined()
  })

  test("l'heure vient de l'horodatage du serveur, et disparaît quand il n'en donne pas", () => {
    const hour = turnFoot({ at: Date.UTC(2026, 10, 11, 9, 30) }).hour
    expect(hour).toMatch(/^\d{2}:\d{2}$/)
    expect(turnFoot({ at: 0 }).hour).toBeUndefined()
  })
})
