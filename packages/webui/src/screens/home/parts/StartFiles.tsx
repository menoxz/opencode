import { For, Show } from "solid-js"
import { Icon } from "../../../ui/icons"
import { formatBytes, type Attachment } from "../../../domain/attachments"

/**
 * `StartFiles` — les pièces jointes du message, en pastilles de 24 px.
 *
 * **Dans la barre du champ, pas au-dessus.** Une rangée à part faisait grandir le compositeur de 60 px :
 * l'accueil étant centré verticalement, les pastilles de contexte (dossier, agent) sautaient à chaque
 * image ajoutée (constaté le 2026-11-04). Dans la barre, qui existe déjà, la hauteur ne bouge pas d'un
 * pixel — et une pièce jointe est une propriété du message, donc sa place est dans le champ.
 *
 * Une image se reconnaît à son aperçu, pas à son nom : `capture.png` ne dit pas ce qu'on envoie. Les
 * autres fichiers gardent leur nom et leur poids — une pièce jointe dont on ignore la taille est une
 * pièce jointe dont on ne sait pas si elle passera.
 */
export function StartFiles(props: { files: Attachment[]; onRemove: (name: string) => void }) {
  return (
    <Show when={props.files.length > 0}>
      <div class="start-files">
        <For each={props.files}>
          {(file) => (
            <span class="start-file" classList={{ "is-image": file.mime.startsWith("image/") }}>
              <Show when={file.mime.startsWith("image/")} fallback={<Icon name="file-text" />}>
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
