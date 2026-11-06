import { createSignal } from "solid-js"

/**
 * Les dimensions de lecture du fil — **réglables par les deux bords**.
 *
 * La largeur était figée à `68ch` : valeur juste pour de la prose, fausse pour un tableau large, une
 * trace d'outil ou deux blocs comparés. Un seul bord réglable ne suffisait pas : on veut aussi pousser
 * le bloc vers la droite pour lire à côté du rail, ou le rétrécir par la gauche (demande du 2026-11-06).
 *
 * **Le calcul se fait au déplacement, pas à la position.** Une première version prenait la position du
 * pointeur dans le repère du bloc : comme le bloc était centré par la grille du fil, chaque pixel gagné
 * déplaçait les deux bords, le pointeur décrochait et le glissement ne suivait plus rien. Au delta, le
 * bord saisi suit le pointeur quel que soit l'alignement.
 *
 * Deuxième défaut corrigé le même jour : les poignées vivaient **dans** le corps défilant, donc elles
 * défilaient avec le contenu et n'étaient atteignables qu'en haut du fil (`rect.top` mesuré à
 * `-3574`). Elles sont maintenant frères du corps, dans la grille du fil.
 *
 * Mesures en **pixels** : une poignée qu'on glisse parle en pixels, et reconvertir en `ch` à chaque
 * mouvement ferait dépendre la largeur de la police. `68ch` reste le défaut, donc le CSS garde la
 * valeur de départ et le réglage ne fait que la remplacer.
 */
const KEY = "webui:thread-box"

/** En dessous, un message ne tient plus une ligne de prose sans césure à chaque mot. */
export const THREAD_MIN = 320

/** Le pas des flèches : assez pour voir l'effet, assez peu pour ne pas sauter par-dessus le bon réglage. */
const STEP = 24

export type ThreadBox = { left: number; width: number }

export function readThreadBox(): ThreadBox | undefined {
  try {
    const raw = window.localStorage.getItem(KEY)
    if (!raw) return undefined
    const parsed = JSON.parse(raw) as Partial<ThreadBox>
    if (typeof parsed.left !== "number" || typeof parsed.width !== "number") return undefined
    if (!Number.isFinite(parsed.left) || !Number.isFinite(parsed.width)) return undefined
    if (parsed.width < THREAD_MIN || parsed.left < 0) return undefined
    return { left: Math.round(parsed.left), width: Math.round(parsed.width) }
  } catch {
    // Un stockage refusé (mode privé, quota) ou un JSON abîmé ne doit pas empêcher le fil de s'afficher.
    return undefined
  }
}

export function saveThreadBox(box: ThreadBox | undefined): void {
  try {
    if (box === undefined) window.localStorage.removeItem(KEY)
    else window.localStorage.setItem(KEY, JSON.stringify({ left: Math.round(box.left), width: Math.round(box.width) }))
  } catch {
    // Idem : un réglage qui ne se retient pas vaut mieux qu'un fil qui ne s'ouvre pas.
  }
}

/**
 * L'état des dimensions et les gestes qui les changent.
 *
 * `room` est une fonction, pas une valeur : la place disponible dépend de la fenêtre **au moment du
 * geste**, pas de celle qu'on avait au montage (fenêtre redimensionnée, rail replié).
 */
export function useThreadWidth(room: () => number) {
  const [box, setBox] = createSignal<ThreadBox | undefined>(readThreadBox())
  const [dragging, setDragging] = createSignal<"left" | "right" | undefined>()

  const clamp = (next: ThreadBox): ThreadBox => {
    const left = Math.max(0, Math.min(next.left, Math.max(0, room() - THREAD_MIN)))
    const width = Math.max(THREAD_MIN, Math.min(next.width, room() - left))
    return { left: Math.round(left), width: Math.round(width) }
  }

  const commit = (next: ThreadBox) => {
    const bounded = clamp(next)
    setBox(bounded)
    return bounded
  }

  /** Ce que le conteneur porte : deux variables CSS, pas un style éparpillé dans les composants. */
  const style = () => {
    const saved = box()
    if (!saved) return "--thread-copy: 68ch; --thread-left: 0px"
    return `--thread-copy: ${saved.width}px; --thread-left: ${saved.left}px`
  }

  const reset = () => {
    setBox(undefined)
    saveThreadBox(undefined)
  }

  /**
   * Un glissement, mesuré **au déplacement** : on retient la géométrie du bloc au moment où l'on saisit,
   * puis on l'ajuste de ce que le pointeur a parcouru. Le bord gauche garde le bord droit en place,
   * l'inverse pour le droit — c'est ce qu'on attend d'un cadre qu'on étire.
   */
  const startResize = (
    event: PointerEvent & { currentTarget: HTMLElement },
    side: "left" | "right",
    element?: HTMLElement | null,
  ) => {
    const target = element ?? undefined
    if (!target) return
    event.preventDefault()
    const handle = event.currentTarget
    const rect = target.getBoundingClientRect()
    const startX = event.clientX
    const startWidth = Math.round(rect.width)
    const startLeft = box()?.left ?? 0
    handle.setPointerCapture(event.pointerId)
    setDragging(side)

    const move = (moveEvent: PointerEvent) => {
      const delta = Math.round(moveEvent.clientX - startX)
      if (side === "right") commit({ left: startLeft, width: startWidth + delta })
      else {
        const width = startWidth - delta
        commit({ left: Math.max(0, startLeft + delta), width })
      }
    }
    const stop = () => {
      setDragging(undefined)
      saveThreadBox(box())
      handle.removeEventListener("pointermove", move)
      handle.removeEventListener("pointerup", stop)
      handle.removeEventListener("pointercancel", stop)
    }

    handle.addEventListener("pointermove", move)
    handle.addEventListener("pointerup", stop)
    handle.addEventListener("pointercancel", stop)
  }

  /** Les flèches, pour qui n'a pas de souris précise : même bornes, même persistance. */
  const nudge = (side: "left" | "right", direction: 1 | -1, element?: HTMLElement | null) => {
    const measured = element?.getBoundingClientRect().width
    const base = box() ?? { left: 0, width: Math.round(measured ?? room()) }
    const next =
      side === "right"
        ? { left: base.left, width: base.width + direction * STEP }
        : { left: Math.max(0, base.left + direction * STEP), width: base.width - direction * STEP }
    saveThreadBox(commit(next))
  }

  return { box, dragging, style, startResize, reset, nudge }
}
