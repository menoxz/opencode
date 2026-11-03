import { beforeEach, describe, expect, test, vi } from "vitest"
import { render } from "solid-js/web"
import { Rail } from "./Rail"
import type { ProjectGroup } from "./model"
import { RAIL_STORAGE_KEY } from "./persist"

/**
 * La sidebar **opérable**, tenue par des tests de comportement.
 *
 * Ce qui est vérifié ici n'est pas le dessin : c'est ce qui manquait et qu'aucune capture ne pouvait
 * montrer — un projet qui s'ouvre, un filtre qui mord, un résumé qui va **dans les deux sens**, une
 * ligne qui répond à Entrée, un `aria-expanded` qui dit la vérité, une erreur qui s'affiche avec sa
 * reprise, et un état qui survit au rechargement.
 *
 * `localStorage.clear()` avant chaque test : la persistance écrirait sinon l'état d'un test dans le
 * suivant, et un test vert par héritage ne prouve rien.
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

const session = (id: string, title: string, updatedAt = Date.now()) => ({ id, title, updatedAt })

const groups = (): ProjectGroup[] => [
  { id: "p1", name: "opencode-fork", sessions: [session("s1", "Salut"), session("s2", "Binaire déployé")] },
  { id: "p2", name: "auxiflow", sessions: [session("s3", "Conteneurs")] },
]

function railProps(overrides: Record<string, unknown> = {}) {
  return {
    identity: <span>brand</span>,
    groups: groups(),
    state: "ready" as const,
    onNewSession: vi.fn(),
    onSelectSession: vi.fn(),
    onServer: vi.fn(),
    onHide: vi.fn(),
    onRetry: vi.fn(),
    ...overrides,
  }
}

const click = (element: Element | null) => {
  element?.dispatchEvent(new MouseEvent("click", { bubbles: true }))
}

beforeEach(() => {
  localStorage.clear()
})

describe("Rail", () => {
  test("rend un projet par groupe, replié, avec l'âge de sa session la plus récente", () => {
    const { root, dispose } = mount(() => <Rail {...railProps()} />)
    const labels = [...root.querySelectorAll(".rail-group > .ui-row .ui-row-label")].map((node) => node.textContent)
    expect(labels).toEqual(["opencode-fork", "auxiflow"])
    expect(root.querySelector(".ui-row-meta")?.textContent).toMatch(/now|m|h|d/)
    expect([...root.querySelectorAll(".ui-row-label")].map((node) => node.textContent)).not.toContain("Salut")
    dispose()
  })

  test("cliquer un projet le déplie et met aria-expanded à jour", () => {
    const { root, dispose } = mount(() => <Rail {...railProps()} />)

    const project = root.querySelector(".rail-group > .ui-row")
    expect(project?.getAttribute("aria-expanded")).toBe("false")

    click(project)

    expect(project?.getAttribute("aria-expanded")).toBe("true")
    expect([...root.querySelectorAll(".ui-row-label")].map((node) => node.textContent)).toContain("Salut")
    dispose()
  })

  test("l'en-tête est hors du conteneur qui défile", () => {
    const { root, dispose } = mount(() => <Rail {...railProps()} />)

    const nav = root.querySelector(".rail-nav") as HTMLElement
    const body = root.querySelector(".rail-body") as HTMLElement
    const head = root.querySelector(".rail-nav-head-group") as HTMLElement

    // Mesuré avant correction : l'en-tête était DANS le conteneur défilant et sortait de l'écran.
    expect(nav.contains(head)).toBe(true)
    expect(body.contains(head)).toBe(false)
    dispose()
  })

  test("cliquer une session appelle l'intention de sélection", () => {
    const props = railProps()
    const { root, dispose } = mount(() => <Rail {...props} />)

    click(root.querySelector(".rail-group > .ui-row"))
    click([...root.querySelectorAll(".ui-row.is-nested")][0])

    expect(props.onSelectSession).toHaveBeenCalledWith("s1")
    dispose()
  })

  test("Entrée sur une ligne de session déclenche la même intention que le clic", () => {
    const props = railProps()
    const { root, dispose } = mount(() => <Rail {...props} />)

    click(root.querySelector(".rail-group > .ui-row"))
    const first = [...root.querySelectorAll(".ui-row.is-nested")][0]
    first.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))

    expect(props.onSelectSession).toHaveBeenCalledWith("s1")
    dispose()
  })

  test("la recherche filtre au vol et ne garde que ce qui correspond", () => {
    const { root, dispose } = mount(() => <Rail {...railProps()} />)

    click(root.querySelector('button[aria-label="Search"]'))
    const input = root.querySelector("input.rail-search") as HTMLInputElement
    expect(input).not.toBeNull()

    input.value = "binaire"
    input.dispatchEvent(new Event("input", { bubbles: true }))

    const projects = [...root.querySelectorAll(".rail-group > .ui-row .ui-row-label")].map((node) => node.textContent)
    expect(projects).toEqual(["opencode-fork"])
    dispose()
  })

  test("⌘K ouvre la recherche, y place le focus, et le champ est nommé", async () => {
    const { root, dispose } = mount(() => <Rail {...railProps()} />)

    expect(root.querySelector("input.rail-search")).toBeNull()
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", metaKey: true, bubbles: true }))
    await new Promise((resolve) => setTimeout(resolve, 0))

    const input = root.querySelector("input.rail-search") as HTMLInputElement
    expect(input).not.toBeNull()
    // Le focus, et pas seulement l'affichage : sans lui, le raccourci oblige à tabuler pour écrire.
    expect(document.activeElement).toBe(input)
    expect(input.getAttribute("aria-label")).toBe("Filter sessions")
    dispose()
  })

  test("un filtre sans résultat montre l'état vide avec l'action de le vider", () => {
    const { root, dispose } = mount(() => <Rail {...railProps()} />)

    click(root.querySelector('button[aria-label="Search"]'))
    const input = root.querySelector("input.rail-search") as HTMLInputElement
    input.value = "zzz"
    input.dispatchEvent(new Event("input", { bubbles: true }))

    expect(root.querySelector(".rail-state-text")?.textContent).toMatch(/Nothing matches/)
    const clear = [...root.querySelectorAll(".ui-row")].find((row) => row.textContent?.includes("Clear the filter"))
    expect(clear).toBeDefined()

    click(clear ?? null)
    expect(root.querySelector(".rail-state-text")).toBeNull()
    dispose()
  })

  test("le résumé des sessions va dans les deux sens", () => {
    const many = Array.from({ length: 6 }, (_, index) => session(`s${index}`, `session ${index}`))
    const { root, dispose } = mount(() => (
      <Rail {...railProps({ groups: [{ id: "p1", name: "gros", sessions: many }] })} />
    ))

    click(root.querySelector(".rail-group > .ui-row"))

    const more = root.querySelector(".rail-more") as HTMLButtonElement
    expect(more.textContent).toMatch(/Show 3 more sessions/)
    expect(more.getAttribute("aria-expanded")).toBe("false")

    click(more)
    expect([...root.querySelectorAll(".ui-row.is-nested")]).toHaveLength(6)
    expect(more.textContent).toBe("Show less")
    expect(more.getAttribute("aria-expanded")).toBe("true")

    // Le retour : c'est le défaut mesuré avant correction, un résumé à sens unique.
    click(more)
    expect([...root.querySelectorAll(".ui-row.is-nested")]).toHaveLength(3)
    expect(more.textContent).toMatch(/Show 3 more sessions/)
    dispose()
  })

  test("les projets ouverts survivent au rechargement", () => {
    const first = mount(() => <Rail {...railProps()} />)
    click(first.root.querySelector(".rail-group > .ui-row"))
    expect(JSON.parse(localStorage.getItem(RAIL_STORAGE_KEY) ?? "{}").open).toEqual(["p1"])
    first.dispose()

    const second = mount(() => <Rail {...railProps()} />)
    expect(second.root.querySelector(".rail-group > .ui-row")?.getAttribute("aria-expanded")).toBe("true")
    expect([...second.root.querySelectorAll(".ui-row-label")].map((n) => n.textContent)).toContain("Salut")
    second.dispose()
  })

  test("les sessions dépliées sont un groupe nommé par son projet", () => {
    const { root, dispose } = mount(() => <Rail {...railProps()} />)
    click(root.querySelector(".rail-group > .ui-row"))

    const group = root.querySelector('.rail-sessions[role="group"]')
    expect(group?.getAttribute("aria-label")).toBe("opencode-fork")
    expect(group?.querySelectorAll(".ui-row.is-nested").length).toBe(2)
    dispose()
  })

  test("l'état d'erreur affiche le message et une reprise", () => {
    const props = railProps({ state: "error" as const, error: "HTTP 500 on GET /session" })
    const { root, dispose } = mount(() => <Rail {...props} />)

    expect(root.querySelector(".rail-state-error")?.textContent).toBe("HTTP 500 on GET /session")
    click(root.querySelector(".rail-state-action"))
    expect(props.onRetry).toHaveBeenCalled()
    dispose()
  })

  test("l'état de chargement montre des squelettes et se déclare occupé", () => {
    const { root, dispose } = mount(() => <Rail {...railProps({ state: "loading" as const, groups: [] })} />)

    expect(root.querySelectorAll(".rail-skeleton")).toHaveLength(3)
    expect(root.querySelector(".rail-nav")?.getAttribute("aria-busy")).toBe("true")
    expect(root.querySelector(".rail-state-text")).toBeNull()
    dispose()
  })

  test("la session active est marquée pour le lecteur d'écran", () => {
    const { root, dispose } = mount(() => <Rail {...railProps({ activeProjectId: "p1", activeSessionId: "s1" })} />)

    const active = root.querySelector('.ui-row.is-nested[aria-current="true"]')
    expect(active?.textContent).toContain("Salut")

    const owner = root.querySelector('.rail-group > .ui-row[aria-current="true"]')
    expect(owner?.textContent).toContain("opencode-fork")
    dispose()
  })
})
