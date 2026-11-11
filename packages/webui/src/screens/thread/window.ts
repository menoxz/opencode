/**
 * La **fenêtre** de tours rendus (demande du 2026-11-08).
 *
 * Le fil d'une session longue montait tout son historique d'un coup : mesuré sur une session réelle,
 * 828 tours pour **180 513 nœuds** DOM et un processus de rendu à 2,3 Go. Le tas JavaScript ne pesait
 * que 494 Mo et ne grossissait plus d'un octet sur 7 s de stream : ce n'est pas une fuite, c'est le
 * coût fixe du DOM. Chaque nœud porte son objet, son style calculé et son layout.
 *
 * La correction : ne rendre que les tours qui intersectent la zone visible, plus une marge de chaque
 * côté, et remplacer le reste par deux espaceurs de **même hauteur**. La barre de défilement garde donc
 * sa longueur, la position reste juste, et le DOM reste borné quel que soit l'historique.
 *
 * Ce fichier ne connaît ni Solid, ni le DOM : il prend des hauteurs et un défilement, il rend un
 * intervalle. C'est ce qui permet de l'éprouver sans navigateur — et les hauteurs viennent d'une mesure
 * réelle (`getBoundingClientRect`), jamais d'une constante inventée, sauf pour un tour jamais affiché.
 */

/** Hauteur d'un tour dont la hauteur réelle n'a jamais été mesurée. */
export const FALLBACK_HEIGHT = 160

/** Marge rendue au-dessus et au-dessous de la zone visible, pour absorber un défilement rapide. */
export const OVERSCAN = 600

export type Heights = ReadonlyMap<string, number>

/**
 * La hauteur à supposer pour un tour non mesuré : la moyenne de ce qu'on a déjà vu.
 *
 * La moyenne plutôt qu'une constante : un fil de messages courts et un fil d'appels d'outils n'ont pas
 * la même échelle, et la barre de défilement doit rester crédible dès les premiers milliers de pixels.
 */
export function estimateHeight(heights: Heights): number {
  if (heights.size === 0) return FALLBACK_HEIGHT
  let total = 0
  for (const value of heights.values()) total += value
  return total / heights.size
}

export type TurnWindow = {
  /** Premier tour rendu (inclus). */
  start: number
  /** Dernier tour rendu (exclu). */
  end: number
  /** Hauteur à réserver au-dessus de la fenêtre. */
  before: number
  /** Hauteur à réserver au-dessous de la fenêtre. */
  after: number
}

/**
 * Calcule l'intervalle de tours à rendre pour un défilement donné.
 *
 * `start` avance tant que le tour est entièrement au-dessus de la zone (marge comprise) ; `end` est le
 * premier tour qui commence sous elle. Le tour en cours de stream est en bas du fil : il est rendu dès
 * qu'on est en bas, donc son animation ne dépend pas de la fenêtre.
 *
 * Les cas dégénérés sont volontairement couverts ici plutôt que chez l'appelant : un fil vide rend un
 * intervalle vide, et une fenêtre qui ne trouverait aucun tour en rend un — jamais zéro, ce qui
 * laisserait un trou dans la barre de défilement.
 */
export function turnWindow(
  ids: readonly string[],
  heights: Heights,
  scrollTop: number,
  viewport: number,
  overscan = OVERSCAN,
  /**
   * La hauteur à supposer pour un tour non mesuré, **figée par l'appelant**.
   *
   * `estimateHeight` rend une *moyenne mobile* : recalculée à chaque mesure, elle changeait la hauteur
   * de tous les tours jamais rendus, donc `tops`, donc l'espaceur du dessus, et le contenu se décalait
   * alors que `scrollTop` n'avait pas bougé — « le fil remonte sur des sorties d'outils plus anciennes
   * à chaque nouvelle ligne » (2026-11-11). Une estimation figée un peu fausse ne coûte qu'une barre
   * de défilement approximative.
   */
  fallback = estimateHeight(heights),
): TurnWindow {
  if (ids.length === 0) return { start: 0, end: 0, before: 0, after: 0 }

  const height = (index: number): number => heights.get(ids[index]) ?? fallback

  // Les positions cumulées : une passe, et `total` sert aux deux espaceurs.
  const tops: number[] = new Array(ids.length)
  let total = 0
  for (let index = 0; index < ids.length; index++) {
    tops[index] = total
    total += height(index)
  }

  const ceiling = Math.max(0, scrollTop - overscan)
  const floor = scrollTop + Math.max(0, viewport) + overscan

  let start = 0
  while (start < ids.length - 1 && tops[start] + height(start) <= ceiling) start++

  let end = ids.length
  for (let index = start; index < ids.length; index++) {
    if (tops[index] >= floor) {
      end = index
      break
    }
  }
  // Toujours au moins un tour : sans lui, un défilement en fin de fil rendrait une page vide.
  if (end <= start) end = Math.min(ids.length, start + 1)

  const before = tops[start]
  const after = end < ids.length ? Math.max(0, total - tops[end]) : 0
  return { start, end, before, after }
}
