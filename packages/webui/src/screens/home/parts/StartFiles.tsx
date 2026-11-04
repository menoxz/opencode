import { For, Show } from "solid-js"
import { Icon } from "../../../ui/icons"
import { formatBytes, type Attachment } from "../../../domain/attachments"

/**
 * `StartFiles` — les pièces jointes, en vignette pour les images.
 *
 * Une image jointe se reconnaît à son aperçu, pas à son nom de fichier : `capture.png` ne dit pas ce
 * qu'on envoie, la vignette le dit. Les autres fichiers gardent leur puce avec leur poids — une pièce
 * jointe dont on ignore la taille est une pièce jointe dont on ne sait pas si elle passera.
 *
 * Le bloc est placé **au-dessus du champ, aligné à droite** (voir `home.css`) : c'est la zone que l'œil
 * trouve sans quitter la ligne qu'il vient d'écrire, et elle ne pousse pas le bouton d'envoi.
 */
export function StartFiles(props: { files: Attachment[]; onRemove: (name: string) => void }) {
  return (
    <Show when={props.files.length > 0}>
      <div class="start-files">
        <For each={props.files}>
          {(file) => (
            <span class="start-file" classList={{ "is-image": file.mime.startsWith("image/") }}>
              <Show
                when={file.mime.startsWith("image/")}
                fallback={<Icon name="file-text" />}
              >
                <img class="start-thumb" src={file.url} alt={file.name} />
              </Show>
              <Show when={!file.mime.startsWith("image/")}>
                <span class="start-file-name">{file.name}</span>
                <span class="start-file-size">{formatBytes(file.size)}</span>
              </Show>
              <button
                class="start-file-remove"
                type="button"
                aria-label={`Remove ${file.name}`}
                onClick={() => props.onRemove(file.name)}
              >
                ×
              </button>
            </span>
          )}
        </For>
      </div>
    </Show>
  )
}
