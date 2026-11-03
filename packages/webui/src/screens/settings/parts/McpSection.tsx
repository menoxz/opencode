import { For, Show } from "solid-js"
import type { McpProblem } from "../../../config"
import { mcpTone } from "../../../config"

/**
 * `McpSection` — l'état des serveurs MCP : ce qui est connecté, et **seulement** ce qui ne va pas.
 *
 * Frontière : cette page ne lance, n'arrête ni ne configure aucun serveur. Un serveur MCP se déclare
 * dans la configuration du harnais ; un panneau qui prétendrait le piloter mentirait sur ce qu'il
 * peut tenir. Ce qui manque à l'appelant, c'est de savoir **lequel** est tombé et pourquoi.
 *
 * Un serveur connecté ne produit donc aucune ligne : une liste de quinze serveurs dont quatorze vont
 * bien noie le seul qui compte.
 */
export function McpSection(props: { total: number; connected: number; problems: McpProblem[] }) {
  return (
    <section class="settings-block">
      <p class="settings-note">
        {props.connected} of {props.total} server{props.total > 1 ? "s" : ""} connected
        {props.problems.length === 0 ? " — no problems" : ""}
      </p>

      <Show when={props.problems.length > 0}>
        <ul class="settings-list">
          <For each={props.problems}>
            {(server) => (
              <li class="settings-list-row">
                <span class={`settings-dot ${mcpTone(server.status)}`} />
                <span class="settings-list-label" title={server.error}>
                  {server.name}
                </span>
                <span class="settings-list-state">{server.status}</span>
              </li>
            )}
          </For>
        </ul>
      </Show>
    </section>
  )
}
