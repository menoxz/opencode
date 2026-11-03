import { For, Show, createSignal } from "solid-js"
import type { JSX } from "solid-js"
import { filterProjects, type ProjectGroup } from "./model"
import { NewSessionButton } from "./parts/NewSessionButton"
import { ProjectBlock } from "./parts/ProjectBlock"
import { RailFooter } from "./parts/RailFooter"
import { ToolRow } from "./parts/ToolRow"
import { WorkspaceHeader } from "./parts/WorkspaceHeader"

/**
 * `Rail` — **assembleur** de la sidebar (ADR-014 §C règle 5, conception dans SIDEBAR-CONCEPTION.md).
 *
 * Il ne rend aucun contenu : il compose quatre zones et possède la seule chose qui lui appartienne
 * vraiment — l'état de présentation du rail : recherche ouverte ou non, filtre courant, projets
 * dépliés, projets dont on a demandé « Show more ». Cet état est local par nature (screens/AGENTS.md :
 * « ce qui est ouvert, replié, sélectionné, filtré »), et il ne fuit ni dans `model.ts` ni dans une
 * partie.
 *
 * L'identité (zone A) est **fournie par la coque** : la marque vit dans `shell/`, et un écran n'a pas
 * le droit d'importer `shell/`.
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
  const [query, setQuery] = createSignal("")
  const [searching, setSearching] = createSignal(false)
  const [openIds, setOpenIds] = createSignal<string[]>([])
  const [expandedIds, setExpandedIds] = createSignal<string[]>([])

  const filtered = () => filterProjects(props.groups, query())
  const filtering = () => query().trim().length > 0

  const toggle = (id: string) => {
    props.onToggleProject(id)
    setOpenIds((current) => (current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id]))
  }

  const showMore = (id: string) => {
    props.onShowMore(id)
    setExpandedIds((current) => (current.includes(id) ? current : [...current, id]))
  }

  return (
    <div class="rail">
      {/* zone A — identité */}
      <div class="rail-identity">{props.identity}</div>

      {/* zone B — action principale, puis les outils (décision 2-A) */}
      <div class="rail-actions">
        <NewSessionButton onClick={props.onNewSession} disabled={props.state === "loading"} />
        <ToolRow label="Plugins" icon="puzzle" />
        <ToolRow label="Automation tasks" icon="clock" />
        <ToolRow label="More" icon="grid" />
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

        <Show when={props.state === "loading"}>
          <div class="rail-skeleton" />
          <div class="rail-skeleton" />
          <div class="rail-skeleton" />
        </Show>

        <Show when={props.state === "error"}>
          <p class="rail-error">
            {props.error ?? "could not load workspaces"}{" "}
            <button class="rail-empty-action" onClick={() => props.onRetry?.()}>
              retry
            </button>
          </p>
        </Show>

        <Show when={props.state === "ready"}>
          <Show
            when={filtered().length > 0}
            fallback={
              <p class="rail-empty">
                <Show
                  when={filtering()}
                  fallback={
                    <>
                      No workspace yet —{" "}
                      <button class="rail-empty-action" onClick={() => props.onOpenFolder?.()}>
                        open a folder
                      </button>
                    </>
                  }
                >
                  nothing matches “{query()}”.
                </Show>
              </p>
            }
          >
            <For each={filtered()}>
              {(group) => (
                <ProjectBlock
                  group={group}
                  activeProjectId={props.activeProjectId}
                  activeSessionId={props.activeSessionId}
                  openIds={[...openIds(), ...(props.activeProjectId ? [props.activeProjectId] : [])]}
                  expanded={expandedIds().includes(group.id) || filtering()}
                  now={Date.now()}
                  onToggleProject={toggle}
                  onSelectSession={props.onSelectSession}
                  onShowMore={showMore}
                  onNewSession={() => props.onNewSession()}
                />
              )}
            </For>
          </Show>
        </Show>
      </nav>

      {/* zone D — compte et réglages, ancrés */}
      <RailFooter account={props.account} onSettings={props.onSettings} />
    </div>
  )
}
