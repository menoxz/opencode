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

/** Les positions cumulées d'un fil : `tops[i]` est le haut du tour `i`, `total` la hauteur du fil. */
export type TurnOffsets = {
  tops: readonly number[]
  total: number
}

/**
 * Les positions cumulées du fil — une passe, et `total` sert aux deux espaceurs.
 *
 * Exporté parce que l'intervalle **rendu** n'est plus la fenêtre visible (D-0010) : les espaceurs se
 * calculent sur les bornes de l'intervalle collant, donc l'appelant a besoin des mêmes `tops` que
 * `turnWindow`. Deux calculs séparés divergeraient au premier changement d'estimation.
 */
export function turnOffsets(
  ids: readonly string[],
  heights: Heights,
  fallback = estimateHeight(heights),
): TurnOffsets {
  const tops: number[] = new Array(ids.length)
  let total = 0
  for (let index = 0; index < ids.length; index++) {
    tops[index] = total
    total += heights.get(ids[index]) ?? fallback
  }
  return { tops, total }
}

/** Un intervalle de tours rendus, bornes incluses/exclues comme `TurnWindow`. */
export type TurnRange = {
  start: number
  end: number
}

/**
 * L'**intervalle collant** (D-0010) : l'union de la fenêtre visible et de tout ce qui a déjà été rendu.
 *
 * La fenêtre seule démontait un tour sorti de l'écran et le remontait au retour — c'est ce que
 * l'utilisateur voyait comme « le contenu disparaît ». L'intervalle rendu ne rétrécit donc **jamais** :
 * `start` ne peut que reculer (il prend le minimum), `end` ne peut qu'avancer (le maximum). Le fil qui
 * rétrécit est le seul cas qui ramène les deux bornes dans `[0, count]` ; une borne hors du fil
 * désignerait un tour qui n'existe plus.
 */
export function stickyRange(kept: TurnRange, next: TurnRange, count: number): TurnRange {
  const start = Math.max(0, Math.min(kept.start, next.start, count))
  const end = Math.max(start, Math.min(count, Math.max(kept.end, next.end)))
  return { start, end }
}

/**
 * L'intervalle retenu, **queue comprise quand on est collé au bas** (D-0011).
 *
 * Le défaut : à l'envoi d'un message depuis le bas d'un fil long, `window().end` ne couvrait pas le tour
 * neuf ; le reste devenait un espaceur (`after` mesuré à 4 433 px pour 20 373), et le collage posait
 * `scrollTop` au fond de cet espaceur — bas entièrement vide, aucun tour visible, seul un reload
 * réparait. Être collé au bas veut dire « je lis la fin » : la fin, c'est le fil jusqu'à son dernier tour.
 *
 * Non collé, la fenêtre seule décide : l'utilisateur lit au milieu, on ne lui ajoute rien sous les yeux.
 */
export function tailRange(kept: TurnRange, next: TurnRange, count: number, sticky: boolean): TurnRange {
  const reached = sticky ? { start: next.start, end: Math.max(next.end, count) } : next
  return stickyRange(kept, reached, count)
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
  const { tops, total } = turnOffsets(ids, heights, fallback)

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
 * `freshIds` — les identifiants **jamais vus** : remonté n'est pas neuf (D-0009 M1). Pure et sans DOM,
 * donc elle se démontre seule (`density.test.tsx`). Déplacée ici avec la fenêtre : la fraîcheur est une
 * propriété du rendu fenêtré, pas du composant qui le monte.
 */
export function freshIds(seen: Set<string>, ids: readonly string[]): ReadonlySet<string> {
  const fresh = new Set<string>()
  for (const id of ids) {
    if (seen.has(id)) continue
    seen.add(id)
    fresh.add(id)
  }
  return fresh
}