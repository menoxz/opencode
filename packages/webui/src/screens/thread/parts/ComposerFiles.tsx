import { For, Show } from "solid-js"
import { Icon } from "../../../ui/icons"
import { formatBytes, type Attachment } from "../../../domain/attachments"

/**
 * `ComposerFiles` — les pièces jointes prêtes à partir, en puces.
 *
 * Une puce porte **son poids** : une pièce jointe dont on ignore la taille est une pièce jointe dont on
 * ne sait pas si elle passera. La croix retire *cette* puce, jamais toutes — un « vider » global à côté
 * d'un envoi est un piège.
 *
 * Composant de présentation : il reçoit la liste et rend les gestes. Aucun état propre, donc aucun
 * moyen de désynchroniser l'affichage de ce qui sera réellement envoyé.
 */
export function ComposerFiles(props: { files: Attachment[]; onRemove: (name: string) => void }) {
  return (
    <Show when={props.files.length > 0}>
      <div class="composer-files">
        <For each={props.files}>
          {(file) => (
            <span class="composer-file">
              <Icon name="file-text" size={14} />
              <span class="composer-file-name">{file.name}</span>
              <span class="composer-file-size">{formatBytes(file.size)}</span>
              <button
                class="composer-file-remove"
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
