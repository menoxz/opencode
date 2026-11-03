import { For, Show, createSignal, onCleanup, onMount } from "solid-js"
import type { JSX } from "solid-js"
import { filterProjects, type ProjectGroup } from "./model"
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
 * présentation du rail — recherche ouverte, filtre courant, projets dépliés, projets dont on a
 * demandé « Show more ». Cet état est local par nature (screens/AGENTS.md : « ce qui est ouvert,
 * replié, sélectionné, filtré ») et il ne fuit ni dans `model.ts` ni dans une partie.
 *
 * L'identité (zone A) est **fournie par la coque** : la marque vit dans `shell/`, et un écran n'a pas
 * le droit d'importer `shell/`.
 *
 * `now` est capté une fois au montage, pas à chaque rendu : dans Solid le corps d'un composant
 * s'exécute une seule fois, et un `Date.now()` appelé dans le JSX ferait changer tous les libellés
 * relatifs à chaque frappe dans le champ de recherche.
 */
export function Rail(props: {
  identity: JSX.Element
  groups: ProjectGroup[]
  state: "loading" | "ready" | "error"
  error?: string
  account: string
  activeProjectId?: string
  activeSessionId?: string
  busySessionId?: string
  onNewSession: () => void
  onNewProject?: () => void
  onOpenFolder?: () => void
  onSelectSession: (id: string) => void
  onToggleProject: (id: string) => void
  onShowMore: (id: string) => void
  onSettings: () => void
  onRetry?: () => void
}) {
  const now = Date.now()
  const [query, setQuery] = createSignal("")
  const [searching, setSearching] = createSignal(false)
  const [openIds, setOpenIds] = createSignal<string[]>([])
  const [expandedIds, setExpandedIds] = createSignal<string[]>([])

  const filtered = () => filterProjects(props.groups, query())
  const filtering = () => query().trim().length > 0
  const visible = () => props.state === "ready" && filtered().length > 0

  /** L'actif est toujours déplié (décision 3-A) : c'est une donnée, pas un état local. */
  const opened = () => (props.activeProjectId ? [...openIds(), props.activeProjectId] : openIds())

  /**
   * `⌘K` / `Ctrl+K` ouvre la recherche — la loupe l'annonce dans son infobulle, donc il doit exister.
   * Un raccourci annoncé et absent est pire que pas de raccourci : il fait chercher pourquoi il ne
   * répond pas. Le gestionnaire vit sur `window`, pas sur le champ : il doit marcher quand le focus
   * est ailleurs, c'est tout son intérêt.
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
      {/* zone A — identité, fournie par la coque */}
      <div class="rail-identity">{props.identity}</div>

      {/* zone B — l'action principale. Les trois lignes d'outils ont été retirées le 2026-11-03 :
          une ligne de navigation qui ne peut pas s'ouvrir est un mensonge, et trois lignes mortes
          coûtent la place d'un projet. Elles reviendront avec leur contenu. */}
      <div class="rail-actions">
        <NewSessionButton onClick={props.onNewSession} disabled={props.state === "loading"} />
      </div>

      {/* zone C — navigation, seule zone qui défile */}
      <nav class="rail-nav" aria-label="Workspaces">
        <WorkspaceHeader
          query={query()}
          searching={searching()}
          onQuery={setQuery}
          onToggleSearch={() => {
            setSearching((value) => !value)
            if (searching()) setQuery("")
          }}
          onNewProject={props.onNewProject}
          onCollapseAll={() => {
            setOpenIds([])
            setExpandedIds([])
          }}
        />

        <NavStates
          state={props.state}
          error={props.error}
          empty={props.state === "ready" && filtered().length === 0}
          filtering={filtering()}
          query={query()}
          onRetry={props.onRetry}
          onOpenFolder={props.onOpenFolder}
          onClear={() => setQuery("")}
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
                onToggleProject={(id) => {
                  props.onToggleProject(id)
                  setOpenIds((current) =>
                    current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id],
                  )
                }}
                onSelectSession={props.onSelectSession}
                onShowMore={(id) => {
                  props.onShowMore(id)
                  setExpandedIds((current) => (current.includes(id) ? current : [...current, id]))
                }}
                onNewSession={() => props.onNewSession()}
              />
            )}
          </For>
        </Show>
      </nav>

      {/* zone D — compte et réglages, ancrés */}
      <RailFooter account={props.account} onSettings={props.onSettings} />
    </div>
  )
}
