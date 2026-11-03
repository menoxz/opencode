import { For, Show } from "solid-js"
import { Icon } from "../../../ui/icons"
import { Row } from "../../../ui/row"
import { collapsedMeta, formatAgo, isCollapsed, moreLabel, sliceSessions, type ProjectGroup } from "../model"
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
 * `tabbable` vient du rail : il décide **quelle** ligne est l'arrêt de tabulation. La partie ne fait
 * que le transmettre — elle n'a pas à savoir où en est le focus.
 */
export function ProjectBlock(props: {
  group: ProjectGroup
  activeProjectId?: string
  activeSessionId?: string
  openIds: readonly string[]
  expanded: boolean
  now: number
  /** Une seule ligne tabulable par liste ; le rail décide laquelle. */
  tabbable: (key: string) => boolean
  onToggleProject: (id: string) => void
  onSelectSession: (id: string) => void
  onShowMore: (id: string) => void
  onShowLess: (id: string) => void
  onNewSession: () => void
}) {
  const collapsed = () => isCollapsed(props.group, props.activeProjectId, props.openIds)
  const slice = () => sliceSessions(props.group, props.expanded, props.activeSessionId)
  const projectKey = () => `p:${props.group.id}`
  /**
   * Le compte vient de ce qui est **réellement affiché**, pas de `total − 3` : dès que la session
   * active est épinglée, quatre lignes sont visibles et le libellé « Show 22 more » annonçait un de
   * trop (mesuré : 25 au total, 4 montrées, libellé à 22). Un compteur qui ne compte pas ce qu'il dit
   * est une petite erreur qui coûte la confiance dans le reste.
   */
  const label = () => moreLabel(props.group.sessions.length - slice().shown.length, props.expanded)

  return (
    <div class="rail-group">
      <Row
        leading={<Icon name="folder" />}
        label={props.group.name}
        meta={collapsedMeta(props.group, collapsed(), props.now)}
        active={props.group.id === props.activeProjectId}
        expanded={!collapsed()}
        rowKey={projectKey()}
        tabbable={props.tabbable(projectKey())}
        title={props.group.name}
        onClick={() => props.onToggleProject(props.group.id)}
      />

      <Show when={!collapsed()}>
        <Show
          when={props.group.sessions.length > 0}
          fallback={
            <p class="rail-state-text">
              no session yet —{" "}
              <button class="rail-state-action" onClick={() => props.onNewSession()}>
                Start one
              </button>
            </p>
          }
        >
          {/* Le groupe porte le nom de son projet : un lecteur d'écran annonce « groupe,
              opencode-fork » en entrant dans les sessions, au lieu de les lire à la suite du reste
              du rail sans dire à quoi elles appartiennent. */}
          <div class="rail-sessions" role="group" aria-label={props.group.name}>
            <For each={slice().shown}>
              {(session: SessionEntry) => (
                <Row
                  depth={1}
                  label={session.title}
                  meta={formatAgo(props.now, session.updatedAt)}
                  busy={session.busy}
                  active={session.id === props.activeSessionId}
                  rowKey={`s:${session.id}`}
                  tabbable={props.tabbable(`s:${session.id}`)}
                  title={session.title}
                  onClick={() => props.onSelectSession(session.id)}
                />
              )}
            </For>

            <Show when={label()}>
              <button
                class="rail-more"
                aria-expanded={props.expanded ? "true" : "false"}
                onClick={() => (props.expanded ? props.onShowLess(props.group.id) : props.onShowMore(props.group.id))}
              >
                {label()}
              </button>
            </Show>
          </div>
        </Show>
      </Show>
    </div>
  )
}
