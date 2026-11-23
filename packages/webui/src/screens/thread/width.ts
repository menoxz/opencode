import { createSignal } from "solid-js"

/**
 * La largeur de lecture du fil — **centrée, symétrique, retenue**.
 *
 * Elle était figée à `80ch` : valeur juste pour de la prose, fausse pour un tableau large, une trace
 * d'outil ou deux blocs comparés. Elle se règle donc à la main (demande du 2026-11-06).
 *
 * Deux décisions, et la seconde remplace la première :
 *  - **Centrée.** Le bloc reste au milieu du fil ; c'est la largeur qui change, pas la position.
 *  - **Symétrique.** Tirer le bord gauche agit *aussi* sur le bord droit : la largeur varie du double du
 *    déplacement, et le centre ne bouge pas. Un modèle à deux nombres (`left` + `width`) faisait glisser
 *    le bloc au lieu de l'étendre, et le désalignait du reste du fil — il a été abandonné.
 *
 * Le calcul se fait **au delta**, jamais en position absolue : en position, chaque pixel gagné déplaçait
 * les deux bords et le pointeur décrochait du bord saisi.
 *
 * Mesures en **pixels** : une poignée qu'on glisse parle en pixels, et reconvertir en `ch` à chaque
 * mouvement ferait dépendre la largeur de la police. `80ch` reste le défaut.
 */
const KEY = "webui:thread-width"

/** En dessous, un message ne tient plus une ligne de prose sans césure à chaque mot. */
export const THREAD_MIN = 320

/** Le pas des flèches : assez pour voir l'effet, assez peu pour ne pas sauter par-dessus le bon réglage. */
const STEP = 24

export function readThreadWidth(): number | undefined {
  try {
    const raw = window.localStorage.getItem(KEY)
    if (!raw) return undefined
    const value = Number.parseInt(raw, 10)
    return Number.isFinite(value) && value >= THREAD_MIN ? value : undefined
  } catch {
    // Un stockage refusé (mode privé, quota) ou une valeur abîmée ne doit pas empêcher le fil de s'afficher.
    return undefined
  }
}

export function saveThreadWidth(width: number | undefined): void {
  try {
    if (width === undefined) window.localStorage.removeItem(KEY)
    else window.localStorage.setItem(KEY, String(Math.round(width)))
  } catch {
    // Idem : un réglage qui ne se retient pas vaut mieux qu'un fil qui ne s'ouvre pas.
  }
}

/**
 * L'état de la largeur et les gestes qui la changent.
 *
 * `room` est une fonction, pas une valeur : la place disponible dépend de la fenêtre **au moment du
 * geste**, pas de celle qu'on avait au montage (fenêtre redimensionnée, rail replié).
 */
export function useThreadWidth(room: () => number) {
  const [width, setWidth] = createSignal<number | undefined>(readThreadWidth())
  const [dragging, setDragging] = createSignal<"left" | "right" | undefined>()

  const commit = (value: number) => {
    const next = Math.max(THREAD_MIN, Math.min(Math.round(value), room()))
    setWidth(next)
    return next
  }

  /**
   * Ce que le conteneur porte : une seule variable, puisque la position est celle du centrage.
   *
   * **Objet, jamais chaîne** : la valeur est fusionnée avec d'autres clés sur `.thread`, et une chaîne
   * fusionnée par `Object.assign` ne produit que des clés numériques (`"0"`, `"1"`, …) — la variable
   * n'atteignait donc pas le DOM et le fil restait à `80ch` (D-0030). Vide quand rien n'est réglé : le
   * repli est celui de la feuille (`:root { --thread-copy: 80ch }`, `thread.css:13`), une seule source.
   */
  const style = (): Record<string, string> =>
    width() === undefined ? {} : { "--thread-copy": `${width()}px` }

  const reset = () => {
    setWidth(undefined)
    saveThreadWidth(undefined)
  }

  /**
   * Un glissement, mesuré au déplacement et **symétrique** : le bord saisi s'éloigne du centre, le bord
   * opposé s'éloigne d'autant. D'où le facteur deux — tirer de 40 px à gauche élargit de 80 px, et le
   * bloc reste centré.
   */
  const startResize = (
    event: PointerEvent & { currentTarget: HTMLElement },
    side: "left" | "right",
    element?: HTMLElement | null,
  ) => {
    if (!element) return
    event.preventDefault()
    const handle = event.currentTarget
    const startX = event.clientX
    // La mesure porte sur la **scène** (`.thread-stage`, parent du corps), toujours visible. Mesuré sur
    // le corps racine, il valait 0 dès que celui-ci était masqué (`display: none` en vue enfant ou
    // `Logs`) et tout glissement repartait du plancher de 320 px (D-0030). Le repli `room()` couvre une
    // scène elle-même non mesurable, plutôt que de repartir de zéro.
    const stage = element.parentElement?.clientWidth ?? 0
    const startWidth = Math.round(stage > 0 ? stage : room())
    handle.setPointerCapture(event.pointerId)
    setDragging(side)

    const move = (moveEvent: PointerEvent) => {
      const delta = Math.round(moveEvent.clientX - startX)
      // Vers la droite sur le bord droit élargit ; sur le bord gauche, c'est vers la gauche.
      commit(startWidth + (side === "right" ? 1 : -1) * delta * 2)
    }
    const stop = () => {
      setDragging(undefined)
      saveThreadWidth(width())
      handle.removeEventListener("pointermove", move)
      handle.removeEventListener("pointerup", stop)
      handle.removeEventListener("pointercancel", stop)
    }

    handle.addEventListener("pointermove", move)
    handle.addEventListener("pointerup", stop)
    handle.addEventListener("pointercancel", stop)
  }

  /** Les flèches, pour qui n'a pas de souris précise : même symétrie, même persistance. */
  const nudge = (side: "left" | "right", direction: 1 | -1, element?: HTMLElement | null) => {
    const measured = element?.getBoundingClientRect().width
    const base = width() ?? Math.round(measured ?? room())
    saveThreadWidth(commit(base + (side === "right" ? 1 : -1) * direction * STEP))
  }

  return { width, dragging, style, startResize, reset, nudge }
}
