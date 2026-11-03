import { For, Show, createSignal, onCleanup, onMount } from "solid-js"
import type { JSX } from "solid-js"
import { filterProjects, isCollapsed, sliceSessions, type ProjectGroup } from "./model"
import { isNavKey, nextIndex } from "./keyboard"
import { NavStates } from "./parts/NavStates"
import { NewSessionButton } from "./parts/NewSessionButton"
import { ProjectBlock } from "./parts/ProjectBlock"
import { RailFooter } from "./parts/RailFooter"
import { WorkspaceHeader } from "./parts/WorkspaceHeader"

/**
 * `Rail` — **assembleur** de la sidebar (ADR-014 §C règle 5, conception dans SIDEBAR-CONCEPTION.md).
 *
 * Il compose quatre zones et ne dessine rien : squelettes, état vide et bandeau d'erreur vivent dans
 * `parts/NavStates.tsx`, les lignes dans `ui/Row`. Ce qui lui appartient en propre est l'état de
 * présentation du rail — recherche ouverte, filtre courant, projets dépliés, focus clavier.
 *
 * **Clavier** (mesuré comme le défaut nº 1 de maniabilité) : le rail suit le modèle ARIA des listes.
 * Une seule ligne est tabulable, les flèches déplacent le focus, `Home`/`End` vont aux extrémités,
 * `Entrée` ouvre. La logique d'index est pure et testée dans `keyboard.ts` ; ce fichier ne fait que
 * la brancher sur le DOM.
 */
export function Rail(props: {
  identity: JSX.Element
  groups: ProjectGroup[]
  state: "loading" | "ready" | "error"
  error?: string
  activeProjectId?: string
  activeSessionId?: string
  onNewSession: () => void
  onNewProject?: () => void
  onOpenFolder?: () => void
  onSelectSession: (id: string) => void
  /**
   * Facultatifs **et pas factices** : l'état « ouvert, déplié » appartient au rail (ADR-014), donc ces
   * rappels n'existent que pour une persistance future. Les brancher sur `() => {}` dans la coque
   * aurait produit exactement ce qu'on veut éviter : un câblage qui a l'air de servir. Tant qu'ils ne
   * sont pas fournis, le rail ne les appelle pas.
   */
  onToggleProject?: (id: string) => void
  onShowMore?: (id: string) => void
  onServer: () => void
  onHide: () => void
  scope?: string
  onClearScope?: () => void
  onRetry?: () => void
}) {
  const now = Date.now()
  const [query, setQuery] = createSignal("")
  const [searching, setSearching] = createSignal(false)
  const [openIds, setOpenIds] = createSignal<string[]>([])
  const [expandedIds, setExpandedIds] = createSignal<string[]>([])
  const [focusKey, setFocusKey] = createSignal<string>()

  const filtered = () => filterProjects(props.groups, query())
  const filtering = () => query().trim().length > 0
  const visible = () => props.state === "ready" && filtered().length > 0
  const opened = () => (props.activeProjectId ? [...openIds(), props.activeProjectId] : openIds())

  /** Les clés des lignes visibles, dans l'ordre du DOM : c'est l'ordre que suivent les flèches. */
  const rowKeys = () => {
    const keys: string[] = []
    for (const group of filtered()) {
      keys.push(`p:${group.id}`)
      if (isCollapsed(group, props.activeProjectId, opened())) continue
      const slice = sliceSessions(group, expandedIds().includes(group.id) || filtering())
      for (const session of slice.shown) keys.push(`s:${session.id}`)
    }
    return keys
  }

  const tabbable = (key: string) => (focusKey() ? focusKey() === key : rowKeys()[0] === key)

  const moveFocus = (event: KeyboardEvent & { currentTarget: HTMLElement }) => {
    if (!isNavKey(event.key)) return
    const rows = [...event.currentTarget.querySelectorAll<HTMLElement>("[data-row-key]")]
    const index = rows.findIndex((row) => row === document.activeElement)
    const next = nextIndex(index, rows.length, event.key)
    if (next === undefined || next === index) return
    event.preventDefault()
    rows[next].focus()
    setFocusKey(rows[next].dataset.rowKey)
  }

  /**
   * `⌘K` / `Ctrl+K` ouvre la recherche — la loupe l'annonce dans son infobulle, donc il doit exister.
   * Un raccourci annoncé et absent fait chercher pourquoi il ne répond pas.
   */
  onMount(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "k" || !(event.metaKey || event.ctrlKey)) return
      event.preventDefault()
      setSearching(true)
    }
    window.addEventListener("keydown", onKey)
    onCleanup(() => window.removeEventListener("keydown", onKey))
  })

  return (
    <div class="rail">
      <div class="rail-identity">{props.identity}</div>

      <div class="rail-actions">
        <NewSessionButton onClick={props.onNewSession} disabled={props.state === "loading"} />
      </div>

      <nav class="rail-nav" aria-label="Workspaces" onKeyDown={moveFocus}>
        <WorkspaceHeader
          query={query()}
          searching={searching()}
          scope={props.scope}
          onClearScope={props.onClearScope}
          onQuery={setQuery}
          onToggleSearch={() => {
            setSearching((value) => !value)
            if (searching()) setQuery("")
          }}
          onNewProject={props.onNewProject}
          onHide={props.onHide}
        />

        <NavStates
          state={props.state}
          error={props.error}
          empty={props.state === "ready" && filtered().length === 0}
          filtering={filtering()}
          query={query()}
          scoped={props.scope !== undefined}
          onRetry={props.onRetry}
          onOpenFolder={props.onOpenFolder}
          onClear={() => {
            setQuery("")
            props.onClearScope?.()
          }}
        />

        <Show when={visible()}>
          <For each={filtered()}>
            {(group) => (
              <ProjectBlock
                group={group}
                activeProjectId={props.activeProjectId}
                activeSessionId={props.activeSessionId}
                openIds={opened()}
                expanded={expandedIds().includes(group.id) || filtering()}
                now={now}
                tabbable={tabbable}
                onToggleProject={(id) => {
                  props.onToggleProject?.(id)
                  setOpenIds((current) =>
                    current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id],
                  )
                }}
                onSelectSession={props.onSelectSession}
                onShowMore={(id) => {
                  props.onShowMore?.(id)
                  setExpandedIds((current) => (current.includes(id) ? current : [...current, id]))
                }}
                onNewSession={() => props.onNewSession()}
              />
            )}
          </For>
        </Show>
      </nav>

      <RailFooter onServer={props.onServer} />
    </div>
  )
}
