import { describe, expect, test, vi } from "vitest"
import { render } from "solid-js/web"
import { Row } from "./row"

/**
 * `Row` — la ligne de liste, testée sur sa **structure d'accessibilité**.
 *
 * La raison de ces tests est un défaut mesuré le 2026-11-03 : la ligne portait `role="button"` et
 * contenait ses commandes, si bien que son nom accessible valait « New session 34m Delete? Confirm
 * deleting New session Cancel » — tout son contenu concaténé. Un bouton dans un bouton est invalide.
 *
 * Ce qui est donc vérifié : le geste principal est un **vrai** `<button>` (donc `Entrée`, `Espace`,
 * focus et désactivation natifs), les commandes sont **dehors**, et le conteneur ne porte ni rôle ni
 * arrêt de tabulation.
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

describe("Row", () => {
  test("affiche icône, libellé, méta", () => {
    const { root, dispose } = mount(() => (
      <Row leading={<span>•</span>} label="session A" meta="2h" />
    ))
    expect(root.querySelector(".ui-row-label")?.textContent).toBe("session A")
    expect(root.querySelector(".ui-row-meta")?.textContent).toBe("2h")
    expect(root.querySelector(".ui-row-leading")?.textContent).toBe("•")
    dispose()
  })

  test("sans action, le conteneur n'est ni un bouton ni tabulable", () => {
    const { root, dispose } = mount(() => <Row label="inerte" />)
    const container = root.querySelector(".ui-row")!
    expect(container.getAttribute("role")).toBeNull()
    expect(container.getAttribute("tabindex")).toBeNull()
    // Le geste principal existe quand même, mais il est désactivé faute de `onClick`.
    expect((root.querySelector(".ui-row-main") as HTMLButtonElement).disabled).toBe(true)
    dispose()
  })

  test("avec action, le geste principal est un bouton natif, et il est nommé", () => {
    const onClick = vi.fn()
    const { root, dispose } = mount(() => <Row label="ouvrable" onClick={onClick} />)

    const main = root.querySelector(".ui-row-main") as HTMLButtonElement
    expect(main.tagName).toBe("BUTTON")
    expect(main.getAttribute("role")).toBeNull()
    expect(main.textContent).toContain("ouvrable")

    main.dispatchEvent(new MouseEvent("click", { bubbles: true }))
    expect(onClick).toHaveBeenCalled()
    dispose()
  })

  test("les commandes sont des frères du geste, pas ses enfants", () => {
    const { root, dispose } = mount(() => (
      <Row label="avec commandes" onClick={() => {}} action={<button aria-label="Supprimer">x</button>} />
    ))

    const main = root.querySelector(".ui-row-main") as HTMLButtonElement
    const command = root.querySelector('[aria-label="Supprimer"]')

    expect(command).not.toBeNull()
    // Le point du correctif : aucune commande n'est imbriquée dans le bouton principal.
    expect(main.contains(command!)).toBe(false)
    // Donc le nom accessible du bouton ne contient pas la commande.
    expect(main.textContent).not.toContain("Supprimer")
    dispose()
  })

  test("désactivé : le bouton est désactivé, pas seulement grisé", () => {
    const onClick = vi.fn()
    const { root, dispose } = mount(() => <Row label="indispo" disabled onClick={onClick} />)
    const main = root.querySelector(".ui-row-main") as HTMLButtonElement
    expect(main.disabled).toBe(true)
    expect(root.querySelector(".ui-row")?.classList.contains("is-disabled")).toBe(true)
    dispose()
  })

  test("actif : aria-current sur le geste principal", () => {
    const { root, dispose } = mount(() => <Row label="actif" active onClick={() => {}} />)
    expect(root.querySelector(".ui-row")?.classList.contains("is-active")).toBe(true)
    expect(root.querySelector(".ui-row-main")?.getAttribute("aria-current")).toBe("true")
    dispose()
  })

  test("occupé : l'indicateur porte un nom, et le bouton se déclare occupé", () => {
    const { root, dispose } = mount(() => <Row label="en cours" busy onClick={() => {}} />)
    const status = root.querySelector('.ui-row [role="status"]')
    expect(status).not.toBeNull()
    expect(status?.getAttribute("aria-label")).toContain("en cours")
    expect(root.querySelector(".ui-row-main")?.getAttribute("aria-busy")).toBe("true")
    dispose()
  })

  test("niveau session : la classe est portée par le conteneur", () => {
    const { root, dispose } = mount(() => <Row label="niveau 1" depth={1} />)
    expect(root.querySelector(".ui-row")!.classList.contains("is-nested")).toBe(true)
    dispose()
  })

  test("une seule ligne tabulable : `tabbable={false}` retire l'arrêt de tabulation", () => {
    const { root, dispose } = mount(() => <Row label="secondaire" tabbable={false} onClick={() => {}} />)
    expect((root.querySelector(".ui-row-main") as HTMLButtonElement).tabIndex).toBe(-1)
    dispose()
  })

  test("la clé de ligne est posée sur le bouton, pour le déplacement du focus", () => {
    const { root, dispose } = mount(() => <Row label="clé" rowKey="s:42" onClick={() => {}} />)
    expect(root.querySelector("[data-row-key]")?.getAttribute("data-row-key")).toBe("s:42")
    dispose()
  })
})
