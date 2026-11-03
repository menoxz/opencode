import { describe, expect, test, vi } from "vitest"
import { render } from "solid-js/web"
import { Row } from "./row"
import { Spinner } from "./spinner"

/**
 * `Row` et `Spinner` — les deux pièces dont la sidebar dépend.
 *
 * Ce qui est vérifié ici n'est pas cosmétique : ce sont les trois décisions de la revue de qualité
 * (l'action ne fait pas sauter la ligne, l'actif se marque sans couleur, « en cours » est un spinner)
 * plus le comportement clavier d'une ligne cliquable.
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
  test("rend le libellé, la métadonnée et l'élément de tête", () => {
    const { root, dispose } = mount(() => <Row label="session A" meta="2h" leading={<span>•</span>} />)
    expect(root.querySelector(".ui-row-label")?.textContent).toBe("session A")
    expect(root.querySelector(".ui-row-meta")?.textContent).toBe("2h")
    expect(root.querySelector(".ui-row-leading")?.textContent).toBe("•")
    dispose()
  })

  test("sans onClick, la ligne n'est pas un bouton", () => {
    const { root, dispose } = mount(() => <Row label="outil" />)
    const row = root.querySelector(".ui-row")!
    expect(row.getAttribute("role")).toBeNull()
    expect(row.getAttribute("tabindex")).toBeNull()
    dispose()
  })

  test("avec onClick : rôle bouton, clic et clavier déclenchent", () => {
    const onClick = vi.fn()
    const { root, dispose } = mount(() => <Row label="session" onClick={onClick} />)
    const row = root.querySelector(".ui-row") as HTMLElement
    expect(row.getAttribute("role")).toBe("button")
    row.click()
    expect(onClick).toHaveBeenCalledTimes(1)
    row.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))
    expect(onClick).toHaveBeenCalledTimes(2)
    row.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true }))
    expect(onClick).toHaveBeenCalledTimes(3)
    dispose()
  })

  test("désactivée : pas de rôle bouton, et le clic n'a aucun effet", () => {
    const onClick = vi.fn()
    const { root, dispose } = mount(() => <Row label="session" disabled onClick={onClick} />)
    const row = root.querySelector(".ui-row") as HTMLElement
    expect(row.getAttribute("role")).toBeNull()
    expect(row.getAttribute("aria-disabled")).toBe("true")
    row.click()
    expect(onClick).not.toHaveBeenCalled()
    dispose()
  })

  test("l'actif se marque par une classe, jamais par une couleur propre", () => {
    const { root, dispose } = mount(() => <Row label="session" active />)
    const row = root.querySelector(".ui-row")!
    expect(row.classList.contains("is-active")).toBe(true)
    expect(row.getAttribute("aria-current")).toBe("true")
    dispose()
  })

  test("en cours : un spinner occupe l'emplacement d'état", () => {
    const { root, dispose } = mount(() => <Row label="session" busy />)
    const status = root.querySelector('.ui-row-trailing [role="status"]')
    expect(status).not.toBeNull()
    expect(status?.getAttribute("aria-label")).toBe("in progress")
    dispose()
  })

  test("l'action est rendue et sa place est réservée (pas de display: none)", () => {
    const { root, dispose } = mount(() => <Row label="session" action={<button>rename</button>} />)
    const slot = root.querySelector(".ui-row-action")
    expect(slot).not.toBeNull()
    expect(slot?.querySelector("button")?.textContent).toBe("rename")
    // Le créneau doit exister dans le flux, sinon la ligne saute au survol.
    expect(getComputedStyle(slot as Element).display).not.toBe("none")
    dispose()
  })

  test("niveau session : classe d'indentation", () => {
    const { root, dispose } = mount(() => <Row label="session" depth={1} />)
    expect(root.querySelector(".ui-row")!.classList.contains("is-nested")).toBe(true)
    dispose()
  })
})

describe("Spinner", () => {
  test("expose un état accessible et n'expose pas le dessin", () => {
    const { root, dispose } = mount(() => <Spinner label="loading sessions" />)
    const status = root.querySelector('[role="status"]')!
    expect(status.getAttribute("aria-label")).toBe("loading sessions")
    expect(status.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true")
    dispose()
  })
})
