import { Show } from "solid-js"
import type { ChatStatus } from "../../../domain/stream"
import { Icon } from "../../../ui/icons"
import { streamCopy, threadCopy } from "../model"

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
      <button class="thread-icon" title={copy.back} aria-label={copy.back} onClick={() => props.onBack()}>
        <Icon name="back" />
      </button>
      <h1 class="thread-title" title={props.title}>
        {props.title ?? "Session"}
      </h1>

      <span class="thread-live" role="status">
        <Show when={!props.connected} fallback={<span class="thread-live-text">{live.connected}</span>}>
          <span class="thread-live-dot is-off" aria-hidden="true" />
          <span class="thread-live-text">{live.reconnecting}</span>
        </Show>
      </span>

      <Show when={props.status === "retry"}>
        <span class="thread-live-text" title={props.retry}>
          {live.retrying}
        </span>
      </Show>

      <button class="thread-icon" title={copy.refresh} aria-label={copy.refresh} onClick={() => props.onRefresh()}>
        <Icon name="refresh" />
      </button>
    </header>
  )
}
