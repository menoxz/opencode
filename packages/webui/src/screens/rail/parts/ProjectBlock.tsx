import { For, Show } from "solid-js"
import { Icon } from "../../../ui/icons"
import { Row } from "../../../ui/row"
import { collapsedMeta, formatAgo, isCollapsed, sliceSessions, type ProjectGroup } from "../model"
import type { SessionEntry } from "../model"

/**
 * `ProjectBlock` — un projet, ses sessions, et le résumé « Show N more sessions ».
 *
 * Trois décisions de la conception sont appliquées ici, et une seule est visible :
 *  - **replié par défaut, sauf l'actif** (3-A) : `isCollapsed` le décide, pas ce composant ;
 *  - **trois sessions au plus**, puis un résumé — sinon un projet de vingt sessions repousse les
 *    autres hors de l'écran ;
 *  - **replié, un projet montre l'âge de sa session la plus récente** (référence DSH), jamais un
 *    nombre : ouvert, l'information est déjà sous les yeux.
 *
 * Le résumé est volontairement **aligné sur l'indentation des sessions** et en `--text-3` : il vit
 * dans la même colonne qu'elles, et doit se lire comme une commande, pas comme une session — c'est
 * la réserve nº3 de ma revue de qualité.
 */
export function ProjectBlock(props: {
  group: ProjectGroup
  activeProjectId?: string
  activeSessionId?: string
  openIds: readonly string[]
  expanded: boolean
  now: number
  onToggleProject: (id: string) => void
  onSelectSession: (id: string) => void
  onShowMore: (id: string) => void
  onNewSession: (projectId: string) => void
}) {
  const collapsed = () => isCollapsed(props.group, props.activeProjectId, props.openIds)
  const slice = () => sliceSessions(props.group, props.expanded)

  return (
    <div class="rail-group">
      <Row
        leading={<Icon name="folder" />}
        label={props.group.name}
        meta={collapsedMeta(props.group, collapsed(), props.now)}
        active={props.group.id === props.activeProjectId}
        expanded={!collapsed()}
        title={props.group.name}
        onClick={() => props.onToggleProject(props.group.id)}
      />

      <Show when={!collapsed()}>
        <Show
          when={props.group.sessions.length > 0}
          fallback={
            <p class="rail-empty">
              no session yet — <button class="rail-empty-action" onClick={() => props.onNewSession(props.group.id)}>start one</button>
            </p>
          }
        >
          <For each={slice().shown}>
            {(session: SessionEntry) => (
              <Row
                depth={1}
                label={session.title}
                meta={formatAgo(props.now, session.updatedAt)}
                busy={session.busy}
                active={session.id === props.activeSessionId}
                title={session.title}
                onClick={() => props.onSelectSession(session.id)}
              />
            )}
          </For>

          <Show when={slice().hiddenCount > 0}>
            <button class="rail-more" onClick={() => props.onShowMore(props.group.id)}>
              Show {slice().hiddenCount} more sessions
            </button>
          </Show>
        </Show>
      </Show>
    </div>
  )
}
