import { describe, expect, test, vi } from "vitest"
import { createSignal } from "solid-js"
import { render } from "solid-js/web"
import { Drawer } from "./drawer"

/**
 * `Drawer` — ce qui est vérifié ici est exactement ce que `Sheet` ne peut pas faire : **ne pas
 * fermer**. Le reste (dialogue modal nommé, focus piégé, focus rendu) est le même contrat, tenu au
 * même endroit.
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

const tick = () => new Promise((resolve) => setTimeout(resolve, 0))
const escape = () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))

describe("Drawer", () => {
  test("fermé, il ne rend rien", () => {
    const { root, dispose } = mount(() => (
      <Drawer open={false} title="Permission required" onClose={() => {}}>
        corps
      </Drawer>
    ))
    expect(root.querySelector('[role="dialog"]')).toBeNull()
    dispose()
  })

  test("ouvert, c'est un dialogue modal nommé, collé au bord droit", () => {
    const { root, dispose } = mount(() => (
      <Drawer open title="Permission required" onClose={() => {}}>
        corps
      </Drawer>
    ))
    const dialog = root.querySelector('[role="dialog"]')
    expect(dialog).not.toBeNull()
    expect(dialog?.getAttribute("aria-modal")).toBe("true")
    expect(dialog?.getAttribute("aria-label")).toBe("Permission required")
    expect(root.querySelector(".ui-drawer-body")?.textContent).toBe("corps")
    dispose()
  })

  test("dismissable=false : Échap ne ferme pas", async () => {
    const onClose = vi.fn()
    const { dispose } = mount(() => (
      <Drawer open dismissable={false} title="Permission required" onClose={onClose}>
        corps
      </Drawer>
    ))
    await tick()
    escape()
    expect(onClose).not.toHaveBeenCalled()
    dispose()
  })

  test("dismissable=false : le clic sur le voile ne ferme pas", async () => {
    const onClose = vi.fn()
    const { root, dispose } = mount(() => (
      <Drawer open dismissable={false} title="Permission required" onClose={onClose}>
        corps
      </Drawer>
    ))
    await tick()
    root
      .querySelector(".ui-drawer-scrim")
      ?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }))
    expect(onClose).not.toHaveBeenCalled()
    dispose()
  })

  test("dismissable=false : aucun bouton de fermeture n'est rendu", () => {
    const { root, dispose } = mount(() => (
      <Drawer open dismissable={false} title="Permission required" onClose={() => {}}>
        corps
      </Drawer>
    ))
    expect(root.querySelector(".ui-drawer-close")).toBeNull()
    dispose()
  })

  test("dismissable=true : Échap ferme, et le voile aussi", async () => {
    const onClose = vi.fn()
    const { root, dispose } = mount(() => (
      <Drawer open title="Réglages" onClose={onClose}>
        corps
      </Drawer>
    ))
    await tick()
    expect(root.querySelector(".ui-drawer-close")).not.toBeNull()

    escape()
    expect(onClose).toHaveBeenCalledTimes(1)

    root
      .querySelector(".ui-drawer-scrim")
      ?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }))
    expect(onClose).toHaveBeenCalledTimes(2)
    dispose()
  })

  test("la tabulation est piégée dans le panneau", async () => {
    const { root, dispose } = mount(() => (
      <Drawer open title="Permission required" onClose={() => {}} footer={<button id="dernier">Reject</button>}>
        <input id="champ" />
      </Drawer>
    ))
    await tick()
    const items = [...root.querySelectorAll<HTMLElement>("input, button")]
    items[items.length - 1].focus()
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }))
    expect(document.activeElement).toBe(items[0])

    items[0].focus()
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", shiftKey: true, bubbles: true }))
    expect(document.activeElement).toBe(items[items.length - 1])
    dispose()
  })

  test("le focus revient à l'ouvreur à la fermeture", async () => {
    const opener = document.createElement("button")
    document.body.appendChild(opener)
    opener.focus()
    expect(document.activeElement).toBe(opener)

    const [open, setOpen] = createSignal(true)
    const { dispose } = mount(() => (
      <Drawer open={open()} title="Permission required" onClose={() => setOpen(false)}>
        <button id="dedans">ok</button>
      </Drawer>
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
