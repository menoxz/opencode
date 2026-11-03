import { describe, expect, test, vi } from "vitest"
import { render } from "solid-js/web"
import { Rail } from "./Rail"
import type { ProjectGroup } from "./model"

/**
 * La sidebar **opérable**, tenue par des tests de comportement.
 *
 * Ce qui est vérifié ici n'est pas le dessin : c'est ce qui manquait le 2026-11-03 et qu'aucune
 * capture ne pouvait montrer — un projet qui s'ouvre, un filtre qui mord, un résumé qui rend les
 * sessions cachées, une ligne qui répond à Entrée, un `aria-expanded` qui dit la vérité, une erreur
 * qui s'affiche avec sa reprise.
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
    onToggleProject: vi.fn(),
    onShowMore: vi.fn(),
    onServer: vi.fn(),
    onHide: vi.fn(),
    onRetry: vi.fn(),
    ...overrides,
  }
}

const click = (element: Element | null) => {
  element?.dispatchEvent(new MouseEvent("click", { bubbles: true }))
}

describe("Rail", () => {
  test("rend un projet par groupe, replié, avec l'âge de sa session la plus récente", () => {
    const { root, dispose } = mount(() => <Rail {...railProps()} />)
    const labels = [...root.querySelectorAll(".rail-group > .ui-row .ui-row-label")].map((node) => node.textContent)
    expect(labels).toEqual(["opencode-fork", "auxiflow"])
    // Replié : une métadonnée d'âge est visible, les sessions ne le sont pas.
    expect(root.querySelector(".ui-row-meta")?.textContent).toMatch(/now|m|h|d/)
    expect([...root.querySelectorAll(".ui-row-label")].map((node) => node.textContent)).not.toContain("Salut")
    dispose()
  })

  test("cliquer un projet le déplie et met aria-expanded à jour", () => {
    const props = railProps()
    const { root, dispose } = mount(() => <Rail {...props} />)

    const project = root.querySelector(".rail-group > .ui-row")
    expect(project?.getAttribute("aria-expanded")).toBe("false")

    click(project)

    expect(props.onToggleProject).toHaveBeenCalledWith("p1")
    expect(project?.getAttribute("aria-expanded")).toBe("true")
    expect([...root.querySelectorAll(".ui-row-label")].map((node) => node.textContent)).toContain("Salut")
    dispose()
  })

  test("cliquer une session appelle l'intention de sélection", () => {
    const props = railProps()
    const { root, dispose } = mount(() => <Rail {...props} />)

    click(root.querySelector(".rail-group > .ui-row"))
    const session = [...root.querySelectorAll(".ui-row.is-nested")][0]
    click(session)

    expect(props.onSelectSession).toHaveBeenCalledWith("s1")
    dispose()
  })

  test("Entrée sur une ligne de session déclenche la même intention que le clic", () => {
    const props = railProps()
    const { root, dispose } = mount(() => <Rail {...props} />)

    click(root.querySelector(".rail-group > .ui-row"))
    const session = [...root.querySelectorAll(".ui-row.is-nested")][0]
    session.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))

    expect(props.onSelectSession).toHaveBeenCalledWith("s1")
    dispose()
  })

  test("la recherche filtre au vol et ne garde que ce qui correspond", () => {
    const props = railProps()
    const { root, dispose } = mount(() => <Rail {...props} />)

    click(root.querySelector('button[aria-label="Search"]'))
    const input = root.querySelector("input.rail-search") as HTMLInputElement
    expect(input).not.toBeNull()

    input.value = "binaire"
    input.dispatchEvent(new Event("input", { bubbles: true }))

    const projects = [...root.querySelectorAll(".rail-group > .ui-row .ui-row-label")].map((node) => node.textContent)
    expect(projects).toEqual(["opencode-fork"])
    dispose()
  })

  test("⌘K ouvre la recherche, comme l'annonce l'infobulle de la loupe", () => {
    const props = railProps()
    const { root, dispose } = mount(() => <Rail {...props} />)

    expect(root.querySelector("input.rail-search")).toBeNull()

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", metaKey: true, bubbles: true }))

    expect(root.querySelector("input.rail-search")).not.toBeNull()
    dispose()
  })

  test("Ctrl+K aussi, et une frappe sans modificateur n'ouvre rien", () => {
    const props = railProps()
    const { root, dispose } = mount(() => <Rail {...props} />)

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", bubbles: true }))
    expect(root.querySelector("input.rail-search")).toBeNull()

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true }))
    expect(root.querySelector("input.rail-search")).not.toBeNull()
    dispose()
  })

  test("un filtre sans résultat montre l'état vide avec l'action de le vider", () => {
    const props = railProps()
    const { root, dispose } = mount(() => <Rail {...props} />)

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

  test("au-delà de trois sessions, le résumé révèle le reste", () => {
    const many = Array.from({ length: 6 }, (_, index) => session(`s${index}`, `session ${index}`))
    const props = railProps({ groups: [{ id: "p1", name: "gros", sessions: many }] })
    const { root, dispose } = mount(() => <Rail {...props} />)

    click(root.querySelector(".rail-group > .ui-row"))

    const more = root.querySelector(".rail-more") as HTMLButtonElement
    expect(more.textContent).toMatch(/Show 3 more sessions/)
    click(more)

    expect(props.onShowMore).toHaveBeenCalledWith("p1")
    expect([...root.querySelectorAll(".ui-row.is-nested")]).toHaveLength(6)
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

  test("l'état de chargement montre des squelettes, jamais une liste vide", () => {
    const props = railProps({ state: "loading" as const, groups: [] })
    const { root, dispose } = mount(() => <Rail {...props} />)

    expect(root.querySelectorAll(".rail-skeleton")).toHaveLength(3)
    expect(root.querySelector(".rail-state-text")).toBeNull()
    dispose()
  })

  test("la session active est marquée pour le lecteur d'écran", () => {
    const props = railProps({ activeProjectId: "p1", activeSessionId: "s1" })
    const { root, dispose } = mount(() => <Rail {...props} />)

    // Deux lignes portent `aria-current` quand projet et session sont actifs : la ligne du projet
    // s'ouvre, la ligne de la session dit où l'on est. On cible la session explicitement.
    const active = root.querySelector('.ui-row.is-nested[aria-current="true"]')
    expect(active).not.toBeNull()
    expect(active?.textContent).toContain("Salut")

    const owner = root.querySelector('.rail-group > .ui-row[aria-current="true"]')
    expect(owner).not.toBeNull()
    expect(owner?.textContent).toContain("opencode-fork")
    dispose()
  })
})
