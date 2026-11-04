import { For, Show } from "solid-js"
import type { AgentSummary } from "../../../transport/agents"
import { Tooltip } from "../../../ui/Tooltip"
import { streamCopy } from "../model"

/**
 * `ComposerAgents` — le choix de l'agent, en pastilles.
 *
 * Pas de `<select>` natif : interdit par les conventions du paquet. Pas de menu non plus : il y a deux ou
 * trois agents adressables, et un clic bat un menu pour trois options. Chaque pastille porte
 * `aria-pressed`, donc l'agent actif est annoncé, pas seulement coloré.
 *
 * « Default agent » est toujours présent, même sans sélection : c'est l'état réel (le serveur applique
 * son défaut, l'interface ne le connaît pas) et un état vide se lirait comme un bug.
 */
export function ComposerAgents(props: {
  agents: AgentSummary[]
  agent?: string
  onAgent: (name: string | undefined) => void
}) {
  const live = streamCopy()

  return (
    <Show when={props.agents.length > 1}>
      <div class="composer-agents" role="group" aria-label={live.agent}>
        <button
          class="composer-agent"
          classList={{ "is-picked": props.agent === undefined }}
          type="button"
          aria-pressed={props.agent === undefined ? "true" : "false"}
          onClick={() => props.onAgent(undefined)}
        >
          {live.agentDefault}
        </button>
        <For each={props.agents}>
          {(agent) => (
            <Tooltip label={agent.description || agent.name} side="bottom">
              <button
                class="composer-agent"
                classList={{ "is-picked": props.agent === agent.name }}
                type="button"
                aria-pressed={props.agent === agent.name ? "true" : "false"}
                onClick={() => props.onAgent(agent.name)}
              >
                {agent.name}
              </button>
            </Tooltip>
          )}
        </For>
      </div>
    </Show>
  )
}
