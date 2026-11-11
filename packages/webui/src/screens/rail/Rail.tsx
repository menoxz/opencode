import { For, Show, createSignal, onCleanup, onMount } from "solid-js"
import type { JSX } from "solid-js"
import { createRevealNewSessions } from "./reveal"
import { pruneOutOfRange, filterProjects, isCollapsed, sliceSessions, VISIBLE_SESSIONS, type ProjectGroup, type SessionRange } from "./model"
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
 * 2. **Le contrôle va dans les deux sens.** Le résumé du nombre de sessions cachées disparaissait une
 *    fois déplié et il n'existait plus aucun moyen de revenir à la tranche courte sans recharger
 *    (`moreLabel`).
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
  onScope?: (path: string | undefined) => void
  /**
   * Dossiers archivés — clés de dossier (`workspaceKey`). Le rail les **retire** et n'en parle plus :
   * une archive qui reste au premier plan n'est pas une archive. Le retour arrière vit sur l'écran
   * `#/archived`, ouvert depuis le pied du rail.
   */
  archived?: readonly string[]
  /** Archiver un dossier : il quitte le rail, rien n'est supprimé sur le serveur. */
  onArchive?: (id: string) => void
  /** Ouvrir l'écran des dossiers archivés (pied du rail). */
  onArchived: () => void
  /** Le serveur ne répond plus : l'état est distinct d'une erreur de chargement. */
  offline?: boolean
  scope?: string
  onClearScope?: () => void
  onRetry?: () => void
}) {
  const now = Date.now()
  const [query, setQuery] = createSignal("")
  const [searching, setSearching] = createSignal(false)
  const [range, setRange] = createSignal<SessionRange>(readRailState().range)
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

  /**
   * Un dossier replié qui reçoit une session **neuve** s'ouvre tout seul — sinon la ligne insérée reste
   * invisible et le geste paraît sans effet. Règle et mémoire : `reveal.ts`.
   */
  createRevealNewSessions({
    groups: () => props.groups,
    ready: () => props.state === "ready",
    activeProjectId: () => props.activeProjectId,
    open: openIds,
    closed: closedIds,
    apply: ({ open, closed }) => {
      setOpenIds(open)
      setClosedIds(closed)
      patchRailState({ open, closed })
    },
  })

  /**
   * La fenêtre s'applique **avant** la recherche : chercher dans cent sessions hors fenêtre pour n'en
   * garder aucune est un travail que le filtre temporel rend inutile.
   *
   * Elle retire des **dossiers**, jamais des sessions (`pruneOutOfRange`) : le dépliage d'un dossier
   * doit révéler son histoire entière, toutes époques confondues.
   */
  const sliceWindow = () => ({ range: range(), now })
  const filtered = () => filterProjects(pruneOutOfRange(props.groups.filter((group) => !(props.archived ?? []).includes(group.id)), range(), now), query())
  const filtering = () => query().trim().length > 0
  const visible = () => props.state === "ready" && filtered().length > 0

  const rowKeys = () => {
    const keys: string[] = []
    for (const group of filtered()) {
      keys.push(`p:${group.id}`)
      if (isCollapsed(group, props.activeProjectId, openIds(), closedIds())) continue
      const slice = sliceSessions(group, expandedIds().includes(group.id) || filtering(), undefined, sliceWindow())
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

  /** Un dossier, avec ses seize entrées — une seule définition, sinon une des deux copies dérive. */
  const block = (group: ProjectGroup) => (
    <ProjectBlock
      group={group}
      activeProjectId={props.activeProjectId}
      activeSessionId={props.activeSessionId}
      openIds={openIds()}
      closedIds={closedIds()}
      expanded={expandedIds().includes(group.id) || filtering()}
      searching={filtering()}
      range={range()}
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
          onQuery={setQuery}
          onToggleSearch={() => {
            setSearching((value) => !value)
            if (searching()) setQuery("")
          }}
          onNewProject={props.onNewProject}
          onHide={props.onHide}
          range={range()}
          onRange={(value) => {
            setRange(value)
            patchRailState({ range: value })
          }}
        />

        <div class="rail-body">
          <NavStates
            state={props.state}
            error={props.error}
            empty={props.state === "ready" && filtered().length === 0}
            filtering={filtering()}
            query={query()}
            onRetry={props.onRetry}
            onOpenFolder={props.onOpenFolder}
            onClear={() => {
              setQuery("")
              props.onClearScope?.()
            }}
          />

          <Show when={visible()}>
            <For each={filtered()}>{(group) => block(group)}</For>
          </Show>
        </div>
      </nav>

      <RailFooter onServer={props.onServer} onArchived={props.onArchived} />
    </div>
  )
}

/** Le nombre de sessions qu'un projet ouvert montre avant résumé — exporté pour les tests du rail. */
export const RAIL_VISIBLE_SESSIONS = VISIBLE_SESSIONS
