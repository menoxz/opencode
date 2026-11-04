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
    onArchive: vi.fn(),
    onArchived: vi.fn(),
    onHide: vi.fn(),
    onRetry: vi.fn(),
    ...overrides,
  }
}

/**
 * Clique la **cible réelle** d'une ligne.
 *
 * Depuis la correction d'accessibilité du 2026-11-03, le geste principal est un `<button
 * class="ui-row-main">` à l'intérieur du conteneur `.ui-row` — cliquer le conteneur ne déclenche donc
 * plus rien. Le helper traduit « cliquer la ligne » en « cliquer son bouton », pour que les tests
 * expriment l'intention et pas la structure.
 */
const click = (element: Element | null) => {
  const target = element?.classList.contains("ui-row") ? (element.querySelector(".ui-row-main") ?? element) : element
  target?.dispatchEvent(new MouseEvent("click", { bubbles: true }))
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

    const project = root.querySelector(".rail-group > .ui-row .ui-row-main") as HTMLElement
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

  /**
   * `Entrée` ouvre une session — et c'est le **navigateur** qui le fait, pas mon code : le geste
   * principal est un `<button>` natif. jsdom ne simule pas ce comportement (un `KeyboardEvent`
   * synthétique ne produit pas de `click`), donc le test vérifie ce qui est réellement garanti ici :
   * la cible est un bouton natif, et il porte l'intention de sélection. La preuve du clavier complet
   * est celle du navigateur réel, relevée sur la page (voir le rapport).
   */
  test("la ligne de session est un bouton natif — donc Entrée et Espace l'activent", () => {
    const props = railProps()
    const { root, dispose } = mount(() => <Rail {...props} />)

    click(root.querySelector(".rail-group > .ui-row"))
    const first = root.querySelector(".ui-row.is-nested .ui-row-main") as HTMLButtonElement

    expect(first.tagName).toBe("BUTTON")
    expect(first.disabled).toBe(false)
    expect(first.tabIndex).toBeGreaterThanOrEqual(-1)

    first.dispatchEvent(new MouseEvent("click", { bubbles: true }))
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
    expect(second.root.querySelector(".rail-group > .ui-row .ui-row-main")?.getAttribute("aria-expanded")).toBe("true")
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

  test("le projet actif peut être replié : le geste passe avant la règle de l'actif", () => {
    // Le défaut signalé le 2026-11-03 : depuis le fil, le projet actif se rouvrait aussitôt.
    const { root, dispose } = mount(() => <Rail {...railProps({ activeProjectId: "p1", activeSessionId: "s1" })} />)

    const project = root.querySelector(".rail-group > .ui-row .ui-row-main") as HTMLElement
    expect(project.getAttribute("aria-expanded")).toBe("true")

    click(project)
    expect(project.getAttribute("aria-expanded")).toBe("false")
    expect(root.querySelectorAll(".ui-row.is-nested")).toHaveLength(0)

    click(project)
    expect(project.getAttribute("aria-expanded")).toBe("true")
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

  test("la session active est marquée pour le lecteur d'écran, et son dossier ne l'est plus", () => {
    const { root, dispose } = mount(() => <Rail {...railProps({ activeProjectId: "p1", activeSessionId: "s1" })} />)

    const active = root.querySelector('.ui-row.is-nested .ui-row-main[aria-current="true"]')
    expect(active?.textContent).toContain("Salut")

    // Le dossier perd la marque quand une de ses sessions est ouverte (2026-11-04). `activeProjectId`
    // dérive de la session active : les deux lignes étaient marquées, donc l'affichage montrait deux
    // fonds pour une sélection et un lecteur d'écran annonçait deux éléments courants. La sélection
    // appartient à la ligne qu'on a cliquée.
    const owner = root.querySelector('.rail-group > .ui-row > .ui-row-main[aria-current="true"]')
    expect(owner).toBeNull()
    dispose()
  })

  /**
   * L'archivage, dans les deux sens de la règle : le dossier **quitte** la liste (une archive au
   * premier plan n'est pas une archive), et il reste une porte permanente dans le pied du rail —
   * sinon le retour arrière n'existe pas.
   */
  test("un dossier archivé quitte la liste, et le pied du rail ouvre l'archive", () => {
    const props = railProps({ archived: ["p2"] })
    const { root, dispose } = mount(() => <Rail {...props} />)

    const labels = [...root.querySelectorAll(".rail-group > .ui-row .ui-row-label")].map((node) => node.textContent)
    expect(labels).toEqual(["opencode-fork"])
    expect(root.querySelector(".rail-group.is-archived")).toBeNull()

    click(root.querySelector('button[aria-label="Archived"]'))
    expect(props.onArchived).toHaveBeenCalledTimes(1)
    dispose()
  })

  test("« Archive » sur la ligne d'un dossier remonte l'intention, sans toucher au serveur", () => {
    const props = railProps()
    const { root, dispose } = mount(() => <Rail {...props} />)

    const trigger = root.querySelector('[aria-label="Actions for auxiflow"]') as HTMLButtonElement
    click(trigger)

    // Le menu est porté dans `document.body` : on le lit là où il est réellement rendu.
    const item = [...document.querySelectorAll('.ui-menu [role="menuitem"]')].find((node) =>
      node.textContent?.includes("Archive auxiflow"),
    )
    expect(item).toBeDefined()
    click(item ?? null)

    expect(props.onArchive).toHaveBeenCalledWith("p2")
    dispose()
  })
})
