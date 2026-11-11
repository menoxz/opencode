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
   * La hauteur à supposer pour un tour non mesuré. **Figée par l'appelant**, et c'est le cœur du
   * correctif du 2026-11-11 : `estimateHeight` rend une *moyenne mobile*, donc chaque mesure acquise
   * pendant un stream changeait la hauteur de tous les tours jamais rendus, donc `tops`, donc
   * l'espaceur du dessus — et le contenu se décalait de plusieurs centaines de pixels alors que
   * `scrollTop` n'avait pas bougé. À l'écran : le fil « remontait » sur des sorties d'outils plus
   * anciennes à chaque nouvelle ligne écrite pendant une exécution.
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

/**
 * Tolérance sous laquelle un écart de défilement n'est pas un geste de l'utilisateur.
 *
 * Un tour de molette, un trackpad ou un `scrollTo` du navigateur produisent des écarts de quelques
 * pixels ; un geste volontaire pour relire en remonte de dizaines. 40 px sépare les deux, et c'est la
 * valeur déjà retenue sur la page réelle.
 */
export const STICKY_TOLERANCE = 40

/**
 * Le fil doit-il rester collé au bas ?
 *
 * Défaut corrigé le 2026-11-11 : l'appelant enregistrait `scrollHeight` (une **hauteur**) dans
 * `anchoredAt`, puis le comparait à `scrollTop` (un **défilement**). Comme
 * `scrollTop ≤ scrollHeight − clientHeight`, la condition « l'utilisateur est remonté » était vraie à
 * chaque événement de défilement — le suivi du bas se relâchait donc au premier `scrollTop` posé par
 * le programme, et le fil ne suivait plus l'exécution.
 *
 * La règle est ici, pure, pour être éprouvée sans navigateur.
 */
export function nextSticky(current: boolean, scrollTop: number, anchoredAt: number, atBottom: boolean): boolean {
  // Être au bas est **prioritaire** : si l'ancre est périmée (une hauteur a grandi sous le doigt), la
  // comparer d'abord relâcherait le suivi alors qu'on est justement au bas — c'est le défaut du
  // 2026-11-11, où le fil cessait de suivre l'exécution.
  if (atBottom) return true
  if (scrollTop < anchoredAt - STICKY_TOLERANCE) return false
  return current
}

/**
 * Le décalage à appliquer au défilement quand la hauteur réservée **au-dessus** de la vue change.
 *
 * Deux origines possibles, et une seule se corrige :
 *  - l'utilisateur a défilé → la fenêtre glisse, `before` et `scrollTop` bougent ensemble : compenser
 *    doublerait le mouvement (c'est pourquoi la compensation avait été retirée) ;
 *  - une **mesure** est arrivée et a changé la hauteur réservée → `scrollTop` n'a pas bougé, et sans
 *    correction la ligne qu'on lisait quitte l'écran.
 *
 * `moved` porte cette distinction : `true` quand le défilement a bougé depuis le calcul précédent.
 */
export function scrollCompensation(previousBefore: number, nextBefore: number, moved: boolean): number {
  if (moved) return 0
  return nextBefore - previousBefore
}
