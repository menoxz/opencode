import { For, Show } from "solid-js"
import { Icon } from "../../../ui/icons"

/**
 * `ComposerMentions` — la liste de complétion `@`, ouverte au-dessus du champ.
 *
 * Elle s'ouvre **au-dessus** : en dessous, elle pousserait le bouton d'envoi hors de l'écran au moment
 * où le curseur l'atteint. L'entrée sélectionnée est portée par `is-picked` et `aria-selected`, donc
 * elle se lit au clavier comme à l'œil — c'est la même information, pas deux.
 *
 * `role="listbox"` + `role="option"` : un lecteur d'écran annonce « liste de N options » et sait
 * laquelle est active. Un `ul` de boutons nus n'annonce rien de tout ça.
 */
export function ComposerMentions(props: {
  entries: Array<{ name: string; path: string }>
  cursor: number
  onHover: (index: number) => void
  onChoose: (path: string) => void
}) {
  return (
    <Show when={props.entries.length > 0}>
      <ul class="composer-mentions" role="listbox" aria-label="Files">
        <For each={props.entries}>
          {(entry, index) => (
            <li>
              <button
                class="composer-mention"
                classList={{ "is-picked": props.cursor === index() }}
                type="button"
                role="option"
                aria-selected={props.cursor === index() ? "true" : "false"}
                onMouseEnter={() => props.onHover(index())}
                onClick={() => props.onChoose(entry.path)}
              >
                <Icon name="file-text" size={14} />
                <span class="composer-mention-name">{entry.name}</span>
                <span class="composer-mention-path">{entry.path}</span>
              </button>
            </li>
          )}
        </For>
      </ul>
    </Show>
  )
}
