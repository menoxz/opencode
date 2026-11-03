import { describe, expect, test, vi } from "vitest"
import { createSignal } from "solid-js"
import { render } from "solid-js/web"
import { Panel } from "./panel"
import { Sheet } from "./sheet"

/**
 * Les deux premières primitives du contrat, tenues par des tests de **comportement**.
 *
 * Ce qui est vérifié ici n'est pas décoratif : la tabulation piégée, le focus rendu à l'ouvreur et
 * `Échap` sont exactement ce qu'aucune des quatre feuilles existantes ne faisait. Un contrat qui ne
 * teste que le rendu aurait laissé passer les quatre.
 */

function mount(node: () => unknown) {
  const root = document.createElement("div")
  document.body.appendChild(root)
  const dispose = render(node as () => never, root)
  return { root, dispose: () => { dispose(); root.remove() } }
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

describe("Panel", () => {
  test("rend titre, corps, actions et pied", () => {
    const { root, dispose } = mount(() => (
      <Panel title="Documents" actions={<button>+</button>} footer={<span>2 fichiers</span>}>
        <p>corps</p>
      </Panel>
    ))
    expect(root.querySelector(".ui-panel-title")?.textContent).toBe("Documents")
    expect(root.querySelector(".ui-panel-body")?.textContent).toBe("corps")
    expect(root.querySelector(".ui-panel-actions button")).not.toBeNull()
    expect(root.querySelector(".ui-panel-foot")?.textContent).toBe("2 fichiers")
    dispose()
  })

  test("sans titre ni action, aucun en-tête n'est rendu", () => {
    const { root, dispose } = mount(() => <Panel>corps</Panel>)
    expect(root.querySelector(".ui-panel-head")).toBeNull()
    expect(root.querySelector(".ui-panel-foot")).toBeNull()
    dispose()
  })

  test("dense et plain changent la classe, pas la structure", () => {
    const { root, dispose } = mount(() => (
      <Panel dense tone="plain">
        corps
      </Panel>
    ))
    const panel = root.querySelector(".ui-panel")
    expect(panel?.classList.contains("is-dense")).toBe(true)
    expect(panel?.classList.contains("is-plain")).toBe(true)
    dispose()
  })
})

describe("Sheet", () => {
  test("fermée, elle ne rend rien", () => {
    const { root, dispose } = mount(() => (
      <Sheet open={false} title="Réglages" onClose={() => {}}>
        corps
      </Sheet>
    ))
    expect(root.querySelector('[role="dialog"]')).toBeNull()
    dispose()
  })

  test("ouverte, elle est un dialogue modal nommé", () => {
    const { root, dispose } = mount(() => (
      <Sheet open title="Réglages" onClose={() => {}}>
        corps
      </Sheet>
    ))
    const dialog = root.querySelector('[role="dialog"]')
    expect(dialog).not.toBeNull()
    expect(dialog?.getAttribute("aria-modal")).toBe("true")
    expect(dialog?.getAttribute("aria-label")).toBe("Réglages")
    expect(root.querySelector(".ui-sheet-body")?.textContent).toBe("corps")
    dispose()
  })

  test("Échap ferme", async () => {
    const onClose = vi.fn()
    const { dispose } = mount(() => (
      <Sheet open title="Réglages" onClose={onClose}>
        corps
      </Sheet>
    ))
    await tick()
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))
    expect(onClose).toHaveBeenCalledTimes(1)
    dispose()
  })

  test("le focus entre dans la feuille, et la tabulation y est piégée", async () => {
    const { root, dispose } = mount(() => (
      <Sheet open title="Réglages" onClose={() => {}} footer={<button id="pied">Enregistrer</button>}>
        <input id="dedans" />
      </Sheet>
    ))
    await tick()
    const focusables = [...root.querySelectorAll<HTMLElement>("button, input")]
    expect(focusables.length).toBe(3)
    // Le focus est posé sur le premier contrôle : sans cela, la feuille s'ouvre sans dire où l'on est.
    expect(document.activeElement).toBe(focusables[0])

    // Depuis le dernier, Tab revient au premier au lieu de sortir dans la page.
    focusables[focusables.length - 1].focus()
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }))
    expect(document.activeElement).toBe(focusables[0])

    // Depuis le premier, Maj+Tab va au dernier.
    focusables[0].focus()
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", shiftKey: true, bubbles: true }))
    expect(document.activeElement).toBe(focusables[focusables.length - 1])
    dispose()
  })

  test("le focus revient à l'ouvreur à la fermeture", async () => {
    const opener = document.createElement("button")
    document.body.appendChild(opener)
    opener.focus()
    expect(document.activeElement).toBe(opener)

    const [open, setOpen] = createSignal(true)
    const { dispose } = mount(() => (
      <Sheet open={open()} title="Réglages" onClose={() => setOpen(false)}>
        <button id="dedans">ok</button>
      </Sheet>
    ))
    await tick()
    expect(document.activeElement).not.toBe(opener)

    setOpen(false)
    await tick()
    expect(document.activeElement).toBe(opener)
    dispose()
    opener.remove()
  })
})
