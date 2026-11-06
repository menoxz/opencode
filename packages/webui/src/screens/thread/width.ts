import { createSignal } from "solid-js"

/**
 * Les dimensions de lecture du fil — **réglables par les deux bords**.
 *
 * La largeur était figée à `68ch` : valeur juste pour de la prose, fausse pour un tableau large, une
 * trace d'outil ou deux blocs comparés. Un seul bord réglable ne suffisait pas : on veut aussi pousser
 * le bloc vers la droite pour lire à côté du rail, ou le rétrécir par la gauche. Le bloc est donc
 * décrit par **deux nombres** — le décalage à gauche et la largeur — et chaque poignée en déplace un
 * (demande du 2026-11-06, corrigée le même jour : « extensible de gauche comme de droite »).
 *
 * Mesures en **pixels** : une poignée qu'on glisse parle en pixels, et reconvertir en `ch` à chaque
 * mouvement ferait dépendre la largeur de la police. `68ch` reste le défaut, donc le CSS garde la
 * valeur de départ et le réglage ne fait que la remplacer.
 *
 * La mécanique vit ici et non dans `Thread.tsx` : celui-ci dépassait le plafond de 250 lignes du
 * contrat de structure, et un réglage de largeur n'a rien à voir avec le rendu d'un message.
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

  /** Les dimensions effectives : celles du réglage, ou celles que la feuille de style applique. */
  const current = (column?: HTMLElement): ThreadBox => {
    const saved = box()
    if (saved) return saved
    const rect = column?.getBoundingClientRect()
    return { left: 0, width: rect?.width ?? Math.min(room(), 640) }
  }

  /** Borner la largeur à la place réellement disponible, sans jamais écraser sous `THREAD_MIN`. */
  const clamp = (next: ThreadBox): ThreadBox => {
    const left = Math.max(0, Math.min(next.left, room() - THREAD_MIN))
    const width = Math.max(THREAD_MIN, Math.min(next.width, room() - left))
    return { left: Math.round(left), width: Math.round(width) }
  }

  const apply = (next: ThreadBox) => {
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
   * Un glissement. Chaque bord ne déplace qu'un nombre : à droite la largeur, à gauche le décalage —
   * et quand on pousse la gauche, le bord droit reste où il est, sinon le bloc glisserait au lieu de
   * s'étendre. `setPointerCapture` garde le mouvement sur la poignée même quand le curseur la quitte.
   */
  const startResize = (event: PointerEvent & { currentTarget: HTMLElement }, side: "left" | "right") => {
    event.preventDefault()
    const handle = event.currentTarget
    const column = handle.parentElement
    const origin = column?.getBoundingClientRect()
    const base = current(column ?? undefined)
    const startX = origin?.left ?? 0
    const rightEdge = base.left + base.width
    handle.setPointerCapture(event.pointerId)
    setDragging(side)

    const move = (moveEvent: PointerEvent) => {
      const x = Math.round(moveEvent.clientX - startX)
      if (side === "right") apply({ left: base.left, width: x - base.left })
      else apply({ left: Math.max(0, Math.min(x, rightEdge - THREAD_MIN)), width: rightEdge - Math.min(x, rightEdge - THREAD_MIN) })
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
  const nudge = (side: "left" | "right", direction: 1 | -1, column?: HTMLElement) => {
    const base = current(column)
    const next =
      side === "right"
        ? { left: base.left, width: base.width + direction * STEP }
        : { left: base.left + direction * STEP, width: base.width - direction * STEP }
    saveThreadBox(apply(next))
  }

  return { box, dragging, style, startResize, reset, nudge }
}
