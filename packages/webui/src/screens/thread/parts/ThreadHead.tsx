import { Show } from "solid-js"
import type { ChatStatus } from "../../../domain/stream"
import { Icon } from "../../../ui/icons"
import { Tooltip } from "../../../ui/Tooltip"
import { streamCopy, threadCopy } from "../model"
import type { ThreadView } from "../views"
import { GoalControl } from "./GoalControl"
import { ViewSwitch } from "./ViewSwitch"

/**
 * `ThreadHead` — où l'on est, l'état du direct, et les deux gestes de l'écran.
 *
 * **L'état du flux est affiché, pas supposé.** Une connexion tombée qui ne se voit pas transforme un
 * fil muet en fil fini : on attend une réponse qui n'arrivera pas. Trois signaux, et rien de plus :
 * un point plein quand le flux est ouvert, le mot « Reconnecting… » quand il est tombé, et
 * « Retrying… » quand le serveur reprend un tour après une erreur (il le dit lui-même par
 * `session.status` avec `type: "retry"`).
 *
 * Le titre vient du rail : le fil ne refait pas une requête pour un libellé.
 */
export function ThreadHead(props: {
  sessionId: string
  title?: string
  /**
   * L'état de session que l'en-tête nomme, en **une** valeur : le statut du flux, le travail réel
   * (`busy()`, qui inclut un envoi parti avant tout statut), et le motif de reprise. Trois props
   * coûtaient une ligne de plus à `Thread.tsx`, déjà à son plafond (ADR-014).
   */
  live: { status: ChatStatus; working: boolean; retry?: string }
  onBack: () => void
  onRefresh: () => void
  /** La vue courante du panneau principal, et la bascule. Absentes = aucune vue à choisir. */
  view?: ThreadView
  onView?: (view: ThreadView) => void
  /** Le bouton des sous-agents : nombre, état d'ouverture, et la bascule. Absent = aucun sous-agent. */
  agents?: { count: number; open: boolean; onToggle: () => void }
}) {
  const copy = threadCopy()
  const stream = streamCopy()

  return (
    <header class="thread-head">
      <Tooltip label={copy.back} side="bottom">
        <button class="thread-icon" aria-label={copy.back} onClick={() => props.onBack()}>
          <Icon name="back" />
        </button>
      </Tooltip>
      {/* Le goal pilote le travail de l'agent : il doit être atteignable sans quitter le fil. Il se lit
          juste après le nom de la session, comme une précision sur ce fil (demande du 2026-11-07). */}
      <Tooltip label={props.title ?? ""} side="bottom">
        <h1 class="thread-title">{props.title ?? "Session"}</h1>
      </Tooltip>

      <GoalControl sessionId={props.sessionId} />

      {/* La porte de vue (ADR-017 §H L2) : elle vit dans l'en-tête parce qu'elle choisit **ce que le
          panneau principal montre**, pas ce que le fil contient. Deux états visibles, aucun badge : une
          vue ne s'annonce pas, elle se choisit. */}
      <Show when={props.view && props.onView}>
        <ViewSwitch view={props.view as ThreadView} onView={(next) => props.onView?.(next)} />
      </Show>

      {/* Le bouton des sous-agents vit **dans la barre de navigation**, à côté du goal (demande du
          2026-11-08, après un premier placement rejeté entre le fil et le compositeur, où il s'empilait
          sur la bande de tâches et le champ de saisie). Ici la zone est réservée à la navigation, et il
          ne prend la place de rien. Il n'apparaît que s'il y a des sous-agents : une entrée qui
          n'ouvrirait qu'un panneau vide apprendrait à l'ignorer. */}
      <Show when={props.agents && props.agents.count > 0}>
        <Tooltip label={props.agents?.open ? "Hide sub-agents" : "Show sub-agents"} side="bottom">
          <button
            type="button"
            class="thread-agent-toggle"
            classList={{ "is-open": props.agents?.open }}
            aria-expanded={props.agents?.open}
            aria-label={`Sub-agents (${props.agents?.count})`}
            onClick={() => props.agents?.onToggle()}
          >
            <span class="thread-agent-dot" aria-hidden="true" />
            {/* Le **mot** est ce qui rend l'entrée trouvable : un point et un nombre ne disent pas où ils
                mènent (relevé du 2026-11-08). Le compte reste : il mesure l'activité d'un coup d'œil. */}
            <span class="thread-agent-label">Sub-agents</span>
            <span class="thread-agent-count">{props.agents?.count}</span>
          </button>
        </Tooltip>
      </Show>

      {/* L'état « session en cours » est nommé **ici et nulle part ailleurs** dans l'écran
          (ADR-017 §H L7, `AC-7`) : le fil montrait des animations sans jamais dire ce qu'elles
          signifiaient, et le compositeur portait l'action d'arrêt sans le mot. L'en-tête est la seule
          zone qui survit au défilement, donc la seule qui puisse porter un état de session.
          La source est `working`, **pas** le statut seul : un envoi parti avant que le flux n'ait dit
          `busy` laissait l'en-tête muet (QA-1 du 2026-11-21). `Retrying…` reste prioritaire — c'est un
          état plus précis que « ça travaille ».
          Le libellé est local : `model.ts` est à son plafond de 250 lignes (ADR-014), et un lot de
          liveness ne justifie pas de le découper. */}
      <Show when={props.live.status === "retry"}>
        <Tooltip label={props.live.retry ?? ""} side="bottom">
          <span class="thread-live-text">{stream.retrying}</span>
        </Tooltip>
      </Show>

      <Show when={props.live.working && props.live.status !== "retry"}>
        <span class="thread-live-text">Working…</span>
      </Show>

      <Tooltip label={copy.refresh} side="bottom">
        <button class="thread-icon" aria-label={copy.refresh} onClick={() => props.onRefresh()}>
          <Icon name="refresh" />
        </button>
      </Tooltip>
    </header>
  )
}
