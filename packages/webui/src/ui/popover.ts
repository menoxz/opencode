import { createEffect, createSignal, onCleanup } from "solid-js"

/**
 * `usePopover` — l'état d'un panneau qui se ferme **dès qu'on clique ailleurs**.
 *
 * Trois sélecteurs de l'écran de départ (dossier, agent, modèle) ouvraient un panneau qui ne se fermait
 * que sur son propre déclencheur ou sur `Échap`. Cliquer dans le champ laissait donc le menu ouvert
 * par-dessus la saisie (constaté le 2026-11-04) : deux surfaces actives pour une seule intention.
 *
 * Trois décisions :
 *  - **`pointerdown` en capture, pas `click`.** Fermer sur `click` laisserait le menu ouvert pendant
 *    tout l'appui, et un clic sur un bouton situé dessous fermerait puis activerait — l'action partirait
 *    sans qu'on l'ait visée. `pointerdown` ferme avant que quoi que ce soit d'autre ne réagisse.
 *  - **Le déclencheur est dans l'hôte.** La zone qui ne ferme pas est l'élément fourni par `ref` ; le
 *    bouton y étant, son clic continue de basculer au lieu de fermer puis rouvrir.
 *  - **`Échap` ferme aussi.** Sans lui, un panneau ne se fermerait qu'à la souris.
 *
 * Le contrat est minimal : `open`, `setOpen`, `close`, `toggle`, et `ref` à poser sur l'hôte.
 */
export function usePopover() {
  const [open, setOpen] = createSignal(false)
  let host: HTMLElement | undefined

  const close = () => setOpen(false)
  const toggle = () => setOpen((current) => !current)

  const ref = (element: HTMLElement) => {
    host = element
  }

  createEffect(() => {
    if (!open()) return

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target
      if (target instanceof Node && host?.contains(target)) return
      setOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false)
    }

    document.addEventListener("pointerdown", onPointerDown, true)
    document.addEventListener("keydown", onKeyDown)
    onCleanup(() => {
      document.removeEventListener("pointerdown", onPointerDown, true)
      document.removeEventListener("keydown", onKeyDown)
    })
  })

  return { open, setOpen, close, toggle, ref }
}
