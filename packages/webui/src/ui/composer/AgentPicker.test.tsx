import { describe, expect, test, vi } from "vitest"
import { render } from "solid-js/web"
import { AgentPicker, MENU_LIST_HEIGHT, menuMaxHeight, menuPlacement } from "./AgentPicker"
import type { AgentSummary } from "../../transport/agents"

/**
 * `AgentPicker` — placement du panneau (M2 de D-0009).
 *
 * Le défaut : le panneau s'ouvrait **toujours** vers le bas, y compris quand la pastille était près du
 * bas de la fenêtre. Il sortait alors du viewport, et le seul moyen de le lire était de re-défiler le
 * fil — ce qui déplace le déclencheur et referme le panneau. Deux choses sont vérifiées ici :
 *
 * 1. la décision de placement est une fonction pure, donc mesurable sans mise en page ;
 * 2. le composant mesure le déclencheur **à chaque ouverture** et n'écrit jamais sur le fil.
 *
 * jsdom ne calcule aucune mise en page : `getBoundingClientRect` est mocké dans le test, jamais dans le
 * composant. La hauteur du viewport est fixée de la même façon.
 */

const VIEWPORT = 768

const agents: AgentSummary[] = [
  { name: "build", description: "writes the code", mode: "primary" },
  { name: "plan", description: "plans the work", mode: "primary" },
]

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

const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

function setViewport(height: number) {
  Object.defineProperty(window, "innerHeight", { configurable: true, value: height })
}

/** Le déclencheur n'a pas de position en jsdom : on lui en donne une, comme le ferait le navigateur. */
function stubRect(element: Element, top: number, bottom: number) {
  element.getBoundingClientRect = () =>
    ({
      top,
      bottom,
      left: 0,
      right: 200,
      width: 200,
      height: bottom - top,
      x: 0,
      y: top,
      toJSON: () => ({}),
    }) as DOMRect
}

function chip(root: HTMLElement) {
  const element = root.querySelector("button.start-chip")
  if (!element) throw new Error("déclencheur absent")
  return element
}

function menu(root: HTMLElement) {
  return root.querySelector('[role="dialog"]') as HTMLElement | null
}

async function openPicker(root: HTMLElement) {
  chip(root).dispatchEvent(new MouseEvent("click", { bubbles: true }))
  await tick()
}

describe("menuPlacement", () => {
  test("la liste tient sous le déclencheur : le panneau s'ouvre vers le bas", () => {
    const anchor = { top: 100, bottom: 140 }
    expect(VIEWPORT - anchor.bottom).toBeGreaterThanOrEqual(MENU_LIST_HEIGHT)
    expect(menuPlacement(anchor, VIEWPORT, MENU_LIST_HEIGHT)).toBe("down")
    // La place réelle du côté bas, moins la marge de 8 px.
    expect(menuMaxHeight(anchor, VIEWPORT, "down")).toBe(VIEWPORT - 140 - 8)
  })

  test("l'espace sous le déclencheur manque mais le dessus le porte : le panneau s'ouvre vers le haut", () => {
    const anchor = { top: 600, bottom: 632 }
    expect(VIEWPORT - anchor.bottom).toBeLessThan(MENU_LIST_HEIGHT)
    expect(anchor.top).toBeGreaterThanOrEqual(MENU_LIST_HEIGHT)
    expect(menuPlacement(anchor, VIEWPORT, MENU_LIST_HEIGHT)).toBe("up")
    // Le dessus offre plus que la liste : sa hauteur pleine reste possible.
    expect(menuMaxHeight(anchor, VIEWPORT, "up")).toBeGreaterThanOrEqual(MENU_LIST_HEIGHT)
  })

  test("ni dessous ni dessus ne portent la liste : vers le haut, hauteur réduite", () => {
    const anchor = { top: 120, bottom: 700 }
    expect(menuPlacement(anchor, VIEWPORT, MENU_LIST_HEIGHT)).toBe("up")
    const max = menuMaxHeight(anchor, VIEWPORT, "up")
    expect(max).toBeLessThan(MENU_LIST_HEIGHT)
    expect(max).toBe(112)
  })

  test("la mesure ne descend jamais sous zéro", () => {
    expect(menuMaxHeight({ top: 4, bottom: 40 }, VIEWPORT, "up")).toBe(0)
  })
})

describe("AgentPicker", () => {
  test("déclencheur près du bas : le panneau s'ouvre au-dessus et sa hauteur est plafonnée", async () => {
    setViewport(VIEWPORT)
    const { root, dispose } = mount(() => <AgentPicker agents={agents} onAgent={() => {}} />)
    stubRect(chip(root), 700, 732)

    await openPicker(root)

    const host = root.querySelector(".start-picker") as HTMLElement
    expect(host.classList.contains("start-picker-up")).toBe(true)
    const panel = menu(root)
    expect(panel).not.toBeNull()
    // Le dessus offre 692 px : la liste garde sa hauteur, c'est le panneau qui garde la mesure.
    expect(panel?.style.getPropertyValue("--start-menu-max")).toBe("692px")
    dispose()
  })

  test("déclencheur près du haut : rien ne change, le panneau reste sous la pastille", async () => {
    setViewport(VIEWPORT)
    const { root, dispose } = mount(() => <AgentPicker agents={agents} onAgent={() => {}} />)
    stubRect(chip(root), 40, 72)

    await openPicker(root)

    const host = root.querySelector(".start-picker") as HTMLElement
    expect(host.classList.contains("start-picker-up")).toBe(false)
    expect(menu(root)?.style.getPropertyValue("--start-menu-max")).toBe("688px")
    dispose()
  })

  test("la mesure est refaite à chaque ouverture, pas au montage", async () => {
    setViewport(VIEWPORT)
    const { root, dispose } = mount(() => <AgentPicker agents={agents} onAgent={() => {}} />)
    stubRect(chip(root), 40, 72)
    await openPicker(root)
    expect((root.querySelector(".start-picker") as HTMLElement).classList.contains("start-picker-up")).toBe(false)

    await openPicker(root) // referme
    expect(menu(root)).toBeNull()

    stubRect(chip(root), 700, 732) // le fil a défilé entre-temps : la pastille est descendue
    await openPicker(root)
    expect((root.querySelector(".start-picker") as HTMLElement).classList.contains("start-picker-up")).toBe(true)
    dispose()
  })

  test("ouvrir le panneau ne déplace pas le fil", async () => {
    setViewport(VIEWPORT)
    const attempts: string[] = []
    const fil = document.createElement("div")
    // Le conteneur factice : toute écriture de `scrollTop` y est comptée.
    Object.defineProperty(fil, "scrollTop", {
      configurable: true,
      get: () => 0,
      set: (value: number) => attempts.push(`scrollTop=${value}`),
    })
    const root = document.createElement("div")
    fil.appendChild(root)
    document.body.appendChild(fil)
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => {})
    const scrollIntoView =
      typeof Element.prototype.scrollIntoView === "function"
        ? vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(() => {})
        : undefined

    const dispose = render(
      () => <AgentPicker agents={agents} onAgent={() => {}} />,
      root,
    )
    stubRect(chip(root), 700, 732)

    await openPicker(root)
    expect(menu(root)).not.toBeNull()

    expect(fil.scrollTop).toBe(0)
    expect(attempts).toEqual([])
    expect(scrollTo).not.toHaveBeenCalled()
    if (scrollIntoView) expect(scrollIntoView).not.toHaveBeenCalled()

    dispose()
    scrollTo.mockRestore()
    scrollIntoView?.mockRestore()
    fil.remove()
  })

  test("les libellés et les rôles du panneau ne changent pas", async () => {
    setViewport(VIEWPORT)
    const { root, dispose } = mount(() => <AgentPicker agents={agents} agent="build" onAgent={() => {}} />)
    stubRect(chip(root), 40, 72)

    expect(chip(root).getAttribute("aria-haspopup")).toBe("listbox")
    expect(chip(root).textContent).toContain("build")

    await openPicker(root)

    const panel = menu(root)
    expect(panel?.getAttribute("aria-label")).toBe("Choose an agent")
    const list = root.querySelector('[role="listbox"]')
    expect(list?.getAttribute("aria-label")).toBe("Agents")
    expect(root.textContent).toContain("Default agent")
    expect(root.querySelectorAll('[role="option"]').length).toBe(agents.length + 1)
    dispose()
  })
})
