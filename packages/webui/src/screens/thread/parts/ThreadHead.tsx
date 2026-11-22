import { Show } from "solid-js"
import { Icon } from "../../../ui/icons"
import { Tooltip } from "../../../ui/Tooltip"
import { threadCopy } from "../model"
import type { ThreadView } from "../views"
import { GoalControl } from "./GoalControl"
import { ThreadNav } from "./ThreadNav"

/**
 * `ThreadHead` — où l'on est, et les gestes qui changent ce que l'écran montre.
 *
 * **Une barre, pas une collection.** Les commandes du fil (accueil, objectif, vues) vivent désormais
 * dans `ThreadNav` (D-0012) ; l'en-tête ne garde que le titre, la barre, et les deux gestes de
 * service — sous-agents et rafraîchissement — posés comme des items de la même rangée.
 *
 * **L'état du travail n'est plus ici.** « Working… » / « Retrying… » sont descendus dans `ThreadLive`,
 * entre le fil et le compositeur : la barre porte des commandes, pas un état, et le mot se lit là où
 * le travail se voit. Le flux tombé reste dit par le fil lui-même.
 *
 * Le titre vient du rail : le fil ne refait pas une requête pour un libellé.
 */
export function ThreadHead(props: {
  sessionId: string
  title?: string
  onBack: () => void
  onRefresh: () => void
  /** La vue courante du panneau principal, et la bascule. Absentes = aucune vue à choisir. */
  view?: ThreadView
  onView?: (view: ThreadView) => void
  /** Le bouton des sous-agents : nombre, état d'ouverture, et la bascule. Absent = aucun sous-agent. */
  agents?: { count: number; open: boolean; onToggle: () => void }
}) {
  const copy = threadCopy()

  return (
    <header class="thread-head">
      {/* Le retour ouvre la ligne (D-0013) : c'est le premier geste de l'en-tête, donc le premier
          élément du document — un lecteur d'écran et un lecteur visuel commencent au même endroit.
          D-0020 : icône seule. « Home » est un pictogramme universel ; le mot prenait la place du titre et
          se lisait comme une commande voisine. Le nom reste porté par `aria-label` et par l'infobulle.
          D-0021 : une maison, pas une flèche. « Retour » dit d'où l'on vient ; une maison dit où l'on va,
          et c'est ce que fait ce bouton — il ramène à la liste des sessions, pas à l'écran précédent. */}
      <Tooltip label={copy.home} side="bottom">
        <button type="button" class="thread-nav-item" aria-label={copy.home} onClick={() => props.onBack()}>
          <Icon name="house" size={16} />
        </button>
      </Tooltip>

      {/* Le titre est un repère, pas une commande : il reste hors de la barre, après le retour. */}
      <Tooltip label={props.title ?? ""} side="bottom">
        <h1 class="thread-title">{props.title ?? "Session"}</h1>
      </Tooltip>

      <ThreadNav
        sessionId={props.sessionId}
        view={props.view}
        onView={(next) => props.onView?.(next)}
      />

      {/* Les sous-agents sont un service du fil, pas une vue : un item de la même rangée, qui n'apparaît
          que s'il y a quelque chose à montrer — une entrée qui n'ouvrirait qu'un panneau vide apprend à
          l'ignorer. Le mot « Sub-agents » rend l'entrée trouvable ; le compte mesure l'activité. */}
      <Show when={props.agents && props.agents.count > 0}>
        <Tooltip label={props.agents?.open ? "Hide sub-agents" : "Show sub-agents"} side="bottom">
          <button
            type="button"
            class="thread-agent-toggle thread-nav-item"
            classList={{ "is-open": props.agents?.open }}
            aria-expanded={props.agents?.open}
            aria-label={`Sub-agents (${props.agents?.count})`}
            onClick={() => props.agents?.onToggle()}
          >
            <Icon name="bot" size={16} />
            <span class="thread-agent-label">Sub-agents</span>
            <span class="thread-agent-count">{props.agents?.count}</span>
          </button>
        </Tooltip>
      </Show>

      {/* Le goal ouvre le couple de droite (D-0015/D-0016) : icône seule, poussée à l'extrémité par sa
          marge automatique. Il n'est plus dans `ThreadNav` parce qu'il ne change pas ce que l'écran
          montre — il change ce que l'agent doit faire — et le mot `Goal` au milieu des vues brouillait
          cette distinction. */}
      <GoalControl sessionId={props.sessionId} iconOnly />

      {/* Reload ferme la rangée (D-0016) : il suit le goal, donc le couple est poussé à droite et
          `margin-left: auto`, porté par le goal, garde son effet. Dernier du DOM : l'ordre de
          tabulation suit l'ordre de lecture. */}
      <Tooltip label={copy.refresh} side="bottom">
        <button class="thread-nav-icon" aria-label={copy.refresh} onClick={() => props.onRefresh()}>
          <Icon name="refresh" />
        </button>
      </Tooltip>
    </header>
  )
}
