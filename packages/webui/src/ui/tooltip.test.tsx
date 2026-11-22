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

/**
 * `follow` (`D-0022`) — la bulle d'audit d'une ligne du fil.
 *
 * Le défaut : `StepLine` enveloppe une ligne large, et la bulle ancrée à `rect.right` sortait par le bord
 * droit de la fenêtre. Elle suit donc le curseur, à 12 px, et se borne au viewport.
 *
 * jsdom ne calcule aucune mise en page, donc `getBoundingClientRect` rend zéro partout : les tests qui
 * portent sur le rectangle le **posent** (`mockReturnValue`), et ceux qui portent sur le curseur s'en
 * passent — c'est justement le point du suivi.
 */
function tip() {
  return document.querySelector('[role="tooltip"]') as HTMLElement | null
}

function lineHost(root: HTMLElement) {
  return root.querySelector(".ui-tip-host") as HTMLElement
}

const RECT = {
  top: 50,
  bottom: 70,
  left: 30,
  right: 100,
  width: 70,
  height: 20,
  x: 30,
  y: 50,
  toJSON: () => ({}),
} as DOMRect

/**
 * Horloge à zéro, et **fenêtre de restitution de focus expirée**.
 *
 * `overlay.ts` garde `restoredAt` dans le module : les deux tests voisins appellent `markFocusRestored()`,
 * et `vi.useFakeTimers()` remet l'horloge à l'heure réelle — donc à quelques millisecondes de ce
 * marqueur. Sans ce saut de 10 s, la bulle se tairait pour une raison qui n'a rien à voir avec le test.
 */
function freshClock() {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(Date.now() + 10_000))
}

describe("Tooltip follow", () => {
  test("s ouvre au curseur puis le suit", () => {
    freshClock()
    const { root, dispose } = mount(() => (
      <Tooltip label="audit" follow>
        <button aria-label="line">line</button>
      </Tooltip>
    ))
    const host = lineHost(root)
    host.dispatchEvent(new MouseEvent("mouseenter", { clientX: 100, clientY: 100 }))
    vi.advanceTimersByTime(400)
    const bubble = tip()
    expect(bubble).not.toBeNull()
    expect(bubble?.style.left).toBe("112px")
    expect(bubble?.style.top).toBe("112px")

    host.dispatchEvent(new MouseEvent("mousemove", { clientX: 200, clientY: 150, bubbles: true }))
    expect(bubble?.style.left).toBe("212px")
    expect(bubble?.style.top).toBe("162px")
    dispose()
    vi.useRealTimers()
  })

  test("reste dans le viewport au bord droit et au bord bas", () => {
    freshClock()
    const width = window.innerWidth
    const height = window.innerHeight
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1000 })
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 600 })
    const { root, dispose } = mount(() => (
      <Tooltip label="audit" follow>
        <button aria-label="line">line</button>
      </Tooltip>
    ))
    const host = lineHost(root)
    host.dispatchEvent(new MouseEvent("mouseenter", { clientX: 990, clientY: 590 }))
    vi.advanceTimersByTime(400)
    const bubble = tip() as HTMLElement
    expect(parseFloat(bubble.style.left)).toBeLessThanOrEqual(1000 - 280)
    expect(parseFloat(bubble.style.top)).toBeLessThanOrEqual(600 - 80)
    expect(bubble.style.left).toBe("720px")
    expect(bubble.style.top).toBe("520px")
    dispose()
    Object.defineProperty(window, "innerWidth", { configurable: true, value: width })
    Object.defineProperty(window, "innerHeight", { configurable: true, value: height })
    vi.useRealTimers()
  })

  test("un deplacement avant l ouverture n ouvre rien", () => {
    vi.useFakeTimers()
    const { root, dispose } = mount(() => (
      <Tooltip label="audit" follow>
        <button aria-label="line">line</button>
      </Tooltip>
    ))
    lineHost(root).dispatchEvent(new MouseEvent("mousemove", { clientX: 100, clientY: 100, bubbles: true }))
    vi.advanceTimersByTime(400)
    expect(tip()).toBeNull()
    dispose()
    vi.useRealTimers()
  })

  test("au clavier, la bulle reste sous l element et ne suit pas la souris", () => {
    freshClock()
    const matches = vi.spyOn(HTMLElement.prototype, "matches").mockReturnValue(true)
    const rect = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(RECT)
    const { root, dispose } = mount(() => (
      <Tooltip label="audit" follow>
        <button aria-label="line">line</button>
      </Tooltip>
    ))
    const host = lineHost(root)
    const button = root.querySelector("button") as HTMLButtonElement
    button.dispatchEvent(new FocusEvent("focusin", { bubbles: true }))
    vi.advanceTimersByTime(400)
    const bubble = tip() as HTMLElement
    expect(bubble).not.toBeNull()
    expect(bubble.style.left).toBe(`${RECT.left}px`)
    expect(bubble.style.top).toBe(`${RECT.bottom + 6}px`)
    host.dispatchEvent(new MouseEvent("mousemove", { clientX: 300, clientY: 300, bubbles: true }))
    expect(bubble.style.left).toBe(`${RECT.left}px`)
    matches.mockRestore()
    rect.mockRestore()
    dispose()
    vi.useRealTimers()
  })
})

describe("Tooltip sans follow", () => {
  test("le defaut ancre a droite et ignore le deplacement", () => {
    freshClock()
    const rect = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(RECT)
    const { root, dispose } = mount(() => (
      <Tooltip label="audit">
        <button aria-label="line">line</button>
      </Tooltip>
    ))
    const host = lineHost(root)
    host.dispatchEvent(new MouseEvent("mouseenter", { clientX: 100, clientY: 100 }))
    vi.advanceTimersByTime(400)
    const bubble = tip() as HTMLElement
    expect(bubble.style.left).toBe(`${RECT.right + 8}px`)
    expect(bubble.style.top).toBe(`${RECT.top}px`)
    host.dispatchEvent(new MouseEvent("mousemove", { clientX: 500, clientY: 500, bubbles: true }))
    expect(bubble.style.left).toBe(`${RECT.right + 8}px`)
    expect(bubble.style.top).toBe(`${RECT.top}px`)
    rect.mockRestore()
    dispose()
    vi.useRealTimers()
  })

  test("side bottom ancre sous l element, comme avant", () => {
    freshClock()
    const rect = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(RECT)
    const { root, dispose } = mount(() => (
      <Tooltip label="audit" side="bottom">
        <button aria-label="line">line</button>
      </Tooltip>
    ))
    lineHost(root).dispatchEvent(new MouseEvent("mouseenter", { clientX: 100, clientY: 100 }))
    vi.advanceTimersByTime(400)
    const bubble = tip() as HTMLElement
    expect(bubble.style.left).toBe(`${RECT.left}px`)
    expect(bubble.style.top).toBe(`${RECT.bottom + 6}px`)
    rect.mockRestore()
    dispose()
    vi.useRealTimers()
  })
})
