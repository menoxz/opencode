import { For, Show } from "solid-js"
import { Icon } from "../../../ui/icons"
import type { CommandGroup } from "../../../transport/commands"

/**
 * `StartSuggest` — la liste `@` / `/` du compositeur de départ, **par catégorie**.
 *
 * Constat du 2026-11-04 : une seule liste mêlait 209 entrées dont 197 skills. Taper `/comp` rendait une
 * bouillie où rien ne disait si l'on choisissait une commande du dépôt ou une méthode à charger. Le
 * serveur expose pourtant la distinction (`source` vaut `command` ou `skill`, mesuré : 12 et 197) : il
 * suffisait de la montrer.
 *
 * Trois décisions :
 *  - **Un en-tête par catégorie**, avec son compte. C'est ce qui rend la liste lisible : on cherche une
 *    commande, on regarde sous « Commands », pas dans 197 skills.
 *  - **Les dossiers d'abord, sans en-tête.** `@` insère un chemin dans le texte, `/` change la nature de
 *    la ligne : deux gestes, donc deux blocs, et le premier n'a pas besoin d'être nommé.
 *  - **Aucune catégorie vide n'est affichée.** Une section « Instructions » qui n'existe pas côté serveur
 *    serait une promesse sans contenu.
 */
export function StartSuggest(props: {
  folders: Array<{ name: string; path: string }>
  groups: CommandGroup[]
  onFolder: (path: string) => void
  onCommand: (name: string) => void
}) {
  return (
    <Show when={props.folders.length > 0 || props.groups.length > 0}>
      <ul class="start-suggest" role="listbox" aria-label="Suggestions">
        <For each={props.folders}>
          {(entry) => (
            <li>
              <button class="start-suggest-item" type="button" onClick={() => props.onFolder(entry.path)}>
                <Icon name="folder" />
                <span class="start-suggest-name">{entry.name}</span>
                <span class="start-suggest-detail">{entry.path}</span>
              </button>
            </li>
          )}
        </For>

        <For each={props.groups}>
          {(group) => (
            <>
              <li class="start-suggest-group" role="presentation">
                <span>{group.label}</span>
                <span class="start-suggest-count">{group.commands.length}</span>
              </li>
              <For each={group.commands}>
                {(command) => (
                  <li>
                    <button class="start-suggest-item" type="button" onClick={() => props.onCommand(command.name)}>
                      <Icon name={group.kind === "skill" ? "puzzle" : "terminal"} />
                      <span class="start-suggest-name">/{command.name}</span>
                      <span class="start-suggest-detail">{command.description}</span>
                    </button>
                  </li>
                )}
              </For>
            </>
          )}
        </For>
      </ul>
    </Show>
  )
}
