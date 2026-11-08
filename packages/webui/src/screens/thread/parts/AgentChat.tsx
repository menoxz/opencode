import { For, Show, createMemo, createResource, createSignal, onCleanup, onMount } from "solid-js"
import type { ChatState } from "../../../domain/stream"
import { threadTurns } from "../../../domain/thread"
import { chatState, hydrateChat, subscribeChat } from "../../../shell/live"
import { listStreamMessages } from "../../../transport/session"
import { Turn } from "./Turn"

/**
 * `AgentChat` — ce que produit un sous-agent, **en direct**.
 *
 * Demande du 2026-11-08 : « accéder aussi à leur chat pour voir les réponses qu'ils produisent en temps
 * réel ». Le panneau latéral reste à côté du fil principal ; ce bloc ne le remplace jamais.
 *
 * Deux sources, dans cet ordre et pas un autre : l'historique lu par REST est posé **sous** le flux
 * (`hydrateChat` fusionne, le plus récent gagne), puis l'abonnement apporte les deltas. Poser
 * l'historique après l'abonnement écraserait ce qui vient d'arriver — règle déjà écrite dans `live.ts`.
 *
 * Même rendu que le fil principal (`threadTurns` + `Turn`) : un sous-agent n'a pas un autre vocabulaire
 * visuel que son parent, sinon il faudrait apprendre deux écrans pour lire la même chose.
 */
export function AgentChat(props: { id: string }) {
  const [turns, setTurns] = createSignal<ReturnType<typeof threadTurns>>([])
  const [history] = createResource(
    () => props.id,
    async (id) => {
      const messages = await listStreamMessages(id)
      hydrateChat(id, messages)
      return messages.length
    },
  )

  onMount(() => {
    const project = (state: ChatState) => {
      const messages = state.order.flatMap((id) => (state.messages[id] ? [state.messages[id]] : []))
      setTurns(threadTurns(messages))
    }
    const stop = subscribeChat(props.id, project)
    project(chatState(props.id))
    onCleanup(stop)
  })

  const running = createMemo(() => chatState(props.id).status !== "idle")

  return (
    <div class="agent-chat" data-agent={props.id}>
      <div class="agent-chat-body">
        <Show when={history.loading}>
          <p class="agent-chat-note">Loading…</p>
        </Show>
        <Show when={!history.loading && turns().length === 0}>
          <p class="agent-chat-note">This agent has not produced anything yet.</p>
        </Show>
        <For each={turns()}>{(turn) => <Turn turn={() => turn} />}</For>
      </div>
      <Show when={running()}>
        <p class="agent-chat-state">working…</p>
      </Show>
    </div>
  )
}
