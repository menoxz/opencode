import { describe, expect, test } from "vitest"
import { turnHour } from "./foot"

/**
 * L'heure du pied de tour. Le débit en jetons par seconde a été **retiré** le 2026-11-11 (information
 * jugée non pertinente) : ces tests tiennent donc la seule mesure restante, et son absence quand le
 * serveur n'a pas daté le message.
 */
describe("turnHour", () => {
  test("rend HH:MM depuis l'horodatage du serveur", () => {
    expect(turnHour(Date.UTC(2026, 10, 11, 9, 30))).toMatch(/^\d{2}:\d{2}$/)
  })

  test("rien à afficher quand le message n'est pas daté", () => {
    expect(turnHour(0)).toBeUndefined()
  })

  test("rien à afficher sur un horodatage illisible", () => {
    expect(turnHour(Number.NaN)).toBeUndefined()
  })
})
