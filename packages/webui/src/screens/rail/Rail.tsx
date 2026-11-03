import { For, Show, createSignal, onCleanup, onMount } from "solid-js"
import type { JSX } from "solid-js"
import { filterProjects, isCollapsed, sliceSessions, VISIBLE_SESSIONS, type ProjectGroup } from "./model"
import { isNavKey, nextIndex } from "./keyboard"
import { patchRailState, readRailState } from "./persist"
import { NavStates } from "./parts/NavStates"
import { NewSessionButton } from "./parts/NewSessionButton"
import { ProjectBlock } from "./parts/ProjectBlock"
import { RailFooter } from "./parts/RailFooter"
import { WorkspaceHeader } from "./parts/WorkspaceHeader"

/**
 * `Rail` — **assembleur** de la sidebar (ADR-014 §C règle 5).
 *
 * Il compose quatre zones et ne dessine rien : squelettes, états vides et bandeau d'erreur vivent dans
 * `parts/NavStates.tsx`, les lignes dans `ui/Row`.
 *
 * **Ce qui a été corrigé le 2026-11-03, après mesure :**
 *
 * 1. **L'en-tête ne défile plus.** Il vivait dans le conteneur défilant : mesuré, un défilement de
 *    200 px dans la liste faisait passer le titre « Workspaces » et le champ de filtre de `top: 100`
 *    à `top: -100`, donc hors de l'écran. Chercher une session faisait perdre le champ qui sert à la
 *    chercher. La zone est maintenant un `flex` en deux parties : l'en-tête fixe, la liste défilante
 *    (`.rail-body`).
 * 2. **Le résumé va dans les deux sens.** « Show 22 more sessions » disparaissait une fois déplié et
 *    il n'existait plus aucun moyen de revenir à trois lignes sans recharger (`moreLabel`).
 * 3. **L'état survit au rechargement** : portée, projets ouverts, rail replié (`persist.ts`). Le
 *    filtre de recherche, lui, n'est **pas** retenu — un filtre oublié fait croire à des sessions
 *    disparues.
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
  onServer: () => void
  onHide: () => void
  /** Renommer une session — `PATCH /session/{id}`. */
  onRename?: (id: string, title: string) => void
  /** Supprimer une session — `DELETE /session/{id}`, en deux temps dans l'interface. */
  onDelete?: (id: string) => void
  /** Copier dans le presse-papiers, avec retour visuel. */
  onCopy?: (value: string, label: string) => void
  /** Restreindre le rail à un dossier. */
  onScope?: (path: string) => void
  /**
   * Dossiers archivés — clés de dossier (`workspaceKey`). Le rail ne les **cache** plus : il les
   * groupe à part, sous « Archived », en fin de liste. Une ligne retirée du rail ne peut pas porter sa
   * propre restauration, et une commande qui n'existe que dans une feuille qu'on ne pense pas à
   * ouvrir est une commande qu'on ne trouve pas.
   */
  archived?: readonly string[]
  /** Archiver un dossier : il quitte la liste vive, rien n'est supprimé sur le serveur. */
  onArchive?: (id: string) => void
  /** Restaurer un dossier archivé : il revient dans la liste vive, à sa place d'activité. */
  onRestore?: (id: string) => void
  /** Le serveur ne répond plus : l'état est distinct d'une erreur de chargement. */
  offline?: boolean
  scope?: string
  onClearScope?: () => void
  onRetry?: () => void
}) {
  const now = Date.now()
  const [query, setQuery] = createSignal("")
  const [searching, setSearching] = createSignal(false)
  const [openIds, setOpenIds] = createSignal<string[]>(readRailState().open)
  const [closedIds, setClosedIds] = createSignal<string[]>(readRailState().closed)
  const [expandedIds, setExpandedIds] = createSignal<string[]>([])
  const [focusKey, setFocusKey] = createSignal<string>()

  /**
   * Bascule un projet. L'état est **explicite** des deux côtés : ouvrir retire de `closed`, replier
   * retire de `open`. Sans les deux listes, un projet devenu actif se rouvrait tout seul et le clic
   * n'avait plus d'effet visible — c'est le défaut signalé le 2026-11-03.
   */
  const toggleProject = (id: string) => {
    const group = props.groups.find((entry) => entry.id === id)
    const collapsed = group ? isCollapsed(group, props.activeProjectId, openIds(), closedIds()) : true

    const nextOpen = collapsed ? [...openIds().filter((entry) => entry !== id), id] : openIds().filter((entry) => entry !== id)
    const nextClosed = collapsed ? closedIds().filter((entry) => entry !== id) : [...closedIds().filter((entry) => entry !== id), id]

    setOpenIds(nextOpen)
    setClosedIds(nextClosed)
    patchRailState({ open: nextOpen, closed: nextClosed })
  }

  const filtered = () =>
    filterProjects(
      props.groups.filter((group) => !(props.archived ?? []).includes(group.id)),
      query(),
    )

  /** Les archivés : même filtre, autre section. Ils restent **cherchables**, sinon on ne peut plus
   * retrouver un dossier qu'on a rangé pour désencombrer. */
  const shelved = () =>
    filterProjects(
      props.groups.filter((group) => (props.archived ?? []).includes(group.id)),
      query(),
    )
  const filtering = () => query().trim().length > 0
  const visible = () => props.state === "ready" && (filtered().length > 0 || shelved().length > 0)

  const rowKeys = () => {
    const keys: string[] = []
    for (const group of [...filtered(), ...shelved()]) {
      keys.push(`p:${group.id}`)
      if (isCollapsed(group, props.activeProjectId, openIds(), closedIds())) continue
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

  onMount(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "k" || !(event.metaKey || event.ctrlKey)) return
      event.preventDefault()
      setSearching(true)
    }
    window.addEventListener("keydown", onKey)
    onCleanup(() => window.removeEventListener("keydown", onKey))
  })

  /**
   * Un dossier, dans l'une des deux sections. Une seule définition : les seize entrées d'un dossier
   * recopiées deux fois, c'est la garantie qu'un jour l'une des deux listes recevra une commande que
   * l'autre n'aura pas.
   */
  const block = (group: ProjectGroup, archived: boolean) => (
    <ProjectBlock
      group={group}
      archived={archived}
      activeProjectId={props.activeProjectId}
      activeSessionId={props.activeSessionId}
      openIds={openIds()}
      closedIds={closedIds()}
      expanded={expandedIds().includes(group.id) || filtering()}
      now={now}
      tabbable={tabbable}
      onToggleProject={toggleProject}
      onSelectSession={props.onSelectSession}
      onShowMore={(id) => setExpandedIds((current) => (current.includes(id) ? current : [...current, id]))}
      onShowLess={(id) => setExpandedIds((current) => current.filter((entry) => entry !== id))}
      onNewSession={props.onNewSession}
      onRename={(id, title) => props.onRename?.(id, title)}
      onDelete={(id) => props.onDelete?.(id)}
      onCopy={(value, label) => props.onCopy?.(value, label)}
      onScope={(path) => props.onScope?.(path)}
      onArchive={(id) => props.onArchive?.(id)}
      onRestore={(id) => props.onRestore?.(id)}
    />
  )

  return (
    <div class="rail">
      <div class="rail-identity">{props.identity}</div>

      <div class="rail-actions">
        <NewSessionButton onClick={props.onNewSession} disabled={props.state === "loading"} />
        <Show when={props.offline}>
          <p class="rail-offline" role="status">
            Server unreachable — changes are paused.
          </p>
        </Show>
      </div>

      <nav
        class="rail-nav"
        aria-label="Workspaces"
        aria-busy={props.state === "loading" ? "true" : undefined}
        onKeyDown={moveFocus}
      >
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

        <div class="rail-body">
          <NavStates
            state={props.state}
            error={props.error}
            empty={props.state === "ready" && filtered().length === 0 && shelved().length === 0}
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
            <For each={filtered()}>{(group) => block(group, false)}</For>

            {/* Les archivés : en fin de liste, sous leur intitulé, et toujours restaurables d'un
                clic sur leur propre ligne. C'est ce qui fait de l'archivage un rangement plutôt
                qu'une suppression. */}
            <Show when={shelved().length > 0}>
              <p class="rail-archived-head">Archived</p>
              <For each={shelved()}>{(group) => block(group, true)}</For>
            </Show>
          </Show>
        </div>
      </nav>

      <RailFooter onServer={props.onServer} />
    </div>
  )
}

/** Le nombre de sessions qu'un projet ouvert montre avant résumé — exporté pour les tests du rail. */
export const RAIL_VISIBLE_SESSIONS = VISIBLE_SESSIONS
