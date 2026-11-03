import { For, Show } from "solid-js"
import type { AgentRow } from "../../../config"
import { modeLabel } from "../../../config"
import { FieldRow } from "./FieldRow"

/**
 * `AgentsSection` — les agents déclarés, leur modèle, et l'interrupteur qui les retire.
 *
 * Frontière : cette page ne **crée** pas d'agent. Un agent vient d'un fichier ou d'un plugin ; ici on
 * règle son modèle et on le désactive. Le proposer en création donnerait deux sources de vérité pour
 * la même entité.
 *
 * Le champ est un **texte**, pas un choix, et c'est assumé : le modèle d'un agent accepte une
 * expression que le serveur résout, et la liste des 696 modèles ne dit rien de cette expression.
 * La saisie vide n'est pas une remise à zéro — le serveur fusionne les entrées d'agent — elle est
 * donc laissée telle quelle, avec le modèle courant en repère (`placeholder`).
 */
export function AgentsSection(props: {
  agents: AgentRow[]
  total: number
  summary: string
  query: string
  onQuery: (value: string) => void
  modelOf: (name: string) => string
  disabledOf: (name: string) => boolean
  drafts: Record<string, string>
  busy?: string
  onDraft: (name: string, value: string) => void
  onSave: (name: string) => void
  onToggle: (name: string, disabled: boolean) => void
}) {
  return (
    <section class="settings-block">
      <p class="settings-note">{props.summary}</p>

      <FieldRow label="Search" desc="filters by name, mode or description" wide>
        <input
          class="settings-input"
          type="search"
          placeholder="Search agents"
          value={props.query}
          onInput={(event) => props.onQuery(event.currentTarget.value)}
        />
        <Show when={props.query.trim()}>
          <span class="settings-count">
            {props.agents.length} / {props.total}
          </span>
        </Show>
      </FieldRow>

      <Show
        when={props.agents.length > 0}
        fallback={<p class="settings-note">no agent matches “{props.query}”.</p>}
      >
        <For each={props.agents}>
          {(agent) => (
            <FieldRow
              label={agent.name}
              desc={[
                modeLabel(agent.mode),
                props.disabledOf(agent.name) ? "disabled" : undefined,
                agent.description,
              ]
                .filter(Boolean)
                .join(" · ")}
            >
              <input
                class="settings-input"
                placeholder={props.modelOf(agent.name) || "server default"}
                title="This agent's model. An emptied field is not a reset — the server merges agent entries."
                value={props.drafts[agent.name] ?? ""}
                onInput={(event) => props.onDraft(agent.name, event.currentTarget.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") props.onSave(agent.name)
                }}
              />
              <Show when={(props.drafts[agent.name] ?? "").trim() !== ""}>
                <button
                  class="settings-save"
                  disabled={props.busy === `agent:${agent.name}`}
                  onClick={() => props.onSave(agent.name)}
                >
                  {props.busy === `agent:${agent.name}` ? "…" : "Save"}
                </button>
              </Show>
              <button
                class="settings-ghost"
                title={props.disabledOf(agent.name) ? "Re-enable this agent" : "Disable this agent"}
                disabled={props.busy === `agent:${agent.name}`}
                onClick={() => props.onToggle(agent.name, !props.disabledOf(agent.name))}
              >
                {props.disabledOf(agent.name) ? "enable" : "disable"}
              </button>
            </FieldRow>
          )}
        </For>
      </Show>
    </section>
  )
}
