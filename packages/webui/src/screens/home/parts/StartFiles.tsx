import { For, Show } from "solid-js"
import { Icon } from "../../../ui/icons"
import { formatBytes, type Attachment } from "../../../domain/attachments"

/**
 * `StartFiles` — les pièces jointes prêtes à partir, en puces avec leur poids.
 *
 * Une pièce jointe dont on ignore la taille est une pièce jointe dont on ne sait pas si elle passera.
 * La croix retire **cette** puce, jamais toutes : un « tout retirer » à côté d'un envoi est un piège.
 */
export function StartFiles(props: { files: Attachment[]; onRemove: (name: string) => void }) {
  return (
    <Show when={props.files.length > 0}>
      <div class="start-files">
        <For each={props.files}>
          {(file) => (
            <span class="start-file">
              <Icon name="file-text" size={14} />
              <span class="start-file-name">{file.name}</span>
              <span class="start-file-size">{formatBytes(file.size)}</span>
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
