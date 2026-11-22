import { createResource } from "solid-js"
import type { StreamMessage } from "../../../domain/stream"
import type { SubagentRow } from "../../../domain/subagents"
import { listStreamMessages } from "../../../transport/session"
import { contextVolume, dominantSources, producedTokens } from "../../../domain/subagents"
import { useSubagentState } from "../subagent-state"

/**
 * `SubagentNode` — un nœud de la carte C : agent, statut, tâche, volume de contexte, deux sources.
 *
 * **Aucune donnée inventée.** Ce qui n'est pas dérivable est omis, pas remplacé par un zéro : un nœud
 * dont l'historique n'est pas encore lu n'affiche ni volume ni source, et son statut reste celui du
 * flux — la seule chose qu'on sache déjà sans lire. Le chargement est **par nœud** et caché : ouvrir
 * la carte ne bloque pas la liste, et revenir sur la carte ne relit pas les fils.
 *
 * Le clic est le même que la liste : il remonte `onOpen`, qui change la session du `Thread` principal.
 */
const cache = new Map<string, StreamMessage[]>()

async function history(id: string): Promise<StreamMessage[]> {
  const kept = cache.get(id)
  if (kept) return kept
  const loaded = await listStreamMessages(id)
  cache.set(id, loaded)
  return loaded
}

/** Réservé aux tests et à un changement de racine : une carte ne doit pas relire un fil périmé. */
export function clearSubagentHistory(): void {
  cache.clear()
}

export function SubagentNode(props: {
  row: SubagentRow
  current: boolean
  onOpen: (id: string) => void
}) {
  const agent = useSubagentState(props.row.id)
  const [historyResource] = createResource(() => props.row.id, history)

  // Un échec de lecture n'est pas une donnée : le nœud reste neutre, il ne fabrique pas de source.
  const messages = () => (historyResource.error ? undefined : historyResource())
  const volume = () => contextVolume(messages() ? producedTokens(messages()!) : undefined)
  const sources = () => (messages() ? dominantSources(messages()!) : [])

  return (
    <button
      type="button"
      class="map-node"
      classList={{ "is-current": props.current, "is-blocked": agent.blocked(), "is-busy": agent.status() === "busy" }}
      data-session={props.row.id}
      data-depth={props.row.depth}
      data-parent={props.row.parentId}
      data-status={agent.status()}
      style={{ "--sub-depth": `${props.row.depth}` }}
      aria-current={props.current ? "true" : undefined}
      onClick={() => props.onOpen(props.row.id)}
    >
      <span class="map-head">
        <span class="map-agent">{props.row.agent}</span>
        {agent.label() ? <span class="map-state">{agent.label()}</span> : null}
      </span>
      <span class="map-title">{props.row.title || "untitled task"}</span>
      {volume() ? <span class="map-context">{volume()} context</span> : null}
      {sources().length > 0 ? (
        <span class="map-sources">
          {sources().map((source) => (
            <span class="map-source" data-source={source.name}>
              {source.name}
            </span>
          ))}
        </span>
      ) : null}
    </button>
  )
}
