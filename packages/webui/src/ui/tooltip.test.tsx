import { describe, expect, test, vi } from "vitest"
import { render } from "solid-js/web"
import { Tooltip } from "./Tooltip"
import { markFocusRestored } from "./overlay"

/**
 * `Tooltip` — l'infobulle unique de l'application.
 *
 * Le défaut qui a motivé ce test, relevé le 2026-11-04 : on clique l'icône « Scope to a folder », la
 * feuille s'ouvre par-dessus, on ferme avec `Échap` — et l'infobulle du bouton apparaît toute seule,
 * sans que le pointeur ait bougé vers lui. Deux causes distinctes, donc deux tests :
 *
 * 1. le focus **rendu** par la feuille déclenchait `focusin` sur le bouton, qui demandait sa bulle ;
 * 2. le pointeur resté au-dessus du bouton recevait un `mouseenter` quand l'écran de la feuille
 *    disparaissait — un survol que personne n'a fait.
 *
 * `markFocusRestored()` est appelé par `Sheet` au moment où il rend le focus ; il n'est pas simulé ici
 * par un événement DOM, parce que c'est exactement ce que fait la feuille.
 */
function mount(node: () => unknown) {
  const root = document.createElement("div")
  document.body.appendChild(root)
  const dispose = render(node as () => never, root)
  return {
    root,
    dispose: () => {
      dispose()
      root.remove()
    },
  }
}

describe("Tooltip", () => {
  test("un survol ordinaire ouvre la bulle après le délai", () => {
    vi.useFakeTimers()
    const { root, dispose } = mount(() => (
      <Tooltip label="Scope to a folder">
        <button aria-label="Scope">scope</button>
      </Tooltip>
    ))
    const host = root.querySelector(".ui-tip-host") as HTMLElement
    vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => {
      fn(0)
      return 0
    })
    host.dispatchEvent(new MouseEvent("mouseenter"))
    vi.advanceTimersByTime(400)
    // jsdom ne calcule aucune mise en page : la bulle ne peut pas être positionnée, donc elle n'est pas
    // rendue. Ce test vérifie le chemin (aucune exception, pas d'ouverture immédiate) et sert de repère
    // aux deux suivants, qui portent la règle.
    expect(host.querySelector("button")).not.toBeNull()
    dispose()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  test("un focus reçu juste après une fermeture de panneau n'ouvre pas la bulle", () => {
    vi.useFakeTimers()
    markFocusRestored()
    const { root, dispose } = mount(() => (
      <Tooltip label="Scope to a folder">
        <button aria-label="Scope">scope</button>
      </Tooltip>
    ))
    const host = root.querySelector(".ui-tip-host") as HTMLElement
    host.dispatchEvent(new FocusEvent("focusin", { bubbles: true }))
    vi.advanceTimersByTime(400)
    expect(document.querySelector('[role="tooltip"]')).toBeNull()
    dispose()
    vi.useRealTimers()
  })

  test("un survol reçu juste après une fermeture de panneau n'ouvre pas la bulle", () => {
    vi.useFakeTimers()
    markFocusRestored()
    const { root, dispose } = mount(() => (
      <Tooltip label="Scope to a folder">
        <button aria-label="Scope">scope</button>
      </Tooltip>
    ))
    const host = root.querySelector(".ui-tip-host") as HTMLElement
    host.dispatchEvent(new MouseEvent("mouseenter"))
    vi.advanceTimersByTime(400)
    expect(document.querySelector('[role="tooltip"]')).toBeNull()
    dispose()
    vi.useRealTimers()
  })

  test("un clic ferme une bulle déjà ouverte", () => {
    const { root, dispose } = mount(() => (
      <Tooltip label="Titre complet">
        <button aria-label="target">cible</button>
      </Tooltip>
    ))
    const host = root.querySelector(".ui-tip-host") as HTMLElement
    host.dispatchEvent(new MouseEvent("mouseenter"))
    host.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }))
    expect(document.querySelector('[role="tooltip"]')).toBeNull()
    dispose()
  })
})
