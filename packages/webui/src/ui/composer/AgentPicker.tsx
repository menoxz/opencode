import { For, Show, createMemo, createSignal } from "solid-js"
import { Icon } from "../icons"
import { SearchField } from "./SearchField"
import { usePopover } from "../popover"
import { defaultAgentName } from "./defaults"
import type { AgentSummary } from "../../transport/agents"

/**
 * `AgentPicker` — choisir l'agent qui recevra le message, **avec recherche**.
 *
 * Un agent décide de la conduite : il n'y a pas de « bon » défaut pour tout le monde, donc le choix est
 * explicite et visible au-dessus du champ, pas caché dans un menu de réglages.
 *
 * La recherche existe parce que le serveur en expose **neuf** (`Default`, `build`, `autonome`,
 * `designer`, `lean`, `orchestrator`, `plan`, `product-manager`, `swarm`, relevé le 2026-11-03) et que la
 * liste grandit avec les plugins : une rangée de pastilles ne tient pas au-delà de cinq, une liste
 * filtrée tient toujours.
 *
 * « Default agent » reste une entrée : c'est l'état réel quand on n'a rien choisi — le serveur applique
 * son propre défaut, que l'interface ne connaît pas.
 */
export function AgentPicker(props: {
  agents: AgentSummary[]
  agent?: string
  onAgent: (name: string | undefined) => void
}) {
  const { open, setOpen, ref: popoverRef } = usePopover()
  const [query, setQuery] = createSignal("")

  const filtered = createMemo(() => {
    const needle = query().trim().toLowerCase()
    if (needle.length === 0) return props.agents
    return props.agents.filter(
      (agent) =>
        agent.name.toLowerCase().includes(needle) || (agent.description ?? "").toLowerCase().includes(needle),
    )
  })

  // L'agent **résolu** quand rien n'est choisi : le serveur en applique un, la pastille doit le nommer
  // (demande du 2026-11-07). « Default agent » ne reste que si la liste n'est pas encore chargée.
  const label = () => props.agent ?? defaultAgentName(props.agents) ?? "Default agent"

  const choose = (name: string | undefined) => {
    props.onAgent(name)
    setOpen(false)
    setQuery("")
  }

  return (
    <div class="start-picker" ref={popoverRef}>
      <button
        class="start-chip"
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open() ? "true" : "false"}
        onClick={() => setOpen((current) => !current)}
      >
        <Icon name="bot" />
        <span>{label()}</span>
        <Icon name="caret" />
      </button>

      <Show when={open()}>
        <div class="start-menu" role="dialog" aria-label="Choose an agent">
          <SearchField             value={query()}             onValue={setQuery}             placeholder="Search agents"             label="Search agents"             onEscape={() => setOpen(false)}           />
          <ul class="start-list" role="listbox" aria-label="Agents">
            <li>
              <button
                class="start-option"
                classList={{ "is-picked": props.agent === undefined }}
                type="button"
                role="option"
                aria-selected={props.agent === undefined ? "true" : "false"}
                onClick={() => choose(undefined)}
              >
                <span class="start-option-name">Default agent</span>
                <span class="start-option-detail">the server decides</span>
              </button>
            </li>
            <For each={filtered()}>
              {(agent) => (
                <li>
                  <button
                    class="start-option"
                    classList={{ "is-picked": props.agent === agent.name }}
                    type="button"
                    role="option"
                    aria-selected={props.agent === agent.name ? "true" : "false"}
                    onClick={() => choose(agent.name)}
                  >
                    <span class="start-option-name">{agent.name}</span>
                    <Show when={agent.description}>
                      <span class="start-option-detail">{agent.description}</span>
                    </Show>
                  </button>
                </li>
              )}
            </For>
            <Show when={filtered().length === 0}>
              <li class="start-empty">No agent matches “{query()}”</li>
            </Show>
          </ul>
        </div>
      </Show>
    </div>
  )
}
