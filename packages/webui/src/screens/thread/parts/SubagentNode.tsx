import { onMount } from "solid-js"
import {
  contextTokens,
  contextVolume,
  dominantSources,
  type SubagentRow,
} from "../../../domain/subagents"
import { orderedMessages } from "../runtime"
import { ensureSubagentHistory } from "../subagent-history"
import { useSubagentState } from "../subagent-state"

/**
 * `SubagentNode` — un nœud de la carte C : agent, statut, tâche, **contexte** et deux sources.
 *
 * **Aucune donnée inventée.** Le volume est le contexte du dernier tour (`input + cache`) ; si le
 * serveur ne le donne pas, il est omis — jamais remplacé par la production (`output + reasoning`) sous
 * le mot « context ». Les sources sont les lectures réelles ; une session non chargée n'affiche rien
 * tant que son historique n'est pas arrivé.
 *
 * **Un seul store.** L'historique est hydraté dans `shell/live.ts` (`ensureSubagentHistory`), le même
 * que celui du `Thread` ; ce nœud ne fait que lire l'état partagé. Il n'y a pas de cache parallèle ni
 * de second lecteur.
 */
export function SubagentNode(props: {
  row: SubagentRow
  current: boolean
  onOpen: (id: string) => void
}) {
  const agent = useSubagentState(props.row.id)
  onMount(() => ensureSubagentHistory(props.row.id))

  const messages = () => orderedMessages(agent.state())
  const volume = () => contextVolume(contextTokens(messages()))
  const sources = () => dominantSources(messages())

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
