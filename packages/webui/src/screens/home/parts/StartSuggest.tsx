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
const CODE_EXTENSIONS = new Set([
  "ts", "tsx", "js", "jsx", "mjs", "cjs", "json", "jsonc", "css", "scss", "html", "py", "rs", "go",
  "sh", "ps1", "yml", "yaml", "toml", "sql", "java", "kt", "c", "h", "cpp", "cs", "rb", "php",
])
const TEXT_EXTENSIONS = new Set(["md", "mdx", "txt", "pdf", "doc", "docx", "csv", "log"])

/**
 * L'icône d'un fichier **et sa teinte** : image, code, document, ou neutre.
 *
 * La couleur dit la nature avant la lecture du nom — c'est ce qui manquait quand toute la liste était
 * du même gris (demande du 2026-11-04). Elle reste une teinte d'icône, jamais un fond : la ligne garde
 * son silence, seule la nature parle.
 */
function glyphFor(name: string): { icon: "image" | "file-text"; tone: string } {
  const dot = name.lastIndexOf(".")
  const extension = dot > 0 ? name.slice(dot + 1).toLowerCase() : ""
  if (IMAGE_EXTENSIONS.has(extension)) return { icon: "image", tone: "image" }
  if (CODE_EXTENSIONS.has(extension)) return { icon: "file-text", tone: "code" }
  if (TEXT_EXTENSIONS.has(extension)) return { icon: "file-text", tone: "doc" }
  return { icon: "file-text", tone: "file" }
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
                  <span class="start-suggest-glyph" data-tone="folder">
                    <Icon name="folder" />
                  </span>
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
                  <span class="start-suggest-glyph" data-tone={glyphFor(entry.name).tone}>
                    <Icon name={glyphFor(entry.name).icon} />
                  </span>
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
