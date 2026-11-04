import { For, Show } from "solid-js"
import { Icon } from "../../../ui/icons"
import type { CommandView } from "../../../transport/commands"

/**
 * `StartSuggest` — la liste `@` / `/` du compositeur de départ.
 *
 * Extraite de `StartComposer` le 2026-11-04 : le fichier dépassait le plafond de 250 lignes, et une
 * liste de suggestions n'est pas un champ de saisie.
 *
 * Deux natures dans **une seule** liste, parce qu'elles répondent au même geste — compléter ce qu'on est
 * en train de taper — mais elles ne se confondent pas : un dossier s'**insère** dans le texte, une
 * commande le **transforme** en `/nom`. L'icône dit laquelle avant le clic.
 */
export function StartSuggest(props: {
  folders: Array<{ name: string; path: string }>
  commands: CommandView[]
  onFolder: (path: string) => void
  onCommand: (name: string) => void
}) {
  return (
    <Show when={props.folders.length + props.commands.length > 0}>
      <ul class="start-suggest" role="listbox" aria-label="Suggestions">
        <For each={props.folders}>
          {(entry) => (
            <li>
              <button class="start-suggest-item" type="button" onClick={() => props.onFolder(entry.path)}>
                <Icon name="folder" size={14} />
                <span class="start-suggest-name">{entry.name}</span>
                <span class="start-suggest-detail">{entry.path}</span>
              </button>
            </li>
          )}
        </For>
        <For each={props.commands}>
          {(command) => (
            <li>
              <button class="start-suggest-item" type="button" onClick={() => props.onCommand(command.name)}>
                <Icon name="terminal" size={14} />
                <span class="start-suggest-name">/{command.name}</span>
                <span class="start-suggest-detail">{command.description}</span>
              </button>
            </li>
          )}
        </For>
      </ul>
    </Show>
  )
}
