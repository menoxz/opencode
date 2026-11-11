import { describe, expect, test } from "vitest"
import { FALLBACK_HEIGHT, OVERSCAN, estimateHeight, nextSticky, scrollCompensation, turnWindow } from "./window"

/**
 * La fenêtre de rendu (demande du 2026-11-08 : « applique cette amélioration »).
 *
 * Ces tests tiennent la propriété qui fait tout le bénéfice : **le nombre de tours rendus ne dépend pas
 * de la longueur du fil**, et la somme `before + rendus + after` reste égale à la hauteur totale — sans
 * quoi la barre de défilement mentirait et la position sauterait.
 *
 * Ce qu'ils ne tiennent pas : la justesse des hauteurs réelles, qui viennent d'une mesure du navigateur
 * et se relèvent sur la page, pas ici.
 */

function ids(count: number): string[] {
  return Array.from({ length: count }, (_, index) => `turn-${index}`)
}

/** Chaque tour mesure 100 px : les offsets sont alors calculables de tête. */
function uniform(count: number): Map<string, number> {
  return new Map(ids(count).map((id) => [id, 100] as const))
}

describe("turnWindow", () => {
  test("un fil vide ne rend rien et ne réserve rien", () => {
    expect(turnWindow([], new Map(), 0, 800)).toEqual({ start: 0, end: 0, before: 0, after: 0 })
  })

  test("un fil qui tient dans la vue est rendu en entier", () => {
    const list = ids(5)
    const window = turnWindow(list, uniform(5), 0, 800)
    expect(window).toEqual({ start: 0, end: 5, before: 0, after: 0 })
  })

  test("au milieu du fil, seuls les tours visibles sont rendus", () => {
    const list = ids(1000)
    // 1000 tours de 100 px = 100 000 px de contenu ; on regarde autour de 50 000 px.
    const window = turnWindow(list, uniform(1000), 50_000, 800)
    // La fenêtre couvre 800 px de vue + 600 px de marge de chaque côté : ~20 tours.
    const rendered = window.end - window.start
    expect(rendered).toBeLessThan(30)
    expect(rendered).toBeGreaterThan(5)
    // Le premier tour rendu précède la vue (marge), il n'est pas à l'index 0.
    expect(window.start).toBeGreaterThan(0)
    expect(window.end).toBeLessThan(1000)
  })

  test("les trois segments recomposent exactement la hauteur totale", () => {
    const list = ids(300)
    const heights = uniform(300)
    for (const scrollTop of [0, 3_500, 17_000, 29_000]) {
      const window = turnWindow(list, heights, scrollTop, 800)
      const rendered = (window.end - window.start) * 100
      expect(window.before + rendered + window.after).toBe(30_000)
      // Le premier tour rendu commence avant la marge haute : rien n'est sauté.
      expect(window.before).toBe(window.start * 100)
      expect(window.after).toBe((300 - window.end) * 100)
    }
  })

  test("en bas du fil, rien n'est réservé après", () => {
    const list = ids(200)
    const window = turnWindow(list, uniform(200), 20_000 - 800, 800)
    expect(window.end).toBe(200)
    expect(window.after).toBe(0)
    // Et le tour en cours de stream est bien rendu, sinon son animation resterait hors du DOM.
    expect(list[window.end - 1]).toBe("turn-199")
  })

  test("un tour anormalement haut est rendu même au milieu de sa hauteur", () => {
    const list = ids(50)
    const heights = uniform(50)
    heights.set("turn-10", 5_000)
    // Le tour 10 occupe de 1 000 px à 6 000 px ; on regarde à 4 000 px, donc au milieu de lui.
    const window = turnWindow(list, heights, 4_000, 800)
    expect(window.start).toBeLessThanOrEqual(10)
    expect(window.end).toBeGreaterThan(10)
  })

  test("la marge de rendu est bien appliquée des deux côtés", () => {
    const list = ids(200)
    const heights = uniform(200)
    const tight = turnWindow(list, heights, 10_000, 800, 0)
    const loose = turnWindow(list, heights, 10_000, 800, OVERSCAN)
    const tightCount = tight.end - tight.start
    const looseCount = loose.end - loose.start
    expect(looseCount).toBeGreaterThan(tightCount)
    expect(loose.start).toBeLessThan(tight.start)
  })

  test("un défilement au-delà du contenu ne rend pas une page vide", () => {
    const list = ids(10)
    const window = turnWindow(list, uniform(10), 999_999, 800)
    expect(window.end).toBeGreaterThan(window.start)
    expect(window.end).toBe(10)
  })

  test("sans aucune mesure, l'estimation vaut la constante déclarée", () => {
    expect(estimateHeight(new Map())).toBe(FALLBACK_HEIGHT)
    const list = ids(10)
    const window = turnWindow(list, new Map(), 0, 800)
    expect(window.end).toBeGreaterThan(0)
  })

  test("l'estimation suit la moyenne des hauteurs réelles", () => {
    expect(estimateHeight(new Map([["a", 100], ["b", 300]]))).toBe(200)
  })
})

/**
 * Défaut relevé le 2026-11-11 pendant une exécution : « à chaque nouvelle ligne écrite dans le fil, la
 * session remonte sur des sorties d'outils plus anciennes ». Deux causes, deux fonctions pures.
 */
describe("nextSticky", () => {
  test("reste collé quand le défilement posé est celui du bas", () => {
    expect(nextSticky(true, 5000, 5000, true)).toBe(true)
  })

  test("le défaut d'origine : une hauteur de contenu comparée à un défilement relâchait le collage", () => {
    // `anchoredAt` valait `scrollHeight` (9 000) et `scrollTop` valait 8 200 : la condition « remonté »
    // était vraie alors qu'on était en bas. La règle corrigée ne relâche pas.
    expect(nextSticky(true, 8200, 9000, true)).toBe(true)
  })

  test("relâche après une remontée franche", () => {
    expect(nextSticky(true, 4900, 5000, false)).toBe(false)
  })

  test("garde l'état courant pour un écart de quelques pixels", () => {
    expect(nextSticky(true, 4975, 5000, false)).toBe(true)
    expect(nextSticky(false, 4975, 5000, false)).toBe(false)
  })
})

describe("scrollCompensation", () => {
  test("ne compense pas un défilement de l'utilisateur", () => {
    expect(scrollCompensation(1000, 1400, true)).toBe(0)
  })

  test("compense la seule variation due à une mesure", () => {
    expect(scrollCompensation(1000, 1420, false)).toBe(420)
    expect(scrollCompensation(1420, 1000, false)).toBe(-420)
  })
})

describe("turnWindow — espaceur stable quand une mesure arrive", () => {
  test("une hauteur mesurée sous la fenêtre ne change pas l'espaceur du dessus", () => {
    const list = ids(40)
    const measured = new Map(list.slice(0, 20).map((id) => [id, 100]))
    const first = turnWindow(list, measured, 2400, 800, OVERSCAN, 100)
    const after = new Map(measured).set("turn-35", 900)
    const second = turnWindow(list, after, 2400, 800, OVERSCAN, 100)
    expect(second.before).toBe(first.before)
  })
})
