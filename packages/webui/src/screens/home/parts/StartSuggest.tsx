import { For, Show } from "solid-js"
import { Icon } from "../../../ui/icons"
import type { CommandGroup } from "../../../transport/commands"

/** Une entrée du dossier de travail — assez pour l'afficher, rien de plus. */
export type SuggestEntry = { name: string; path: string }

/**
 * `StartSuggest` — le panneau du déclencheur `@` et `/`, sous le champ.
 *
 * **Chaque nature a sa section et sa mise en forme** (demande du 2026-11-04) : dossiers, fichiers,
 * puis commandes et skills. Deux natures dans une seule liste se lisaient comme un seul ensemble, et
 * l'en-tête comptait des entrées qui n'étaient pas de la même espèce. Les en-têtes partagent la mise en
 * forme des groupes de commandes (`.start-suggest-group`) : une seule règle, donc une seule lecture.
 *
 * L'icône dit la nature avant le nom : un dossier, une image, un autre fichier. Le nom seul ne suffit
 * pas — `logo` et `logo.png` ne se distinguent qu'à l'icône quand la liste défile.
 */

const IMAGE_EXTENSIONS = new Set(["png", "jpg", "jpeg", "gif", "webp", "avif", "svg", "bmp", "ico"])

/** L'icône d'un fichier : image, ou document. Un dossier a la sienne, décidée par l'appelant. */
function iconFor(name: string): "image" | "file-text" {
  const dot = name.lastIndexOf(".")
  if (dot <= 0) return "file-text"
  return IMAGE_EXTENSIONS.has(name.slice(dot + 1).toLowerCase()) ? "image" : "file-text"
}

export function StartSuggest(props: {
  folders: SuggestEntry[]
  files: SuggestEntry[]
  groups: CommandGroup[]
  onFolder: (path: string) => void
  onCommand: (name: string) => void
}) {
  const hasEntries = () =>
    props.folders.length > 0 || props.files.length > 0 || props.groups.length > 0

  return (
    <Show when={hasEntries()}>
      <ul class="start-suggest" role="listbox" aria-label="Suggestions">
        <Show when={props.folders.length > 0}>
          <li class="start-suggest-group" role="presentation">
            <span>Dossiers</span>
            <span class="start-suggest-count">{props.folders.length}</span>
          </li>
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
        </Show>

        <Show when={props.files.length > 0}>
          <li class="start-suggest-group" role="presentation">
            <span>Fichiers</span>
            <span class="start-suggest-count">{props.files.length}</span>
          </li>
          <For each={props.files}>
            {(entry) => (
              <li>
                <button class="start-suggest-item" type="button" onClick={() => props.onFolder(entry.path)}>
                  <Icon name={iconFor(entry.name)} />
                  <span class="start-suggest-name">{entry.name}</span>
                  <span class="start-suggest-detail">{entry.path}</span>
                </button>
              </li>
            )}
          </For>
        </Show>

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
