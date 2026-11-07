import { Show } from "solid-js"
import type { ChatStatus } from "../../../domain/stream"
import { Icon } from "../../../ui/icons"
import { Tooltip } from "../../../ui/Tooltip"
import { streamCopy, threadCopy } from "../model"
import { GoalControl } from "./GoalControl"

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
  status: ChatStatus
  connected: boolean
  retry?: string
  onBack: () => void
  onRefresh: () => void
}) {
  const copy = threadCopy()
  const live = streamCopy()

  return (
    <header class="thread-head">
      <Tooltip label={copy.back} side="bottom">
        <button class="thread-icon" aria-label={copy.back} onClick={() => props.onBack()}>
          <Icon name="back" />
        </button>
      </Tooltip>
      <Tooltip label={props.title ?? ""} side="bottom">
        <h1 class="thread-title">{props.title ?? "Session"}</h1>
      </Tooltip>

      <span class="thread-live" role="status">
        <Show when={!props.connected} fallback={<span class="thread-live-text">{live.connected}</span>}>
          <span class="thread-live-dot is-off" aria-hidden="true" />
          <span class="thread-live-text">{live.reconnecting}</span>
        </Show>
      </span>

      <Show when={props.status === "retry"}>
        <Tooltip label={props.retry ?? ""} side="bottom">
          <span class="thread-live-text">{live.retrying}</span>
        </Tooltip>
      </Show>

      {/* Le goal pilote le travail de l'agent : il doit être atteignable sans quitter le fil, donc sur
          la seule ligne toujours visible de l'écran (demande du 2026-11-07). */}
      <GoalControl sessionId={props.sessionId} />

      <Tooltip label={copy.refresh} side="bottom">
        <button class="thread-icon" aria-label={copy.refresh} onClick={() => props.onRefresh()}>
          <Icon name="refresh" />
        </button>
      </Tooltip>
    </header>
  )
}
